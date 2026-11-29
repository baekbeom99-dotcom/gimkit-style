// Titan Rush renderer on a Proxy 2D mock: both biomes x wave / boss / waitQuiz / overdrive, balanced save/restore, no throw at any height.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTitans, biomeOf, BIOME_COUNT } from '../js/games/titans/logic.js';
import { createFx, fxEvents, fxUpdate, drawTitans, layoutOf, fmtNum } from '../js/games/titans/render.js';
import { BIOMES, biomeAt } from '../js/games/titans/themes.js';

function makeProxyG2d() {
  let depth = 0, minDepth = 0;
  const calls = [];
  const g = new Proxy({}, {
    get: (_t, k) => {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k === 'measureText') return (s) => ({ width: String(s).length * 8 });
      if (k === 'save') return () => { depth++; };
      if (k === 'restore') return () => { depth--; minDepth = Math.min(minDepth, depth); };
      return (...a) => { calls.push(k); for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`); };
    },
    set: () => true,
  });
  return { g, depth: () => depth, minDepth: () => minDepth, calls };
}
const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const Hs = [200, 320, 503, 640];

function scene(biome, kind) {
  const energy = { value: kind === 'noEnergy' ? 0 : 20, max: 20, spend(n) { this.value -= n; return true; }, add(n) { this.value = Math.min(20, this.value + n); return this.value; } };
  const s = createTitans({ rng: seeded(3), energy });
  s.stage = biome + 1; s.biome = biomeOf(s.stage);
  s.allyLv = 12; s.swordLv = 12;
  if (kind === 'wave' || kind === 'overdrive' || kind === 'noEnergy') for (let i = 0; i < 70; i++) s.update(0.05);
  if (kind === 'boss') { s.wave.killed = s.wave.target; s.update(0.05); }
  if (kind === 'overdrive') { s.buffs.overdrive = 3; s.combo = 4; }
  return s;
}

test('both biomes x wave/boss/overdrive/noEnergy render without throwing at every height, save/restore balanced', () => {
  assert.equal(BIOMES.length, BIOME_COUNT);
  for (const biome of [0, 1, 2, 3]) {
    for (const kind of ['wave', 'boss', 'noEnergy', 'overdrive']) {
      for (const H of Hs) {
        const s = scene(biome, kind);
        if (kind === 'boss') assert.equal(s.phase, 'boss');
        const fx = createFx(seeded(9));
        const { g, depth, minDepth, calls } = makeProxyG2d();
        fxEvents(fx, s.drainEvents(), s);
        if (kind === 'noEnergy') fxEvents(fx, [{ type: 'noEnergy' }], s);
        for (let f = 0; f < 6; f++) {
          fxUpdate(fx, 0.03, s);
          drawTitans(g, 360, H, { s, hints: f % 2 ? 'wave' : 'boss' }, fx, f * 0.13);
        }
        assert.equal(depth(), 0, `${biome}/${kind}/${H} depth`);
        assert.ok(minDepth() >= 0, 'restore never below zero');
        assert.ok(calls.length > 50);
      }
    }
  }
});

test('every fx event kind renders (slashes, numbers, gold, banner, flashes, bolts)', () => {
  const s = scene(0, 'boss');
  const fx = createFx(seeded(1));
  const evs = [
    { type: 'stageStart', stage: 2, biome: 1, target: 5 }, { type: 'bossStart', stage: 1 },
    { type: 'hit', boss: true, dmg: 1234, crit: true, source: 'tap' }, { type: 'hit', id: 4, dmg: 12, crit: false, source: 'tap', x: 0.2 },
    { type: 'hit', id: 4, dmg: 12, source: 'ally', x: 0.8 }, { type: 'hit', boss: true, dmg: 99, source: 'ally' }, { type: 'hit', id: 5, dmg: 99999, source: 'overdrive', x: 0.7 },
    { type: 'kill', id: 4, x: 0.3, gold: 5 }, { type: 'goldGain', amount: 12345, source: 'kill' }, { type: 'goldGain', amount: 9, source: 'boss' },
    { type: 'heroHit', reason: 'wave', heart: true }, { type: 'heroHit', reason: 'wave', heart: false }, { type: 'energyHit', cost: 4, value: 6 }, { type: 'noEnergy' },
    { type: 'hit', id: 6, dmg: 1, crit: false, weak: true, source: 'tap', x: 0.3 }, { type: 'overdrive', dmg: 10 }, { type: 'miss', dir: 'left' },
    { type: 'upgrade', kind: 'sword', level: 3 }, { type: 'upgrade', kind: 'ally', level: 1 }, { type: 'bossTimeout', hp: 5 }, { type: 'bossClear', stage: 1 },
    { type: 'gameOver', stage: 3 }, { type: 'unknown' },
  ];
  fxEvents(fx, evs, s);
  assert.ok(fx.nums.length && fx.slashes.length && fx.golds.length && fx.bolts.length && fx.banner);
  assert.ok(fx.hint, 'no-energy hint shown');
  assert.ok(fx.nums.some((n) => n.kind === 'weak') && fx.nums.some((n) => n.kind === 'energy'));
  for (const H of Hs) {
    const { g, depth } = makeProxyG2d();
    for (let i = 0; i < 40; i++) { fxUpdate(fx, 0.04, s); drawTitans(g, 360, H, { s, hints: null }, fx, i * 0.04); }
    assert.equal(depth(), 0);
  }
  s.allyLv = 0; // ally bolts keep spawning in the boss phase
  for (let i = 0; i < 40; i++) fxUpdate(fx, 0.04, s);
  assert.equal(fx.nums.length, 0, 'effects expire');
  assert.equal(fx.slashes.length + fx.golds.length + fx.bolts.length + fx.puffs.length, 0);
  assert.equal(fx.banner, null);
});

test('no-energy hint is rate-limited (not re-triggered while fresh) and expires', () => {
  const s = scene(0, 'noEnergy');
  const fx = createFx(seeded(4));
  fxEvents(fx, [{ type: 'noEnergy' }], s);
  const first = fx.hint;
  fxUpdate(fx, 0.2, s);
  fxEvents(fx, [{ type: 'noEnergy' }, { type: 'noEnergy' }], s);
  assert.equal(fx.hint, first, 'same hint object: not restarted');
  fxUpdate(fx, 0.4, s); // t = 0.6 > 0.5
  fxEvents(fx, [{ type: 'noEnergy' }], s);
  assert.notEqual(fx.hint, first, 'restarted after 0.5 s');
  for (let i = 0; i < 40; i++) fxUpdate(fx, 0.05, s);
  assert.equal(fx.hint, null);
});

test('fx lists stay capped under rapid tapping', () => {
  const s = scene(0, 'boss');
  const fx = createFx(seeded(2));
  for (let i = 0; i < 300; i++) fxEvents(fx, [{ type: 'hit', boss: true, dmg: 5, crit: i % 3 === 0, source: 'tap' }, { type: 'hit', id: 1, dmg: 5, source: 'ally', x: 0.2 }], s);
  assert.ok(fx.nums.length <= 22 && fx.slashes.length <= 10 && fx.bolts.length <= 8);
});

test('layout scales with H and stays inside the arena', () => {
  for (const H of Hs) {
    const L = layoutOf(360, H);
    assert.ok(L.groundTop < L.feetY && L.feetY < H, `feet inside H=${H}`);
    assert.ok(L.cu >= 0.66 && L.cu <= 1.3);
    assert.ok(L.feetY - 160 * L.bu > -60, 'boss crown stays near the top'); // sanity: not absurdly tall for the stage
  }
  assert.ok(layoutOf(360, 640).cu > layoutOf(360, 200).cu);
});

test('themes: biomeAt wraps, every layer kind has data, fmtNum compacts', () => {
  assert.equal(biomeAt(0).id, 'forest');
  assert.equal(biomeAt(1).id, 'neon');
  assert.equal(biomeAt(2).id, 'snow');
  assert.equal(biomeAt(3).id, 'volcano');
  assert.equal(biomeAt(4).id, 'forest');
  assert.equal(biomeAt(-1).id, 'volcano');
  for (const b of BIOMES) {
    assert.ok(b.sky.length >= 4 && b.layers.length >= 3 && b.enemy.kind && b.boss.kind && b.ground.pattern);
    for (const ly of b.layers) assert.ok(ly.items.length > 0);
  }
  assert.deepEqual([0, 999, 1000, 1234, 12345, 1500000, 2.5e9].map(fmtNum), ['0', '999', '1K', '1.2K', '12K', '1.5M', '2.5B']);
});

// ---- boss fight v3: projectiles, shield bubble, telegraph, phase banner / notches, pops
function bossScene(biome, phaseIdx, state) {
  const s = scene(biome, 'boss');
  s.allyLv = 0; // allies would melt the boss during a window and change its phase
  s.boss.hp = s.boss.maxHp * [1, 0.6, 0.3][phaseIdx];
  s.update(0.05);
  if (phaseIdx === 2) s.boss.cycle.cursor = 2; // phase 3: big shot + left shot patterns come up
  if (state === 'window') s.skipToWindow();
  else if (state === 'volley') for (let i = 0; i < 400 && s.projectiles.length < (phaseIdx ? 2 : 1); i++) s.update(0.05);
  else if (state === 'telegraph') for (let i = 0; i < 4; i++) s.update(0.05);
  return s;
}

test('boss fight render: both biomes x 3 phases x telegraph / shielded volley / open window at every height', () => {
  for (const biome of [0, 1]) {
    for (const phaseIdx of [0, 1, 2]) {
      for (const state of ['telegraph', 'volley', 'window']) {
        for (const H of Hs) {
          const s = bossScene(biome, phaseIdx, state);
          assert.equal(s.boss.phaseIdx, phaseIdx);
          if (state === 'window') assert.equal(s.boss.shielded, false); else assert.equal(s.boss.shielded, true);
          if (state === 'volley') assert.ok(s.projectiles.length >= 1, `${biome}/${phaseIdx} has shots`);
          const fx = createFx(seeded(9));
          fxEvents(fx, s.drainEvents(), s);
          fxEvents(fx, [
            { type: 'projectileRemoved', id: 1, side: 'right', x: 0.5, big: false, by: 'tap' },
            { type: 'projectileRemoved', id: 2, side: 'left', x: 0.2, big: true, by: 'hit' },
            { type: 'projectileTap', id: 3, side: 'left', x: 0.15, big: true, removed: false },
            { type: 'shieldDown' }, { type: 'shieldUp' }, { type: 'bossPhase', n: 2 }, { type: 'bossPhase', n: 3 },
          ], s);
          assert.ok(fx.pops.length === 3 && fx.banner && fx.banner.text.includes('PHASE 3'));
          const { g, depth, minDepth, calls } = makeProxyG2d();
          for (let f = 0; f < 8; f++) {
            s.update(0.03);
            fxEvents(fx, s.drainEvents(), s);
            fxUpdate(fx, 0.03, s);
            drawTitans(g, 360, H, { s, hints: f % 2 ? 'boss' : null }, fx, f * 0.11);
          }
          assert.equal(depth(), 0, `${biome}/${phaseIdx}/${state}/${H} depth`);
          assert.ok(minDepth() >= 0);
          assert.ok(calls.length > 80);
        }
      }
    }
  }
});

test('boss fight render: phase 3 draws big shots, left echoes and both biomes projectile kinds', () => {
  const kinds = [];
  for (const biome of [0, 1]) {
    const s = bossScene(biome, 2, 'telegraph');
    s.boss.cycle.cursor = 0;
    const want = [{ big: true, side: 'right' }, { big: false, side: 'left' }, { big: false, side: 'right' }];
    s.projectiles.length = 0;
    want.forEach((w, i) => s.projectiles.push({ id: 90 + i, side: w.side, x: w.side === 'right' ? 0.55 - i * 0.05 : 0.12 + i * 0.03, speed: 0.1, hp: w.big ? 1 : 1, maxHp: w.big ? 2 : 1, big: w.big, age: i * 0.2 }));
    const { g, depth } = makeProxyG2d();
    const fx = createFx(seeded(2));
    drawTitans(g, 360, 320, { s, hints: 'boss' }, fx, 1.3);
    assert.equal(depth(), 0);
    kinds.push(biomeAt(biome).proj.small.kind + '/' + biomeAt(biome).proj.big.kind);
  }
  assert.deepEqual(kinds, ['leaf/thorn', 'orb/rocket']);
});

test('boss fight render: pops / shield / banner effects expire and stay capped', () => {
  const s = bossScene(0, 0, 'volley');
  const fx = createFx(seeded(5));
  for (let i = 0; i < 60; i++) fxEvents(fx, [{ type: 'projectileRemoved', id: i, side: 'right', x: 0.5, big: false, by: 'tap' }], s);
  assert.ok(fx.pops.length <= 10);
  fxEvents(fx, [{ type: 'shieldDown' }, { type: 'bossPhase', n: 2 }], s);
  assert.ok(fx.shieldBreak > 0 && fx.phaseFlash > 0);
  s.allyLv = 0;
  for (let i = 0; i < 80; i++) fxUpdate(fx, 0.04, s);
  assert.equal(fx.pops.length, 0);
  assert.equal(fx.shieldBreak, 0);
  assert.equal(fx.phaseFlash, 0);
  assert.equal(fx.banner, null);
});

test('boss fight render: boss objects without a cycle (old shape) still draw', () => {
  const s = scene(1, 'boss');
  s.boss = { hp: 50, maxHp: 100, timeLeft: 20, x: 0.78 };
  const { g, depth } = makeProxyG2d();
  const fx = createFx(seeded(1));
  drawTitans(g, 360, 320, { s, hints: null }, fx, 0.5);
  assert.equal(depth(), 0);
});

test('sword skills: each tap picks an action from what it hits; skills render and expire', async () => {
  const R = await import('../js/games/titans/render.js');
  const fx = R.createFx(() => 0.5);
  const seen = new Set();
  const targets = [{ x: 0.1, boss: false }, { x: 0.4, boss: false }, { x: 0.78, boss: true }, { x: 0.45, boss: false }];
  for (let i = 0; i < 80; i++) seen.add(R.pickSkill(fx, targets[i % targets.length]));
  for (const k of ['wave', 'thrust', 'cross', 'smash', 'slash', 'whirl']) assert.ok(seen.has(k), `skill ${k} is reachable`);
  assert.equal(R.pickSkill(fx, { x: 0.1, weak: true }), 'slash', 'a weak tap is always the small slash');
  const { g } = makeProxyG2d();
  const t = scene(3, 'boss');
  for (const kind of Object.keys(R.SKILL_LIFE)) fx.skills.push({ kind, x: 0.7, side: 'right', boss: kind === 'smash', dir: 1, t: 0.05, life: R.SKILL_LIFE[kind], seed: 0.2 });
  for (const h of [200, 260, 340]) {
    assert.doesNotThrow(() => R.drawTitans(g, 360, h, { s: t, hints: null, empty: true }, fx, 1.2));
  }
  R.fxUpdate(fx, 1, t);
  assert.equal(fx.skills.length, 0, 'skills expire');
});
