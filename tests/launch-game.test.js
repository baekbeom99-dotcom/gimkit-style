// 애니멀X (launch) game module with a fake ctx (fake DOM): shop -> charge -> mash -> flight -> landed -> shop / end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import launch, { dockHeightFor } from '../js/games/launch/index.js';
import { readFileSync } from 'node:fs';
import { SAVE_KEY, CAPE_IDS } from '../js/games/launch/save.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

function fakeSession() {
  let n = 0;
  return {
    next() { n++; return { q: `${n} + 1`, choices: ['A', 'B', 'C', 'D'], correctIndex: 0, removedIndex: null, kind: 'equation', speak: null, figure: null, prompt: null }; },
    answer(i) { return i === 0 ? { correct: true, gain: 2, streak: 1, correctIndex: 0, lockMs: 0 } : { correct: false, gain: 0, streak: 0, correctIndex: 0, lockMs: 1000 }; },
  };
}

function setup(stored) {
  installDom();
  const store = new Map(stored ? [[SAVE_KEY, JSON.stringify(stored)]] : []);
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  const g2d = new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'measureText' ? (s) => ({ width: String(s).length * 8 }) : () => {}), set: () => true });
  const calls = { end: [], sfx: [], score: [] };
  const dock = new FakeEl();
  dock.style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  const ctx = {
    g2d, width: 360, height: 320, rng: seeded(11), dock, session: fakeSession(),
    resizeStage: () => ({ width: 360, height: 320 }),
    endGame: (s) => { calls.end.push(s); return { best: s, isNewRecord: true }; },
    hud: { setScore: (t) => calls.score.push(t), setEnergyVisible() {}, setChargeEnabled() {}, setEnergyCells() {} },
    sfx: { play: (n) => calls.sfx.push(n) },
  };
  const game = launch.create(ctx);
  game.start();
  return { game, ctx, calls, dock, store, D: () => game.debug };
}
const click = (root, cls, i = 0) => { const e = root.find(cls)[i]; e.dispatch('click', {}); return e; };
const run = (game, sec, step = 1 / 30) => { for (let t = 0; t < sec; t += step) game.update(step); };
const answer = (dock, i) => { const c = dock.find('ui-choice'); c[i].parentNode.dispatch('click', { target: c[i] }); };

test('module flags, title 애니멀X, and registry', () => {
  assert.equal(launch.id, 'launch');
  assert.equal(launch.title, '애니멀X');
  assert.equal(launch.layout, 'split');
  assert.equal(launch.fullscreen, false);
  assert.equal(launch.hideHearts, true);
  assert.match(readFileSync(new URL('../js/games/registry.js', import.meta.url), 'utf8'), /launch\/index\.js[\s\S]*titans, launch\]/);
  assert.equal(dockHeightFor(700, 1) >= 240 && dockHeightFor(700, 1) <= 380, true);
});

test('full loop: shop -> charge -> mash -> flight -> landed saves coins/best', () => {
  const { game, dock, store, calls, D } = setup();
  assert.equal(D().phase, 'shop');
  assert.equal(dock.find('la-card').length, 6);
  click(dock, 'la-go');
  assert.equal(D().phase, 'charge');
  answer(dock, 0);
  assert.equal(D().charge.correct, 1); assert.equal(D().charge.points, 1);
  run(game, 10.5);
  assert.equal(D().phase, 'mash');
  assert.ok(D().mash.prep > 0);
  const mb = dock.find('la-mashbtn')[0];
  assert.equal(mb.disabled, true);
  mb.dispatch('pointerdown', {}); // 카운트다운 중 터치 입력 무시
  assert.equal(D().mash.taps, 0);
  run(game, 2.7);
  assert.equal(D().mash.prep, 0);
  assert.equal(mb.disabled, false);
  for (let i = 0; i < 12; i++) mb.dispatch('pointerdown', {});
  assert.equal(D().mash.taps, 12);
  run(game, 3.0);
  assert.equal(D().mash.done, true);
  mb.dispatch('pointerdown', {});
  assert.equal(D().mash.taps, 12);
  run(game, 0.9);
  assert.equal(D().phase, 'flight');
  run(game, 60);
  assert.equal(D().phase, 'landed');
  const r = D().result;
  assert.ok(r.distance > 0 && r.coins >= 1);
  assert.equal(D().save.coins, r.coins); assert.equal(D().save.best, r.distance);
  assert.equal(JSON.parse(store.get(SAVE_KEY)).coins, r.coins);
  assert.ok(dock.find('la-rcard').length === 1);
  click(dock, 'la-go');
  assert.equal(D().phase, 'shop');
  click(dock, 'la-quit');
  assert.deepEqual(calls.end, [r.distance]);
  click(dock, 'la-quit');
  assert.equal(calls.end.length, 1);
});

test('shop capes tab shows only capes and buying/equipping persists', () => {
  const { dock, D, store } = setup();
  const tabs = dock.find('la-tab');
  assert.equal(tabs.length, 3);
  tabs[2].dispatch('click', {}); // 🦸 망토 탭
  const capeCards = dock.find('la-card');
  assert.equal(capeCards.length, CAPE_IDS.length);
  const capeImgs = dock.find('la-cape-ico');
  assert.equal(capeImgs.length, CAPE_IDS.length);
  assert.equal(capeImgs[0].attrs.src, 'assets/launch/cape-cloth.svg');
  capeCards[0].dispatch('click', {}); // 코인 부족
  assert.deepEqual(D().save.capes.owned, []);
  D().giveCoins(200);
  tabs[2].dispatch('click', {});
  dock.find('la-card')[0].dispatch('click', {});
  assert.deepEqual(D().save.capes.owned, ['cloth']);
  assert.equal(D().save.capes.selected, 'cloth');
  assert.equal(JSON.parse(store.get(SAVE_KEY)).capes.selected, 'cloth');
  // 장착 후 위치 조절 바(◀ ▲ ▼ ▶ ↺) 표시 및 저장/초기화 확인
  const posBtns = dock.find('la-posbtn');
  assert.equal(posBtns.length, 5);
  posBtns[1].dispatch('click', {}); // ▲ 위로 (-0.02)
  assert.equal(D().save.capeOffset.penguin.dy, -0.02);
  assert.equal(JSON.parse(store.get(SAVE_KEY)).capeOffset.penguin.dy, -0.02);
  posBtns[4].dispatch('click', {}); // ↺ 초기화
  assert.equal(D().save.capeOffset.penguin, undefined);
});

test('upgrading pad power triggers flashy prep celebration', () => {
  const { dock, D } = setup();
  D().giveCoins(200);
  dock.find('la-tab')[1].dispatch('click', {}); // ⚙ 발사대 탭
  dock.find('la-card')[0].dispatch('click', {});
  assert.equal(D().save.pad.power, 1);
  assert.ok(D().fx.parts.length > 0);
});

test('more correct answers fly farther (same seed)', () => {
  const dist = (n) => {
    const { game, dock, D } = setup();
    click(dock, 'la-go');
    for (let i = 0; i < n; i++) { answer(dock, 0); game.update(0.7); }
    run(game, 12); run(game, 8); run(game, 80);
    return D().result.distance;
  };
  assert.ok(dist(6) > dist(0));
});

test('zero answers still flies and pays at least 1 coin', () => {
  const { game, dock, D } = setup();
  click(dock, 'la-go'); run(game, 12); run(game, 8); run(game, 80);
  assert.equal(D().phase, 'landed'); assert.ok(D().result.coins >= 1);
});

test('destroy clears the dock and later updates are harmless', () => {
  const { game, dock } = setup();
  click(dock, 'la-go');
  game.destroy();
  assert.equal(dock.children.length, 0);
  game.update(1); game.render();
});

test.after(() => { uninstallDom(); delete globalThis.localStorage; });
