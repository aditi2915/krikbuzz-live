import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';

test('the match pauses only when nobody has used it for a while', () => {
  const game = new Game(null, 'demo', {});
  let viewers = 0;
  game.hub = { redis: null, viewers: () => viewers };
  const later = game.lastActive + 10 * 60_000;
  assert.ok(game.isWatched());
  assert.ok(!game.isWatched(later));
  viewers = 1;
  assert.ok(game.isWatched(later));
});
