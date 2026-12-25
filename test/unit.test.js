import test from 'node:test';
import assert from 'node:assert/strict';
import { nextBall } from '../src/sim.js';
import { scorecard } from '../src/stats.js';
import { answer, keywordIntent, unanswerable, REFUSAL } from '../src/answer.js';
import { openOver, bucketOf } from '../src/game.js';
import { isGrounded, isAbusive } from '../src/ai.js';
import { createLimiter } from '../src/limit.js';

const seeded = (s) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
function play(count, seed = 7) {
  const rng = seeded(seed);
  const balls = [];
  for (let i = 0; i < count; i++) balls.push(nextBall(balls.at(-1), rng));
  return balls;
}

test('seq increases by one forever, across innings and games', () => {
  const balls = play(2000);
  balls.forEach((b, i) => assert.equal(b.seq, i + 1));
  assert.ok(balls.at(-1).game > 1);
});

test('totals, wickets and legal overs stay consistent', () => {
  let prev;
  for (const b of play(1500, 11)) {
    const fresh = !prev || prev.inningsEnd;
    assert.equal(b.total, (fresh ? 0 : prev.total) + b.runs);
    assert.equal(b.wickets, (fresh ? 0 : prev.wickets) + (b.wicket ? 1 : 0));
    assert.equal(b.legalBalls, (fresh ? 0 : prev.legalBalls) + (b.legal ? 1 : 0));
    assert.ok(b.wickets <= 10 && b.legalBalls <= 120);
    assert.notEqual(b.batter, b.nonStriker);
    prev = b;
  }
});

test('scorecard adds up to the team total', () => {
  const balls = play(100);
  const card = scorecard(balls, 1);
  assert.equal(card.batting.reduce((s, p) => s + p.runs, 0) + card.extras, card.total);
  assert.equal(card.bowling.reduce((s, p) => s + p.runs, 0), card.total);
});

test('only the next unstarted over accepts predictions', () => {
  assert.deepEqual(openOver(null), { game: 1, innings: 1, over: 1 });
  assert.deepEqual(openOver({ game: 1, innings: 1, over: 3, inningsEnd: false }), { game: 1, innings: 1, over: 4 });
  assert.deepEqual(openOver({ game: 1, innings: 1, over: 20, inningsEnd: false }), { game: 1, innings: 2, over: 1 });
  assert.deepEqual(openOver({ game: 1, innings: 2, over: 9, inningsEnd: true }), { game: 2, innings: 1, over: 1 });
  assert.deepEqual([0, 5, 6, 10, 11, 30].map(bucketOf), [0, 0, 1, 1, 2, 2]);
});

test('ask answers from the data and refuses the rest', () => {
  const balls = play(60);
  const card = scorecard(balls, 1);
  assert.ok(answer(balls, keywordIntent('What is the score?')).includes(`${card.total}/${card.wickets}`));
  const best = Math.max(...card.batting.map((p) => p.runs));
  assert.ok(answer(balls, keywordIntent('who is the top scorer?')).includes(`(${best} off`));
  assert.equal(answer(balls, keywordIntent('how tall is the stadium')), REFUSAL);
  assert.ok(unanswerable('Who will win?'));
});

test('invented commentary is rejected', () => {
  const ball = { runs: 1, runsBat: 1, over: 2, ball: 3, total: 14, wickets: 0, wicket: false, batter: 'Arjun Mehta', bowler: 'Siddharth Roy' };
  assert.ok(isGrounded('Mehta nudges it for 1, 14 on the board.', ball));
  assert.ok(!isGrounded('Mehta brings up 50!', ball));
  assert.ok(!isGrounded('Another single for Mehta.', ball));
  assert.ok(!isGrounded('SIX! Huge hit.', ball));
  assert.ok(!isGrounded('Kabir watches from the other end.', ball));
});

test('local moderation blocks abuse and allows banter', async () => {
  assert.ok(await isAbusive('you are a chutiya'));
  assert.ok(!(await isAbusive('Cyclones are going to lose this one')));
});

test('rate limit allows 5 per window', async () => {
  const allow = createLimiter(5, 10_000);
  const results = [];
  for (let i = 0; i < 6; i++) results.push(await allow('u'));
  assert.deepEqual(results, [true, true, true, true, true, false]);
});
