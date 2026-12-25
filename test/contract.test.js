import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from '../src/app.js';

const config = { jwtSecret: 'test-secret', adminEmail: 'admin@test.io', adminPassword: 'admin-pass', providers: [], runSimulator: true, tickMs: 2500, commentaryEveryMs: 15000, commentaryDailyCap: 0 };
let app, base, fan, admin;

const call = async (path, { body, token } = {}) => {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const bowl = (balls) => call('/api/matches/demo/simulate', { token: admin, body: { balls } });

test.before(async () => {
  app = await createServer(config);
  await new Promise((r) => app.server.listen(0, r));
  base = `http://localhost:${app.server.address().port}`;
});
test.after(() => app.close());

test('health, signup, login and roles', async () => {
  assert.deepEqual((await call('/api/health')).body, { status: 'ok' });
  const signup = await call('/api/auth/signup', { body: { email: 'a@test.io', password: 'secret123', name: 'Asha', role: 'admin' } });
  assert.equal(signup.status, 201);
  assert.equal(signup.body.user.role, 'fan');
  fan = (await call('/api/auth/login', { body: { email: 'a@test.io', password: 'secret123' } })).body.token;
  admin = (await call('/api/auth/login', { body: { email: 'admin@test.io', password: 'admin-pass' } })).body.token;
  assert.equal((await call('/api/auth/login', { body: { email: 'a@test.io', password: 'nope-nope' } })).status, 401);
  assert.equal((await call('/api/matches/demo/simulate', { body: {} })).status, 401);
  assert.equal((await call('/api/matches/demo/simulate', { body: {}, token: fan })).status, 403);
});

test('predictions lock, reject duplicates and are scored', async () => {
  const predict = (over, bucket = '6-10') => call('/api/matches/demo/predictions', { token: fan, body: { innings: 1, over, bucket } });
  assert.equal((await predict(1)).status, 201);
  assert.equal((await predict(1)).status, 409);
  const first = (await bowl(1)).body.balls[0];
  assert.equal((await predict(1)).status, 409); // over has started
  let balls = [first];
  while (!balls.at(-1).overComplete) balls.push((await bowl(1)).body.balls[0]);
  const runs = balls.reduce((s, b) => s + b.runs, 0);
  const expected = runs >= 6 && runs <= 10 ? 10 : 3;
  const board = (await call('/api/matches/demo/leaderboard')).body.leaderboard;
  assert.equal(board[0].points, expected);
});

test('balls since seq, and websocket replay then live, in order with no gaps', async () => {
  await bowl(10);
  const all = (await call('/api/matches/demo/balls?since=0')).body.balls;
  const since = all.at(-6).seq;
  assert.equal((await call(`/api/matches/demo/balls?since=${since}`)).body.balls.length, 5);

  const seen = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${since}`);
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.type === 'ball') seen.push(m.seq); });
  await new Promise((r) => ws.on('open', r));
  await bowl(5); // arrives while the replay may still be running
  await new Promise((r) => setTimeout(r, 300));
  ws.close();
  assert.deepEqual(seen, Array.from({ length: 10 }, (_, i) => since + 1 + i));
});

test('chat blocks abuse with 422 and limits to 5 per 10s', async () => {
  const chat = (text) => call('/api/matches/demo/chat', { token: fan, body: { text } });
  assert.equal((await chat('what a shot')).status, 201);
  assert.equal((await chat('you bastard')).status, 422);
  for (let i = 0; i < 3; i++) assert.equal((await chat(`go ${i}`)).status, 201);
  assert.equal((await chat('one too many')).status, 429);
});

test('ask returns an answer and needs a login', async () => {
  assert.equal((await call('/api/matches/demo/ask', { body: { question: 'score?' } })).status, 401);
  const res = await call('/api/matches/demo/ask', { token: fan, body: { question: 'What is the score?' } });
  assert.match(res.body.answer, /\d+\/\d+/);
});
