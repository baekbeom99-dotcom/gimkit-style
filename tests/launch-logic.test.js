import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMALS, CAPES, buyAnimal, buyCape, selectCape, buyUpgrade, selectAnimal, upgradeCost, chargeSeconds,
  createCharge, mashMult, MASH_CAP, thrustCount, LAUNCH_DEG, coinsFor, createFlight, MIN_POWER, CHARGE_BASE_SEC,
} from '../js/games/launch/logic.js';
import { defaultSave, CAPE_IDS, sanitizeSave, maxPowerLevel } from '../js/games/launch/save.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const fly = (opts, seed = 1) => { const f = createFlight({ rng: seeded(seed), ...opts }); for (let i = 0; i < 20000 && !f.landed; i++) f.update(1 / 30); return f; };

test('buying animals, launchpad upgrades, and capes works and rejects insufficient coins', () => {
  const s = defaultSave();
  assert.equal(buyAnimal(s, 'cat'), false);
  assert.equal(buyCape(s, 'cloth'), false);
  s.coins = 1000;
  assert.equal(buyAnimal(s, 'cat'), true);
  assert.equal(s.coins, 1000 - ANIMALS.cat.cost); assert.equal(s.animals.selected, 'cat');
  assert.equal(buyAnimal(s, 'cat'), false);
  assert.equal(buyAnimal(s, 'ghost'), false);
  assert.equal(selectAnimal(s, 'dragon'), false);

  const c0 = s.coins;
  assert.equal(buyUpgrade(s, 'power'), true);
  assert.equal(s.pad.power, 1); assert.equal(s.coins, c0 - upgradeCost('power', 0));
  assert.equal(buyUpgrade(s, 'nope'), false);

  assert.equal(buyCape(s, 'cloth'), true);
  assert.deepEqual(s.capes.owned, ['cloth']); assert.equal(s.capes.selected, 'cloth');
  assert.equal(buyCape(s, 'cloth'), false);
  assert.equal(selectCape(s, 'cloth'), true); assert.equal(s.capes.selected, null);
  assert.equal(selectCape(s, 'cloth'), true); assert.equal(s.capes.selected, 'cloth');
  assert.equal(selectCape(s, 'cosmic'), false);
});

test('capes only: price increases with stronger gliding performance', () => {
  assert.equal(CAPE_IDS.length, 14);
  for (let i = 1; i < CAPE_IDS.length; i++) {
    const prev = CAPES[CAPE_IDS[i - 1]], cur = CAPES[CAPE_IDS[i]];
    assert.ok(cur.cost > prev.cost, `${cur.id} cost > ${prev.id}`);
    assert.ok(cur.lift > prev.lift, `${cur.id} lift > ${prev.id}`);
    assert.ok(cur.drag < prev.drag, `${cur.id} drag < ${prev.drag}`);
  }
});

test('gliding capes extend flight distance strictly with tier', () => {
  const avg = (cape) => { let t = 0; for (let k = 1; k <= 8; k++) t += fly({ power: 5, cape }, k).distance; return t / 8; };
  const dNone = avg(null), dCloth = avg('cloth'), dCosmic = avg('cosmic');
  assert.ok(dCloth > dNone, `cloth (${dCloth}) > none (${dNone})`);
  assert.ok(dCosmic > dCloth, `cosmic (${dCosmic}) > cloth (${dCloth})`);
});

test('upgrade max level and time upgrade', () => {
  const s = defaultSave(); s.coins = 1e9;
  for (let i = 0; i < 20; i++) buyUpgrade(s, 'time');
  assert.equal(s.pad.time, 5);
  assert.equal(chargeSeconds(s), CHARGE_BASE_SEC + 5);
  for (let i = 0; i < 20; i++) buyUpgrade(s, 'power');
  assert.equal(s.pad.power, 10);
  // 용 이후 신수 1마리 구입할 때마다 발사대 최대 레벨 +3 해금 (10 -> 13 -> 16 -> 19 -> 22)
  assert.equal(buyAnimal(s, 'dragon'), true);
  assert.equal(maxPowerLevel(s), 10);
  for (const [id, cap] of [['unicorn', 13], ['griffin', 16], ['phoenix', 19], ['starlord', 22]]) {
    assert.equal(buyAnimal(s, id), true);
    assert.equal(maxPowerLevel(s), cap);
    for (let i = 0; i < 5; i++) buyUpgrade(s, 'power');
    assert.equal(s.pad.power, cap);
  }
  assert.equal(sanitizeSave(s).pad.power, 22);
});

test('charge: points, combo bonus, wrong penalty floor, min power, pad time extension', () => {
  const c = createCharge({ save: defaultSave() });
  assert.equal(c.power, MIN_POWER);
  c.answer(true); c.answer(true); assert.equal(c.points, 2);
  c.answer(true); assert.equal(c.points, 3.5);
  assert.equal(c.answer(false), -0.5); assert.equal(c.points, 3); assert.equal(c.combo, 0);
  const d = createCharge({ save: defaultSave() });
  d.answer(false); d.answer(false); assert.equal(d.points, 0);
  d.update(99); assert.equal(d.done, true); assert.equal(d.answer(true), 0);
  const s = defaultSave(); s.pad.time = 3;
  assert.equal(createCharge({ save: s }).total, CHARGE_BASE_SEC + 3);
});

test('mash multiplier grows with taps and caps; thrust count is one per two correct', () => {
  assert.equal(mashMult(0), 1); assert.equal(mashMult(-5), 1); assert.equal(mashMult(NaN), 1);
  assert.ok(mashMult(10) > 1 && mashMult(20) > mashMult(10));
  assert.equal(mashMult(MASH_CAP), mashMult(MASH_CAP * 10));
  assert.equal(thrustCount(0), 0); assert.equal(thrustCount(1), 0); assert.equal(thrustCount(5), 2); assert.equal(thrustCount(undefined), 0);
});

test('thrusts: fire in the air, trigger spin barrel-roll, add speed and travel farther', () => {
  const f = createFlight({ power: 5, thrusts: 3, rng: seeded(2) });
  assert.equal(f.thrustsLeft, 3);
  const evs = [];
  let sawSpin = false;
  for (let i = 0; i < 20000 && !f.landed; i++) {
    f.update(1 / 30);
    if (f.spin > 0) sawSpin = true;
    evs.push(...f.drainEvents().filter((e) => e.type === 'thrust'));
  }
  assert.ok(sawSpin, 're-thrust drives barrel-roll spin');
  assert.ok(evs.length >= 1 && evs.length <= 3);
  assert.deepEqual(evs.map((e) => e.n), evs.map((_, i) => i + 1));
  const avg = (t) => { let s = 0; for (let k = 1; k <= 8; k++) s += fly({ power: 5, thrusts: t }, k).distance; return s / 8; };
  assert.ok(avg(3) > avg(1) && avg(1) > avg(0));
  for (const t of [-2, NaN, 50]) assert.ok(fly({ power: 4, thrusts: t }, 3).landed);
});

test('stronger animals and padLv launch with a bigger forward vector', () => {
  const v = (animal, padLv = 0) => createFlight({ power: 5, animal, padLv, rng: seeded(1) }).v0;
  assert.ok(v('cat') > v('penguin') && v('dragon') > v('fox'));
  assert.ok(v('penguin', 5) > v('penguin', 0));
  const f = createFlight({ power: 5, rng: seeded(1) });
  assert.ok(f.vx > 0 && f.vy > 0 && Math.abs(Math.atan2(f.vy, f.vx) * 180 / Math.PI - LAUNCH_DEG) < 0.01);
});

test('flight: finite, deterministic, more power goes farther, zero power still flies', () => {
  const a = fly({ power: 5 }, 9), b = fly({ power: 5 }, 9);
  assert.ok(a.landed); assert.equal(a.distance, b.distance);
  const avg = (p) => { let t = 0; for (let s = 1; s <= 12; s++) t += fly({ power: p }, s).distance; return t / 12; };
  assert.ok(avg(2) < avg(5) && avg(5) < avg(10));
  const z = fly({ power: MIN_POWER }); assert.ok(z.landed && z.distance > 5);
  for (const p of [0, 0.5, 1, 50, 500]) assert.ok(fly({ power: p, mult: 3, animal: 'dragon', padLv: 10, cape: 'cosmic' }, 4).landed);
});

test('flight objects: ring speeds up, coin box gives coins; events drain', () => {
  const f = createFlight({ power: 6, rng: seeded(5) });
  f.objects.length = 0;
  f.objects.push({ kind: 'ring', x: f.x + 1, y: f.y + 1, r: 3, used: false });
  const vx0 = f.vx; f.update(0.05);
  assert.ok(f.vx > vx0 * 1.1);
  assert.equal(f.drainEvents().some((e) => e.type === 'ring'), true);
  assert.deepEqual(f.drainEvents(), []);
  const b = createFlight({ power: 6, rng: seeded(5) }); b.objects.length = 0;
  b.objects.push({ kind: 'box', x: b.x + 1, y: b.y + 1, r: 3, used: false });
  b.update(0.05); assert.ok(b.bonusCoins >= 10);
  // 동전 크기 축소 및 링 빈도수 감소 확인
  const s = createFlight({ power: 8, cape: 'cosmic', rng: seeded(9) });
  for (let i = 0; i < 600 && !s.landed; i++) s.update(1 / 30);
  const rings = s.objects.filter((o) => o.kind === 'ring');
  const coins = s.objects.filter((o) => o.kind === 'box');
  assert.ok(coins.length > rings.length, `coins(${coins.length}) > rings(${rings.length})`);
  assert.ok(coins.every((o) => o.r <= 1.2));
});

test('coinsFor is at least 1 and grows with distance', () => {
  assert.equal(coinsFor(0, 'penguin'), 1);
  assert.ok(coinsFor(200, 'penguin') > coinsFor(50, 'penguin'));
  assert.ok(coinsFor(100, 'dragon') > coinsFor(100, 'penguin'));
});

test('superhero flight: low altitude, rolls once on the way down, lands without bouncing or sliding', () => {
  const f = createFlight({ power: 6, thrusts: 2, rng: seeded(3) });
  let prevRoll = 0, ok = true;
  for (let i = 0; i < 20000 && !f.landed; i++) { f.update(1 / 30); if (f.roll < prevRoll) ok = false; prevRoll = f.roll; }
  assert.ok(f.landed && ok);
  assert.ok(f.maxY < 12);
  assert.equal(f.roll, 1); assert.equal(f.bounces, 0);
  const x = f.x; for (let i = 0; i < 30; i++) f.update(1 / 30);
  assert.equal(f.x, x); assert.equal(f.y, 0);
});

test('mythic animals scale up progressively and rockets/warps add thrusts & warp jumps', () => {
  const scales = ['penguin', 'cat', 'bunny', 'fox', 'bear', 'dragon', 'unicorn', 'griffin', 'phoenix', 'starlord'].map((id) => ANIMALS[id].scale);
  for (let i = 1; i < scales.length; i++) assert.ok(scales[i] > scales[i - 1]);
  const fr = createFlight({ power: 5, thrusts: 1, cape: 'turbo', rng: seeded(5) });
  assert.equal(fr.thrustsLeft, 1 + CAPES.turbo.extraThrusts);
  const fw = createFlight({ power: 6, thrusts: 2, animal: 'starlord', cape: 'galaxy', rng: seeded(7) });
  let sawWarp = false;
  for (let i = 0; i < 4000 && !fw.landed; i++) {
    fw.update(1 / 30);
    if (fw.drainEvents().some((e) => e.type === 'warp')) sawWarp = true;
  }
  assert.ok(fw.landed && sawWarp && fw.distance > 1200, `starlord+galaxy distance=${fw.distance}`);
});
