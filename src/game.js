// The live match: produces balls, stores them, publishes them, and scores predictions.
import { nextBall } from './sim.js';
import { overRuns } from './stats.js';
import { templateLine, commentate, inningsSummary } from './ai.js';
import { llmEnabled } from './llm.js';

export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = (runs) => (runs <= 5 ? 0 : runs <= 10 ? 1 : 2);
const KEEP_GAMES = 10;
const IDLE_AFTER_MS = 5 * 60_000; // pause when nobody is using the match, to save database hours

// The only over that accepts predictions: the next one that has not started.
export function openOver(last) {
  if (!last) return { game: 1, innings: 1, over: 1 };
  if (!last.inningsEnd && last.over < 20) return { game: last.game, innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { game: last.game, innings: 2, over: 1 } : { game: last.game + 1, innings: 1, over: 1 };
}

export class Game {
  constructor(db, matchId, config) {
    Object.assign(this, { db, matchId, config, balls: [], last: null, head: null, hub: null, summary: null });
    this.lastActive = Date.now(); // last time anyone called the API
    this.pending = [];            // balls waiting for AI commentary
    this.usage = { day: '', calls: 0 };
    this.chain = Promise.resolve(); // runs ball production one at a time
  }

  async load() {
    const [row] = await this.db.query('SELECT data FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1', [this.matchId]);
    if (!row) return;
    const rows = await this.db.query('SELECT data FROM balls WHERE match_id=$1 AND game=$2 ORDER BY seq', [this.matchId, row.data.game]);
    this.balls = rows.map((r) => r.data);
    this.last = this.head = this.balls.at(-1);
    if (this.config.runSimulator && (this.last.overComplete || this.last.inningsEnd)) await this.score(this.last);
  }

  // Keeps the in-memory copy of the current game up to date.
  apply(ball) {
    if (this.last && ball.seq <= this.last.seq) return;
    if (this.last && ball.game !== this.last.game) this.balls = [];
    this.balls.push(ball);
    this.last = ball;
    if (!this.head || this.head.seq < ball.seq) this.head = ball;
  }

  since(seq) {
    return this.db.query('SELECT data FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq', [this.matchId, seq])
      .then((rows) => rows.map((r) => r.data));
  }

  bowl() {
    const run = this.chain.then(() => this.produce());
    this.chain = run.catch(() => {});
    return run;
  }

  async produce() {
    const ball = { ...nextBall(this.last), matchId: this.matchId, ts: Date.now() };
    ball.commentary = templateLine(ball); // instant line; AI replaces it later without delaying the ball
    ball.commentarySource = 'template';
    this.head = ball;                     // lock predictions BEFORE the slow database write
    try {
      await this.db.query('INSERT INTO balls (match_id, seq, game, innings, over_no, data) VALUES ($1,$2,$3,$4,$5,$6)',
        [this.matchId, ball.seq, ball.game, ball.innings, ball.over, JSON.stringify(ball)]);
    } catch (e) {
      this.head = this.last;
      await this.load(); // another instance may have written this seq (e.g. during a redeploy)
      throw e;
    }
    this.apply(ball);
    this.hub.publish(this.matchId, ball);
    if (llmEnabled()) this.pending = [...this.pending, ball].slice(-10);
    if (ball.overComplete || ball.inningsEnd) await this.score(ball);
    if (ball.inningsEnd) this.summarise(ball);
    return ball;
  }

  async score(ball) {
    const key = [this.matchId, ball.game, ball.innings, ball.over];
    const actual = bucketOf(overRuns(this.balls, ball.innings, ball.over));
    // "points IS NULL" makes this safe to run twice.
    await this.db.query(`UPDATE predictions SET points = CASE ABS(bucket - $5::int) WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END
      WHERE match_id=$1 AND game=$2 AND innings=$3 AND over_no=$4 AND points IS NULL`, [...key, actual]);
    if (ball.inningsEnd) { // overs that will never be bowled
      await this.db.query('UPDATE predictions SET points=0 WHERE match_id=$1 AND game=$2 AND innings=$3 AND over_no>$4 AND points IS NULL', key);
      await this.db.query('DELETE FROM balls WHERE match_id=$1 AND game<=$2', [this.matchId, ball.game - KEEP_GAMES]);
    }
    this.hub?.publish(this.matchId, { type: 'leaderboard' });
  }

  summarise(ball) {
    inningsSummary([...this.balls], ball.innings)
      .then((summary) => { this.summary = summary; this.hub.publish(this.matchId, summary); })
      .catch((e) => console.error('summary', e.message));
  }

  async flushCommentary() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.usage.day !== today) this.usage = { day: today, calls: 0 };
    const watched = this.hub.redis || this.hub.viewers(this.matchId) > 0;
    if (!this.pending.length || !watched || this.usage.calls >= this.config.commentaryDailyCap) return;
    const batch = this.pending.splice(0);
    this.usage.calls += 1;
    for (const { seq, text } of await commentate(batch)) {
      const ball = batch.find((b) => b.seq === seq);
      Object.assign(ball, { commentary: text, commentarySource: 'ai' });
      await this.db.query('UPDATE balls SET data=$3 WHERE match_id=$1 AND seq=$2', [this.matchId, seq, JSON.stringify(ball)]);
      this.hub.publish(this.matchId, { type: 'commentary', seq, text });
    }
  }

  // With Redis, fans may be connected to another instance, so never pause.
  isWatched(now = Date.now()) {
    return Boolean(this.hub.redis) || this.hub.viewers(this.matchId) > 0 || now - this.lastActive < IDLE_AFTER_MS;
  }

  start() {
    const report = (e) => console.error(e.message);
    this.timers = [
      setInterval(() => this.isWatched() && this.bowl().catch(report), this.config.tickMs),
      setInterval(() => this.flushCommentary().catch(report), this.config.commentaryEveryMs),
    ];
  }

  stop() { this.timers?.forEach(clearInterval); }
}
