import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, RESTART_MS } from '../js/core/versus/match.js';

function setup() {
  let t = 0; const reports = [], starts = [], timers = [];
  const m = createMatch({ session: { report: (v) => reports.push(v) }, sel: { gameId: 'stairs' }, startGame: async (s) => { starts.push(s); }, now: () => t, wait: (fn, ms) => timers.push({ fn, ms }) });
  return { m, reports, starts, timers, at: (v) => { t = v; }, run: async () => { for (const x of timers.splice(0)) await x.fn(); } };
}

test('game over restarts once and keeps the best score', async () => {
  const { m, reports, starts, timers, run } = setup();
  assert.equal(m.onGameOver(4), true);
  assert.equal(m.onGameOver(4), true);
  assert.equal(timers.length, 1); assert.equal(timers[0].ms, RESTART_MS);
  await run();
  assert.equal(starts.length, 1);
  m.onGameOver(2); await run();
  assert.equal(starts.length, 2); assert.equal(m.best, 4); assert.equal(reports.at(-1), 4);
});

test('poll reports at most once a second; nothing after finish', async () => {
  const { m, reports, starts, at, run } = setup();
  const game = { score: () => 3.7 };
  m.poll(game); m.poll(game); at(500); m.poll(game);
  assert.deepEqual(reports, [3]);
  at(1000); m.poll(game); assert.equal(reports.length, 2);
  m.onGameOver(5); m.finish(); await run();
  assert.equal(starts.length, 0);
  assert.equal(m.onGameOver(9), false);
});
