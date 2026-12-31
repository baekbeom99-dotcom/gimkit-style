// 대결용 score()와 대결 모드(ctx.versus) 확인.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import jump from '../js/games/jump/index.js';
import stairs from '../js/games/stairs/index.js';
import stack3d from '../js/games/stack3d/index.js';
import obby from '../js/games/obby/index.js';
import launch from '../js/games/launch/index.js';
import { SAVE_KEY } from '../js/games/launch/save.js';

const g2d = () => new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'measureText' ? (s) => ({ width: String(s).length * 8 }) : () => {}), set: () => true });
function ctxFor(versus, extra = {}) {
  const dock = new FakeEl();
  dock.style = { setProperty() {} };
  const hud = new Proxy({}, { get: () => () => {} });
  return {
    g2d: g2d(), width: 360, height: 640, rng: Math.random, dock, hud, versus,
    session: { next: () => ({ q: '1+1', choices: ['2', '3', '4', '5'], correctIndex: 0, kind: 'equation' }), answer: () => ({ correct: true, gain: 1, streak: 1, lockMs: 0 }) },
    input: { held: {}, on: () => () => {}, setItem() {} },
    energy: { value: 10, max: 10, add() {}, spend() {}, subscribe: () => () => {} },
    hearts: { value: 3, lose() { return 2; }, add() {} },
    sfx: { play() {} }, resizeStage: () => ({ width: 360, height: 640 }),
    requestQuiz: async () => true, choose: async () => null, endGame() {}, ...extra,
  };
}
function memory(entries = []) {
  const m = new Map(entries); let writes = 0;
  globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { writes++; m.set(k, v); }, removeItem: (k) => m.delete(k) };
  return { get writes() { return writes; } };
}

// 2D 탑쌓기는 js/vendor(CommonJS)를 import해 node에서 못 불러온다 → 브라우저에서 확인.
test('every versus game exposes score() starting at 0', () => {
  installDom(); memory();
  for (const g of [jump, stairs, stack3d, obby, launch]) {
    const game = g.create(ctxFor({ mode: 'practice' }));
    game.start();
    assert.equal(game.score(), 0, g.id);
    game.destroy();
  }
  uninstallDom();
});

test('obby versus uses the host mode without asking', async () => {
  installDom(); memory();
  let asked = 0;
  const game = obby.create(ctxFor({ mode: 'hard', kind: 'water' }, { choose: async () => { asked++; return 'practice'; } }));
  game.start();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(asked, 0);
  assert.equal(game.debug.mode, 'hard');
  game.destroy(); uninstallDom();
});

test('launch versus ignores and never writes the saved growth', () => {
  installDom();
  const store = memory([[SAVE_KEY, JSON.stringify({ v: 2, coins: 999, animals: { owned: ['penguin', 'dragon'], selected: 'dragon' } })]]);
  const game = launch.create(ctxFor({}));
  game.start();
  assert.equal(game.debug.save.animals.selected, 'penguin');
  assert.equal(game.debug.save.coins, 0);
  game.debug.giveCoins(500);
  game.debug.startCharge();
  for (let i = 0; i < 3000; i++) game.update(1 / 30);
  assert.equal(game.debug.phase, 'landed');
  assert.ok(game.score() > 0);
  assert.equal(store.writes, 0);
  game.destroy(); uninstallDom();
});
