// Titan Rush v2 game module with a fake ctx (fake DOM): no mode popup / modal quiz, tap cost, inline quiz panel -> energy,
// weak attack feedback, collision rule, overdrive, hearts / gameOver -> endGame(stage), destroy cleans up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import titans, { dockHeightFor } from '../js/games/titans/index.js';
import { createEnergy } from '../js/core/energy.js';
import { ENERGY_MAX } from '../js/games/titans/logic.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

function fakeSession() {
  let n = 0;
  return {
    log: [], streak: 0,
    next() { n++; return { q: `${n} + 1`, choices: ['A', 'B', 'C', 'D'], correctIndex: 0, removedIndex: null, kind: 'equation', speak: null, figure: null, prompt: null }; },
    answer(i) {
      this.log.push(i);
      if (i === 0) { this.streak++; return { correct: true, gain: 2, streak: this.streak, correctIndex: 0, lockMs: 0 }; }
      this.streak = 0;
      return { correct: false, gain: 0, streak: 0, correctIndex: 0, lockMs: 1000 };
    },
  };
}

function fakeCtx() {
  installDom();
  const g2d = new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'measureText' ? (s) => ({ width: String(s).length * 8 }) : () => {}), set: () => true });
  const calls = { end: [], quiz: 0, choose: 0, sfx: [], hud: [], resize: 0, shake: 0 };
  const subs = new Map();
  const energy = createEnergy(ENERGY_MAX);
  energy.add(energy.max);
  const dock = new FakeEl();
  dock.style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  const hearts = { value: 3, lose() { this.value = Math.max(0, this.value - 1); return this.value; }, add() { return this.value; } };
  const ctx = {
    g2d, width: 360, height: 320, rng: seeded(5), dock, session: fakeSession(),
    input: { held: {}, on: (n, fn) => { if (!subs.has(n)) subs.set(n, new Set()); subs.get(n).add(fn); return () => subs.get(n).delete(fn); } },
    energy, hearts,
    choose: async () => { calls.choose++; return 'tap'; },
    requestQuiz: async () => { calls.quiz++; return true; },
    resizeStage: () => { calls.resize++; return { width: 360, height: 320 }; },
    endGame: (s) => { calls.end.push(s); return { best: s, isNewRecord: true }; },
    hud: {
      setScore: (t) => calls.hud.push(['score', t]), setEnergyVisible: (v) => calls.hud.push(['energy', v]),
      setChargeEnabled: (v) => calls.hud.push(['charge', v]), setEnergyCells: (v) => calls.hud.push(['cells', v]),
      shakeEnergy: () => { calls.shake++; },
    },
    sfx: { play: (n) => calls.sfx.push(n) },
  };
  return { ctx, calls, subs, dock, energy, hearts, tapEvent: (side) => (subs.get('tap') || []).forEach((f) => f({ side })) };
}

function started() {
  const f = fakeCtx();
  const game = titans.create(f.ctx);
  game.start();
  return { ...f, game, L: () => game.debug.logic };
}

// advance until an enemy is within tap reach, returns it
function waitForEnemy(game) {
  const L = game.debug.logic;
  for (let i = 0; i < 800; i++) {
    game.update(0.03);
    const e = L.enemies.find((q) => Math.abs(q.x - 0.5) <= 0.4);
    if (e) return e;
  }
  throw new Error('no enemy');
}
const clickChoice = (root, i) => { const c = root.find('ui-choice'); c[i].parentNode.dispatch('click', { target: c[i] }); };

test('module flags: one mode, 20 cells, gain multiplier 3', () => {
  assert.equal(titans.id, 'titans');
  assert.equal(titans.title, '타이탄 러시');
  assert.equal(titans.controls, 'arena');
  assert.equal(titans.layout, 'split');
  assert.equal(titans.fullscreen, false);
  assert.equal(titans.hideHearts, false);
  assert.equal(titans.energyMax, 20);
  assert.equal(titans.energyGainMultiplier, 3);
});

test('dockHeightFor: ~34% of the viewport after --ui-scale zoom, clamped to 220..360', () => {
  assert.equal(dockHeightFor(812, 1), 276);
  assert.equal(dockHeightFor(568, 1), 220);       // clamp min
  assert.equal(dockHeightFor(5000, 1), 360);      // clamp max
  assert.equal(dockHeightFor(1024, 1.75), 220);
  assert.equal(dockHeightFor(0, 0), 238);         // defaults
  for (const [vh, sc] of [[812, 1], [900, 1.2], [1366, 1.9]]) {
    const real = dockHeightFor(vh, sc) * sc / vh;
    assert.ok(real > 0.32 && real < 0.36, `${vh}: ${real}`);
  }
});

test('start: no mode popup, no modal quiz; 20-cell bar, charge button hidden, inline quiz panel + upgrade strip', () => {
  const { calls, game, dock, energy, L } = started();
  assert.equal(calls.choose, 0, 'no ctx.choose');
  assert.equal(calls.quiz, 0, 'no ctx.requestQuiz');
  assert.ok(calls.hud.some((h) => h[0] === 'energy' && h[1] === true));
  assert.ok(calls.hud.some((h) => h[0] === 'charge' && h[1] === false));
  assert.ok(calls.hud.some((h) => h[0] === 'cells' && h[1] === true));
  assert.equal(energy.value, ENERGY_MAX, 'starts full; the wave does not take a ticket');
  const root = dock.children[0];
  assert.equal(root.find('ti-up').length, 2);
  assert.equal(root.find('ti-pip').length, 5);
  assert.equal(root.find('ui-choice').length, 4);
  assert.equal(root.find('ui-qp').length, 1);
  assert.ok(dock.style.props['--dock-h'].endsWith('px'));
  assert.ok(calls.resize >= 1, 'resizeStage after building the dock');
  assert.equal(L().phase, 'wave');
  game.render();
  game.destroy();
  uninstallDom();
});

test('every tap drains one cell; hit sounds are throttled; a miss costs too', () => {
  const { game, tapEvent, calls, energy, L } = started();
  const e = waitForEnemy(game);
  const hp0 = e.hp, side = e.side;
  tapEvent(side);
  game.update(0.001);
  assert.ok(e.hp < hp0 || !L().enemies.includes(e), 'enemy damaged or killed');
  assert.equal(energy.value, ENERGY_MAX - 1);
  tapEvent(side === 'left' ? 'right' : 'left');
  game.update(0.001);
  assert.equal(energy.value, ENERGY_MAX - 2, 'a miss costs too');
  const before = calls.sfx.filter((n) => n === 'step').length;
  for (let i = 0; i < 40; i++) tapEvent('center');
  game.update(0.001);
  assert.ok(calls.sfx.filter((n) => n === 'step').length - before <= 2, 'rapid taps do not spam sfx');
  game.render();
  game.destroy();
  uninstallDom();
});

test('answering fills the bar by the session gain, never attacks; a wrong answer locks the panel ~0.6 s with the answer shown', async () => {
  const { game, energy, dock, ctx, L } = started();
  game.debug.drain();
  assert.equal(energy.value, 0);
  const root = dock.children[0];
  let e = null;
  for (let i = 0; i < 800 && !e; i++) { game.update(0.03); e = L().enemies[0] || null; }
  const hp0 = e.hp;
  clickChoice(root, 0);
  assert.deepEqual(ctx.session.log, [0]);
  assert.equal(energy.value, 2, 'fake session gain');
  assert.equal(e.hp, hp0, 'answers do not attack');
  game.update(0.001);
  assert.equal(L().combo, 1);
  assert.equal(root.find('ti-pip').filter((p) => p.classList.contains('on')).length, 1);
  await new Promise((r) => setTimeout(r, 450)); // the panel advances after a correct answer
  clickChoice(root, 1);
  assert.equal(energy.value, 2, 'wrong: no energy');
  assert.equal(L().combo, 0);
  const btns = root.find('ui-choice');
  assert.ok(btns.every((b) => b.disabled), 'locked');
  assert.ok(btns[0].classList.contains('right'), 'correct answer highlighted');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(root.find('ui-choice').every((b) => b.disabled), 'still locked at 0.3 s');
  await new Promise((r) => setTimeout(r, 450));
  assert.ok(root.find('ui-choice').some((b) => !b.disabled), 'next question after ~0.6 s');
  game.destroy();
  assert.equal(dock.children.length, 0);
  uninstallDom();
});

test('0 energy: tap is a weak attack with feedback (hud shake + sound + canvas hint), throttled', () => {
  const { game, tapEvent, calls, energy, L } = started();
  game.debug.drain();
  const e = waitForEnemy(game);
  const hp0 = e.hp;
  tapEvent(e.side);
  game.update(0.001);
  assert.ok(e.hp < hp0, 'still damages');
  assert.ok(hp0 - e.hp <= Math.max(1, Math.round(L().tapDmg() * 0.25)));
  assert.equal(energy.value, 0);
  assert.equal(calls.shake, 1);
  assert.ok(calls.sfx.includes('wrong'));
  assert.ok(game.debug.fx.hint, 'on-canvas hint');
  for (let i = 0; i < 10; i++) { tapEvent('left'); tapEvent('right'); game.update(0.01); }
  assert.equal(calls.shake, 1, 'shake throttled');
  assert.ok(calls.sfx.filter((n) => n === 'wrong').length <= 1, 'sound throttled');
  game.render();
  game.destroy();
  uninstallDom();
});

test('boss: any tap hits, upgrade buttons spend gold', () => {
  const { game, tapEvent, dock, L } = started();
  game.debug.toBoss();
  game.update(0.05);
  assert.equal(L().phase, 'boss');
  const hp0 = L().boss.hp;
  tapEvent('center');
  game.update(0.001);
  assert.equal(L().boss.hp, hp0, 'shielded boss: a tap never reaches the body');
  assert.ok(game.debug.toWindow());
  game.update(0.2); // the shield miss left a 0.16 s cooldown
  tapEvent('center');
  game.update(0.001);
  assert.ok(L().boss.hp < hp0);
  game.debug.giveGold(1e6);
  game.update(0.001);
  const [sw, al] = dock.children[0].find('ti-up');
  assert.ok(sw.classList.contains('can'));
  sw.dispatch('click');
  al.dispatch('click');
  assert.equal(L().swordLv, 2);
  assert.equal(L().allyLv, 1);
  game.update(0.001);
  assert.match(sw.find('ti-up-t')[0].textContent, /Lv\.2/);
  game.destroy();
  uninstallDom();
});

test('collision: with energy it costs cells (no heart); at 0 it costs a heart', () => {
  const { game, hearts, energy, L } = started();
  game.update(0.001);
  L().enemies.push({ id: 99, side: 'left', x: 0.45, hp: 500, maxHp: 500, kind: 'mob' });
  game.update(0.05);
  assert.equal(hearts.value, 3);
  assert.equal(energy.value, ENERGY_MAX - 4);
  game.debug.drain();
  L().hero.invincible = 0;
  L().enemies.length = 0;
  L().enemies.push({ id: 98, side: 'right', x: 0.55, hp: 500, maxHp: 500, kind: 'mob' });
  game.update(0.05);
  assert.equal(hearts.value, 2);
  game.destroy();
  uninstallDom();
});

test('streak overdrive: 5 correct answers in a row show the lightning buff in the dock', () => {
  const { game, dock, L } = started();
  const root = dock.children[0];
  for (let i = 0; i < 5; i++) { clickChoice(root, 0); game.debug.panel.next(); }
  game.update(0.001);
  assert.ok(L().buffs.overdrive > 0);
  assert.equal(L().combo, 0);
  assert.ok(root.find('ti-gold')[0].classList.contains('od'));
  assert.match(root.find('ti-streak')[0].textContent, /⚡/);
  game.destroy();
  uninstallDom();
});

test('hearts: game over -> endGame(stage) once after the short KO beat; the panel is disabled', () => {
  const { game, calls, hearts, L, dock } = started();
  game.debug.drain();
  hearts.value = 1;
  L().stage = 4;
  game.update(0.001);
  L().enemies.push({ id: 99, side: 'left', x: 0.45, hp: 50, maxHp: 50, kind: 'mob' });
  game.update(0.05);
  assert.equal(hearts.value, 0);
  assert.equal(L().over, true);
  assert.deepEqual(calls.end, [], 'KO beat first');
  assert.ok(dock.children[0].find('ui-qp')[0].classList.contains('off'));
  for (let i = 0; i < 40; i++) game.update(0.05);
  assert.deepEqual(calls.end, [4]);
  assert.ok(calls.sfx.includes('hit'));
  game.render();
  game.destroy();
  uninstallDom();
});

test('destroy unsubscribes input, clears the dock/timers/panel, and later calls are harmless', () => {
  const { game, subs, dock, calls } = started();
  assert.equal(subs.get('tap').size, 1);
  game.destroy();
  assert.equal(subs.get('tap').size, 0);
  assert.equal(dock.children.length, 0);
  game.update(0.05);
  game.render();
  game.resize();
  assert.deepEqual(calls.end, []);
  uninstallDom();
});

test('boss: arena taps remove projectiles by side (left/right), the body stays shielded until the last one is gone', () => {
  const { game, tapEvent, calls, L } = started();
  game.debug.toBoss();
  game.update(0.05);
  for (let i = 0; i < 200 && !L().projectiles.length; i++) game.update(0.05);
  assert.equal(L().projectiles.length, 1);
  const hp0 = L().boss.hp;
  tapEvent('left');                      // wrong side: a miss, no damage
  game.update(0.2);
  assert.equal(L().projectiles.length, 1);
  assert.equal(L().boss.hp, hp0);
  const e0 = L().energyValue;
  tapEvent('right');
  game.update(0.001);
  assert.equal(L().projectiles.length, 0, 'right tap removes the shot from the right');
  assert.equal(L().energyValue, e0 - 1);
  assert.equal(L().boss.shielded, false, 'window open');
  assert.ok(calls.sfx.includes('magic'), 'shield-down sound');
  game.update(0.2);
  tapEvent('center');
  game.update(0.001);
  assert.ok(L().boss.hp < hp0);
  game.destroy();
  uninstallDom();
});
