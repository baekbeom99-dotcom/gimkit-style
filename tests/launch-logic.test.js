import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMALS, ITEMS, buyAnimal, buyUpgrade, buyItem, toggleEquip, selectAnimal, upgradeCost, chargeSeconds,
  createCharge, mashMult, MASH_CAP, thrustCount, LAUNCH_DEG, coinsFor, createFlight, MIN_POWER, CHARGE_BASE_SEC,
} from '../js/games/launch/logic.js';
import { defaultSave } from '../js/games/launch/save.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const fly = (opts, seed = 1) => { const f = createFlight({ rng: seeded(seed), ...opts }); for (let i = 0; i < 20000 && !f.landed; i++) f.update(1 / 30); return f; };

test('buying: success, not enough coins, duplicates leave state unchanged', () => {
  const s = defaultSave();
  assert.equal(buyAnimal(s, 'cat'), false);
  assert.equal(s.coins, 0); assert.deepEqual(s.animals.owned, ['penguin']);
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
  assert.equal(buyItem(s, 'time'), true); assert.equal(s.items.time, 1);
  s.coins = 0;
  assert.equal(buyItem(s, 'time'), false); assert.equal(s.items.time, 1);
});

test('upgrade max level and time upgrade', () => {
  const s = defaultSave(); s.coins = 1e9;
  for (let i = 0; i < 20; i++) buyUpgrade(s, 'time');
  assert.equal(s.pad.time, 5);
  assert.equal(chargeSeconds(s), CHARGE_BASE_SEC + 5);
});

test('equip needs ownership and has 2 slots', () => {
  const s = defaultSave();
  assert.equal(toggleEquip(s, 'jump'), false);
  s.items = { jump: 1, time: 1, rocket: 1 };
  assert.equal(toggleEquip(s, 'jump'), true); assert.equal(toggleEquip(s, 'time'), true);
  assert.equal(toggleEquip(s, 'rocket'), false);
  assert.equal(toggleEquip(s, 'jump'), true); assert.deepEqual(s.equipped, ['time']);
});

test('charge: points, combo bonus, wrong penalty floor, min power', () => {
  const c = createCharge({ save: defaultSave() });
  assert.equal(c.power, MIN_POWER);
  c.answer(true); c.answer(true); assert.equal(c.points, 2);
  c.answer(true); assert.equal(c.points, 3.5);
  assert.equal(c.answer(false), -0.5); assert.equal(c.points, 3); assert.equal(c.combo, 0);
  const d = createCharge({ save: defaultSave() });
  d.answer(false); d.answer(false); assert.equal(d.points, 0);
  d.update(99); assert.equal(d.done, true); assert.equal(d.answer(true), 0);
});

test('charge items: time +5s, shield cancels one wrong, boost x1.2, consumed once', () => {
  const s = defaultSave(); s.items = { time: 1, shield: 1, boost: 1 }; s.equipped = ['time', 'shield'];
  const c = createCharge({ save: s });
  assert.equal(c.total, CHARGE_BASE_SEC + 5);
  assert.deepEqual(s.items, { boost: 1 });
  assert.deepEqual(s.equipped, []);
  c.answer(true); c.answer(false); assert.equal(c.points, 1);
  c.answer(false); assert.equal(c.points, 0.5);
  const s2 = defaultSave(); s2.items = { boost: 1 }; s2.equipped = ['boost'];
  const b = createCharge({ save: s2 }); b.answer(true);
  assert.equal(b.power, 1.2);
});

test('mash multiplier grows with taps and caps; thrust count is one per two correct', () => {
  assert.equal(mashMult(0), 1); assert.equal(mashMult(-5), 1); assert.equal(mashMult(NaN), 1);
  assert.ok(mashMult(10) > 1 && mashMult(20) > mashMult(10));
  assert.equal(mashMult(MASH_CAP), mashMult(MASH_CAP * 10));
  assert.equal(thrustCount(0), 0); assert.equal(thrustCount(1), 0); assert.equal(thrustCount(5), 2); assert.equal(thrustCount(undefined), 0);
});

test('thrusts: fire in the air one after another, each adds speed, and travel is farther', () => {
  const f = createFlight({ power: 5, thrusts: 3, rng: seeded(2) });
  assert.equal(f.thrustsLeft, 3);
  const evs = [];
  for (let i = 0; i < 20000 && !f.landed; i++) { f.update(1 / 30); evs.push(...f.drainEvents().filter((e) => e.type === 'thrust')); }
  assert.ok(evs.length >= 1 && evs.length <= 3);
  assert.deepEqual(evs.map((e) => e.n), evs.map((_, i) => i + 1));
  const avg = (t) => { let s = 0; for (let k = 1; k <= 8; k++) s += fly({ power: 5, thrusts: t }, k).distance; return s / 8; };
  assert.ok(avg(3) > avg(1) && avg(1) > avg(0));
  for (const t of [-2, NaN, 50]) assert.ok(fly({ power: 4, thrusts: t }, 3).landed);
});

test('stronger animals launch with a bigger forward vector', () => {
  const v = (animal) => createFlight({ power: 5, animal, rng: seeded(1) }).v0;
  assert.ok(v('cat') > v('penguin') && v('dragon') > v('fox'));
  const f = createFlight({ power: 5, rng: seeded(1) });
  assert.ok(f.vx > 0 && f.vy > 0 && Math.abs(Math.atan2(f.vy, f.vx) * 180 / Math.PI - LAUNCH_DEG) < 0.01);
});

test('flight: finite, deterministic, more power goes farther, zero power still flies', () => {
  const a = fly({ power: 5 }, 9), b = fly({ power: 5 }, 9);
  assert.ok(a.landed); assert.equal(a.distance, b.distance);
  const avg = (p) => { let t = 0; for (let s = 1; s <= 12; s++) t += fly({ power: p }, s).distance; return t / 12; };
  assert.ok(avg(2) < avg(5) && avg(5) < avg(10));
  const z = fly({ power: MIN_POWER }); assert.ok(z.landed && z.distance > 5);
  for (const p of [0, 0.5, 1, 50, 500]) assert.ok(fly({ power: p, mult: 3, animal: 'dragon', padLv: 10 }, 4).landed);
});

test('flight items work once; jump needs air', () => {
  const f = createFlight({ power: 6, rng: seeded(2) });
  assert.equal(f.useItem('jump'), false);
  for (let i = 0; i < 5; i++) f.update(0.1);
  const vy = f.vy;
  assert.equal(f.useItem('jump'), true); assert.ok(f.vy > vy);
  assert.equal(f.useItem('jump'), false);
  assert.equal(f.useItem('rocket'), true); assert.equal(f.useItem('rocket'), false);
  assert.equal(f.useItem('nonsense'), false);
  const base = fly({ power: 6 }, 2);
  const rk = createFlight({ power: 6, rng: seeded(2) });
  rk.update(0.3); rk.useItem('rocket');
  for (let i = 0; i < 20000 && !rk.landed; i++) rk.update(1 / 30);
  assert.ok(rk.distance > base.distance);
});

test('flight objects: ring speeds up, no hazards, box gives coins; events drain', () => {
  const f = createFlight({ power: 6, rng: seeded(5) });
  f.objects.length = 0;
  f.objects.push({ kind: 'ring', x: f.x + 1, y: f.y + 1, r: 3, used: false });
  const vx0 = f.vx; f.update(0.05);
  assert.ok(f.vx > vx0 * 1.1);
  assert.equal(f.drainEvents().some((e) => e.type === 'ring'), true);
  assert.deepEqual(f.drainEvents(), []);
  assert.equal(createFlight({ power: 6, rng: seeded(5) }).objects.some((o) => o.kind === 'hazard'), false);
  const b = createFlight({ power: 6, rng: seeded(5) }); b.objects.length = 0;
  b.objects.push({ kind: 'box', x: b.x + 1, y: b.y + 1, r: 3, used: false });
  b.update(0.05); assert.ok(b.bonusCoins >= 10);
});

test('coinsFor is at least 1 and grows with distance', () => {
  assert.equal(coinsFor(0, 'penguin'), 1);
  assert.ok(coinsFor(200, 'penguin') > coinsFor(50, 'penguin'));
  assert.ok(coinsFor(100, 'dragon') > coinsFor(100, 'penguin'));
  assert.equal(Object.keys(ITEMS).length, 6);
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
  assert.equal(f.drainEvents().filter((e) => e.type === 'bounce').length, 0);
});
