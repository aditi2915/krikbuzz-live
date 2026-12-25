import http from 'node:http';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { createDb } from './db.js';
import { createAuth, fail } from './auth.js';
import { createHub } from './hub.js';
import { createLimiter } from './limit.js';
import { Game, BUCKETS, openOver } from './game.js';
import { ask, isAbusive } from './ai.js';
import { scorecard } from './stats.js';
import { TEAMS } from './sim.js';

export async function createServer(config, { dataDir } = {}) {
  const db = await createDb(config.databaseUrl, dataDir);
  const auth = createAuth(db, config.jwtSecret);
  await auth.seedAdmin(config.adminEmail, config.adminPassword);

  const app = express();
  const server = http.createServer(app);
  const game = new Game(db, 'demo', config);
  await game.load();

  const hub = await createHub(server, {
    redisUrl: config.redisUrl,
    loadMissed: (matchId, since) => (matchId === 'demo' ? game.since(since) : []),
    onRemote: (_, message) => {
      if (config.runSimulator) return; // this instance already has it
      if (message.type === 'ball') game.apply(message);
      if (message.type === 'summary') game.summary = message;
    },
  });
  game.hub = hub;

  const chatLimit = createLimiter(5, 10_000, () => hub.redis);
  const askLimit = createLimiter(10, 60_000, () => hub.redis);

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', (req, _res, next) => {
    if (req.path !== '/health') game.lastActive = Date.now(); // the keep-awake ping does not count
    next();
  });

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.post('/api/auth/signup', async (req, res) => res.status(201).json(await auth.signup(req.body)));
  app.post('/api/auth/login', async (req, res) => res.json(await auth.login(req.body)));

  app.get('/api/matches', (_req, res) => res.json({
    matches: [{ id: 'demo', title: `${TEAMS[0].name} vs ${TEAMS[1].name}`, status: 'live', lastSeq: game.last?.seq ?? 0, score: game.last }],
  }));

  const match = express.Router({ mergeParams: true });
  app.use('/api/matches/:id', (req, _res, next) => next(req.params.id === 'demo' ? undefined : fail(404, 'Match not found')), match);

  match.get('/balls', async (req, res) => {
    const since = Number(req.query.since ?? 0);
    if (!Number.isInteger(since) || since < 0) throw fail(400, 'since must be a non-negative integer');
    res.json({ balls: await game.since(since) });
  });

  match.get('/scorecard', (_req, res) => res.json({
    innings: [1, 2].map((n) => scorecard(game.balls, n)).filter(Boolean),
    summary: game.summary,
    open: openOver(game.head),
  }));

  match.post('/predictions', auth.require(), async (req, res) => {
    const { innings, over, bucket } = req.body ?? {};
    if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > 20 || !BUCKETS.includes(bucket)) {
      throw fail(400, 'Send innings (1 or 2), over (1-20) and bucket ("0-5", "6-10" or "11+")');
    }
    const open = openOver(game.head);
    if (innings !== open.innings || over !== open.over) {
      throw fail(409, `Predictions are locked for that over. Open now: innings ${open.innings}, over ${open.over}`);
    }
    // The primary key is what stops double predictions, even for two simultaneous requests.
    const [row] = await db.query(`INSERT INTO predictions (match_id, game, innings, over_no, user_id, bucket)
      VALUES ('demo',$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING bucket`,
    [open.game, innings, over, req.user.id, BUCKETS.indexOf(bucket)]);
    if (!row) throw fail(409, 'You already predicted this over');
    res.status(201).json({ innings, over, bucket });
  });

  match.get('/leaderboard', async (_req, res) => {
    const rows = await db.query(`SELECT u.id, u.name, COALESCE(SUM(p.points),0)::int AS points
      FROM predictions p JOIN users u ON u.id = p.user_id WHERE p.match_id='demo'
      GROUP BY u.id, u.name ORDER BY points DESC, u.id LIMIT 50`);
    res.json({ leaderboard: rows.map((r, i) => ({ rank: i + 1, userId: r.id, name: r.name, points: r.points })) });
  });

  match.get('/chat', async (_req, res) => {
    const rows = await db.query(`SELECT id, name, body AS text FROM chat WHERE match_id='demo' ORDER BY id DESC LIMIT 50`);
    res.json({ messages: rows.reverse() });
  });

  match.post('/chat', auth.require(), async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 300) throw fail(400, 'Message must be 1 to 300 characters');
    if (!(await chatLimit(req.user.id))) throw fail(429, 'Slow down: 5 messages per 10 seconds');
    if (await isAbusive(text)) throw fail(422, 'Message blocked by moderation');
    const [row] = await db.query(`INSERT INTO chat (match_id, user_id, name, body) VALUES ('demo',$1,$2,$3) RETURNING id`,
      [req.user.id, req.user.name, text]);
    const message = { type: 'chat', id: row.id, name: req.user.name, text };
    hub.publish('demo', message);
    res.status(201).json(message);
  });

  match.post('/ask', auth.require(), async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 200) throw fail(400, 'Question must be 1 to 200 characters');
    if (!(await askLimit(req.user.id))) throw fail(429, 'Too many questions, try again in a minute');
    res.json({ answer: await ask(game.balls, question) });
  });

  match.post('/simulate', auth.require('admin'), async (req, res) => {
    if (!config.runSimulator) throw fail(409, 'This instance does not run the simulator');
    const count = Math.min(Math.max(Number.parseInt(req.body?.balls ?? 1, 10) || 1, 1), 36);
    const balls = [];
    for (let i = 0; i < count; i++) balls.push(await game.bowl());
    res.json({ balls });
  });

  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  app.use('/api', (_req, _res, next) => next(fail(404, 'Not found')));
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
  });

  return {
    server, game, db,
    async close() {
      game.stop();
      hub.close();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await game.chain;
      await db.close();
    },
  };
}
