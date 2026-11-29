// 동물 발사 game module with a fake ctx (fake DOM): shop -> charge -> mash -> flight -> landed -> shop / end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import launch, { dockHeightFor } from '../js/games/launch/index.js';
import { readFileSync } from 'node:fs';
import { SAVE_KEY } from '../js/games/launch/save.js';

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

test('module flags and registry', () => {
  assert.equal(launch.id, 'launch'); assert.equal(launch.layout, 'split'); assert.equal(launch.fullscreen, false); assert.equal(launch.hideHearts, true);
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
  run(game, 11);
  assert.equal(D().phase, 'mash');
  for (let i = 0; i < 12; i++) dock.find('la-mashbtn')[0].dispatch('pointerdown', {});
  assert.equal(D().mash.taps, 12);
  const mb = dock.find('la-mashbtn')[0];
  run(game, 2.5);
  assert.equal(D().mash.done, true);
  mb.dispatch('pointerdown', {});
  assert.equal(D().mash.taps, 12);
  run(game, 1);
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

test('more correct answers fly farther (same seed)', () => {
  const dist = (n) => {
    const { game, dock, D } = setup();
    click(dock, 'la-go');
    for (let i = 0; i < n; i++) { answer(dock, 0); game.update(0.7); }
    run(game, 12); run(game, 6); run(game, 80);
    return D().result.distance;
  };
  assert.ok(dist(6) > dist(0));
});

test('zero answers still flies and pays at least 1 coin', () => {
  const { game, dock, D } = setup();
  click(dock, 'la-go'); run(game, 12); run(game, 6); run(game, 80);
  assert.equal(D().phase, 'landed'); assert.ok(D().result.coins >= 1);
});

test('shop: buying with too few coins is rejected, with enough works and persists', () => {
  const { dock, D, store } = setup();
  const cards = () => dock.find('la-card');
  cards()[1].dispatch('click', {}); // 고양이 80코인
  assert.deepEqual(D().save.animals.owned, ['penguin']);
  D().giveCoins(500);
  cards()[1].dispatch('click', {});
  assert.deepEqual(D().save.animals.owned, ['penguin', 'cat']);
  assert.equal(D().save.coins, 420);
  assert.equal(JSON.parse(store.get(SAVE_KEY)).animals.selected, 'cat');
});

test('items: buy + equip, pre item consumed at charge start, fly item used once', () => {
  const { game, dock, D } = setup({ v: 1, coins: 500, animals: { owned: ['penguin'], selected: 'penguin' }, items: { time: 1, rocket: 2 }, equipped: ['time', 'rocket'] });
  click(dock, 'la-go');
  assert.equal(D().save.items.time, undefined);
  assert.equal(D().charge.total, 15);
  run(game, 15.5); while (D().phase === 'charge' || D().phase === 'mash') game.update(0.05);
  assert.equal(D().phase, 'flight');
  const b = dock.find('la-fbtn');
  assert.equal(b.length, 1);
  game.update(0.3);
  b[0].dispatch('click', {});
  assert.equal(D().save.items.rocket, 1);
  b[0].dispatch('click', {});
  assert.equal(D().save.items.rocket, 1);
});

test('mash taps raise the multiplier, bonus thrusts follow correct answers, dock shrinks outside the shop', () => {
  const run1 = (taps) => {
    const { game, dock, D } = setup();
    click(dock, 'la-go');
    for (let i = 0; i < 4; i++) D().charge.answer(true);
    while (D().phase === 'charge') game.update(0.1);
    for (let i = 0; i < taps; i++) dock.find('la-mashbtn')[0].dispatch('pointerdown', {});
    run(game, 4.5);
    assert.equal(D().phase, 'flight'); assert.equal(D().flight.thrustsLeft + D().flight.thrustsUsed, 2);
    run(game, 80);
    return { d: D().result.distance, mult: D().result.mult };
  };
  const lo = run1(0), hi = run1(40);
  assert.equal(lo.mult, 1); assert.ok(hi.mult > 1.2); assert.ok(hi.d > lo.d);
  assert.ok(dockHeightFor(780, 1, 'charge') < dockHeightFor(780, 1, 'shop'));
  assert.ok(dockHeightFor(780, 1, 'fly') < dockHeightFor(780, 1, 'charge'));
});

test('destroy clears the dock and later updates are harmless', () => {
  const { game, dock } = setup();
  click(dock, 'la-go');
  game.destroy();
  assert.equal(dock.children.length, 0);
  game.update(1); game.render();
});

test.after(() => { uninstallDom(); delete globalThis.localStorage; });
