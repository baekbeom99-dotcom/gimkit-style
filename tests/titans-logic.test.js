import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/games/titans/logic.js';
import { createEnergy } from '../js/core/energy.js';
import { simulate, median, seeded } from './titans-sim.mjs';

const { createTitans } = T;
const rngFixed = (v = 0.99) => () => v; // 0.99 => never crits

function fullEnergy(n = T.ENERGY_MAX) {
  const e = createEnergy(T.ENERGY_MAX);
  e.add(n);
  return e;
}
function mk(extra = {}) {
  return createTitans({ rng: rngFixed(), energy: fullEnergy(), ...extra });
}
function enemy(g, side, d, hp = 12, id = 100 + g.enemies.length) {
  g.enemies.push({ id, side, x: side === 'left' ? 0.5 - d : 0.5 + d, hp, maxHp: hp, kind: 'mob' });
  g.wave.spawned += 1;
  return g.enemies[g.enemies.length - 1];
}
const types = (g) => g.drainEvents().map((e) => e.type);
function emptyWave(g, target = 1) {
  g.enemies.length = 0;
  g.wave.target = target; g.wave.spawned = target; g.wave.killed = 0;
}
// a boss whose shield is down (damage window open for a long time), for tests that only care about the body
function bossOpen(g, hp = 1000, maxHp = hp) {
  g.phase = 'boss';
  g.projectiles.length = 0;
  g.boss = { hp, maxHp, timeLeft: T.BOSS_TIME, x: 0.78, phaseIdx: T.phaseOfRatio(hp / maxHp), shielded: false,
    cycle: { state: 'window', t: 0, dur: 0, cursor: 0, queue: [], windowLeft: 99, windowTotal: 99, count: 0 } };
  return g.boss;
}
const ok = (streak = 1, gain = 6) => ({ correct: true, gain, streak, lockMs: 0 });
const bad = () => ({ correct: false, gain: 0, streak: 0, lockMs: 600 });

test('constants: 20 cells, gain multiplier 3, weak attack and energy-hit rules', () => {
  assert.equal(T.ENERGY_MAX, 20);
  assert.equal(T.ENERGY_GAIN_MULT, 3);
  assert.equal(T.HIT_ENERGY_COST, 4);
  assert.equal(T.WEAK_DMG_MULT, 0.25);
  const g = createTitans({ rng: rngFixed() }); // default internal energy starts full
  assert.equal(g.energyMax, 20);
  assert.equal(g.energyValue, 20);
  assert.equal(g.hearts, 3);
});

test('tap: every swing costs one cell (hit, miss and boss alike)', () => {
  const energy = fullEnergy();
  const g = mk({ energy });
  emptyWave(g, 3);
  const e = enemy(g, 'left', 0.3, 1000);
  assert.equal(g.tap('left').type, 'hit');
  assert.equal(energy.value, 19);
  assert.equal(e.hp, 1000 - T.tapDmgAt(1));
  assert.equal(g.tap('right').type, 'miss');       // nothing on the right: still costs a cell
  assert.equal(energy.value, 18);
  assert.equal(g.hero.hitCooldown, T.MISS_COOLDOWN);
  assert.equal(g.tap('left').type, 'ignored');     // miss cooldown: free and ignored
  assert.equal(energy.value, 18);
  g.update(0.2);
  bossOpen(g, 1000);
  g.tap('any');
  assert.equal(energy.value, 17);
  assert.equal(g.boss.hp, 1000 - T.tapDmgAt(1));
});

test('tap: right direction hits and knocks back; an enemy beyond reach is a miss', () => {
  const g = mk();
  emptyWave(g, 3);
  const e = enemy(g, 'left', 0.3);
  g.tap('left');
  assert.ok(Math.abs(e.x - 0.5) > 0.3);
  const f = enemy(g, 'right', 0.49);
  g.update(0.2);
  assert.equal(g.tap('right').type, 'miss');
  assert.ok(f.hp === 12);
});

test('weak attack at 0 energy: 25% damage (min 1), no crit, free, noEnergy event, miss cooldown still applies', () => {
  const energy = fullEnergy(0);
  const g = createTitans({ rng: () => 0, energy }); // rng 0 would crit every hit
  g.swordLv = 12;
  emptyWave(g, 3);
  const e = enemy(g, 'left', 0.3, 1000);
  g.drainEvents();
  const r = g.tap('left');
  assert.equal(r.type, 'hit');
  assert.equal(r.weak, true);
  assert.equal(r.crit, false);
  assert.equal(e.hp, 1000 - T.weakDmgAt(12));
  assert.equal(T.weakDmgAt(12), Math.round(T.tapDmgAt(12) * 0.25));
  assert.equal(energy.value, 0, 'no cost');
  const ev = g.drainEvents();
  assert.ok(ev.some((x) => x.type === 'noEnergy'));
  assert.ok(ev.find((x) => x.type === 'hit').weak);
  assert.equal(T.weakDmgAt(1), 1, 'min 1');
  assert.equal(g.tap('right').type, 'miss');       // empty side
  assert.equal(g.hero.hitCooldown, T.MISS_COOLDOWN);
  assert.equal(g.tap('left').type, 'ignored');
  assert.ok(types(g).includes('noEnergy'));
});

test('answer: correct adds the shell-computed gain (capped at 20), never attacks', () => {
  const energy = fullEnergy(5);
  const g = mk({ energy });
  emptyWave(g, 3);
  const e = enemy(g, 'left', 0.3, 50);
  const r = g.answer(ok(1, 6), { ms: 4000 });
  assert.equal(r.type, 'correct');
  assert.equal(energy.value, 11);
  assert.equal(e.hp, 50, 'answers do not attack');
  assert.deepEqual(g.drainEvents().filter((x) => x.type === 'energyGain').map((x) => [x.amount, x.value]), [[6, 11]]);
  g.answer(ok(3, 9));
  assert.equal(energy.value, 20);
  g.answer(ok(5, 12)); // overdrive streak not reached here, but the bar is full: capped
  assert.equal(energy.value, 20);
  const ev = g.drainEvents().filter((x) => x.type === 'energyGain');
  assert.equal(ev[ev.length - 1].amount, 0);
});

test('answer: wrong gives no energy, resets the combo, flags the lock', () => {
  const energy = fullEnergy(5);
  const g = mk({ energy });
  g.answer(ok()); g.answer(ok());
  assert.equal(g.combo, 2);
  const r = g.answer(bad());
  assert.equal(r.type, 'wrong');
  assert.equal(energy.value, 5 + 12);
  assert.equal(g.combo, 0);
  assert.equal(g.lockMs, 600);
  assert.ok(types(g).includes('wrong'));
});

test('overdrive: 5 correct in a row => lightning on every enemy for 2.5x tap damage + 5 s of 1.5x, counter resets', () => {
  const g = mk({ energy: fullEnergy(0) });
  emptyWave(g, 5);
  const a = enemy(g, 'left', 0.3, 5000);
  const b = enemy(g, 'right', 0.3, 5000);
  for (let i = 0; i < 4; i++) g.answer(ok(i + 1));
  assert.equal(g.combo, 4);
  assert.equal(g.buffs.overdrive, 0);
  g.drainEvents();
  g.answer(ok(5));
  const od = Math.round(T.tapDmgAt(1) * T.OVERDRIVE_DMG_MULT);
  assert.equal(od, 13);
  assert.equal(a.hp, 5000 - od);
  assert.equal(b.hp, 5000 - od);
  assert.equal(g.combo, 0, 'counter reset');
  assert.equal(g.buffs.overdrive, T.OVERDRIVE_BUFF_SECONDS);
  const ev = g.drainEvents();
  assert.ok(ev.some((x) => x.type === 'overdrive'));
  assert.equal(ev.filter((x) => x.type === 'hit' && x.source === 'overdrive').length, 2);
  // buff: the next tap does x1.5 (energy 25 => already topped to cells by the answers: enough to swing)
  const hp = a.hp;
  g.tap('left');
  assert.equal(hp - a.hp, Math.round(T.tapDmgAt(1) * T.OVERDRIVE_BUFF_MULT));
  g.update(T.OVERDRIVE_BUFF_SECONDS + 0.1);
  assert.equal(g.buffs.overdrive, 0);
});

test('overdrive: a wrong answer breaks the streak; the boss takes the lightning too and can die from it', () => {
  const g = mk();
  for (let i = 0; i < 4; i++) g.answer(ok());
  g.answer(bad());
  g.answer(ok());
  assert.equal(g.combo, 1);
  assert.equal(g.buffs.overdrive, 0);
  bossOpen(g, 10, 1000);
  for (let i = 0; i < 4; i++) g.answer(ok());
  assert.equal(g.stage, 2, 'lightning killed the boss');
  assert.ok(types(g).includes('stageClear'));
});

test('collision with energy: loses min(4, value) cells, NO heart, invincible, knockback', () => {
  const energy = fullEnergy(10);
  const hearts = { value: 3, lose() { this.value--; } };
  const g = mk({ energy, hearts });
  emptyWave(g, 3);
  enemy(g, 'left', 0.09);
  const e2 = enemy(g, 'right', 0.2);
  g.update(0.5);
  assert.equal(energy.value, 6);
  assert.equal(hearts.value, 3);
  assert.ok(g.hero.invincible > 0);
  assert.ok(Math.abs(e2.x - 0.5) > 0.2);
  const ev = g.drainEvents();
  assert.ok(ev.some((x) => x.type === 'energyHit' && x.cost === 4));
  assert.ok(ev.some((x) => x.type === 'heroHit' && x.heart === false));
  // fewer than 4 cells: only what is left, still no heart
  const e2n = fullEnergy(3);
  const h2 = { value: 3, lose() { this.value--; } };
  const g2 = mk({ energy: e2n, hearts: h2 });
  emptyWave(g2, 3);
  enemy(g2, 'left', 0.08);
  g2.update(0.1);
  assert.equal(e2n.value, 0);
  assert.equal(h2.value, 3);
});

test('collision at 0 energy: loses a heart; invincibility prevents a second hit; third heart is game over', () => {
  const energy = fullEnergy(0);
  const hearts = { value: 3, lose() { this.value--; } };
  const g = mk({ energy, hearts });
  emptyWave(g, 9);
  enemy(g, 'left', 0.09);
  g.update(0.2);
  assert.equal(hearts.value, 2);
  assert.ok(g.hero.invincible > 0);
  const e = enemy(g, 'right', 0.07);
  g.update(0.2); // still invincible
  assert.equal(hearts.value, 2);
  assert.ok(Math.abs(e.x - 0.5) >= 0.07 - 1e-9);
  hearts.value = 1;
  g.hero.invincible = 0;
  g.drainEvents();
  g.update(0.05);
  assert.equal(hearts.value, 0);
  assert.equal(g.over, true);
  const go = g.drainEvents().find((x) => x.type === 'gameOver');
  assert.equal(go.stage, 1);
  assert.equal(g.score, 1);
  assert.equal(g.tap('left').type, 'ignored');
  assert.equal(g.answer(ok()).type, 'ignored');
});

test('wave clear transitions to boss, boss clear to the next stage and biome (no energy ticket involved)', () => {
  const energy = fullEnergy();
  const g = mk({ energy });
  emptyWave(g, 1);
  enemy(g, 'left', 0.3, 1);
  g.tap('left');
  g.update(0.05);
  assert.equal(g.phase, 'boss');
  const ev = types(g);
  assert.ok(ev.includes('kill') && ev.includes('bossStart'));
  assert.equal(g.boss.maxHp, T.bossHpAt(1));
  assert.equal(g.boss.timeLeft, T.BOSS_TIME);
  const gold0 = g.gold;
  assert.equal(g.boss.shielded, true, 'the boss starts shielded');
  bossOpen(g, 1, T.bossHpAt(1));
  g.tap('left'); // any direction works vs the open boss
  assert.equal(g.stage, 2);
  assert.equal(g.biome, 1);
  assert.equal(g.phase, 'wave');
  assert.equal(g.gold - gold0, T.bossGoldAt(1));
  assert.ok(types(g).includes('stageClear'));
  assert.equal(T.biomeOf(3), 2);
  assert.equal(T.biomeOf(1 + T.BIOME_COUNT), 0);
});

test('wave spawns enemies from the edges and they approach', () => {
  const g = mk();
  g.update(1);
  assert.ok(g.enemies.length >= 1);
  const e = g.enemies[0];
  const d0 = Math.abs(e.x - 0.5);
  g.update(0.5);
  assert.ok(Math.abs(e.x - 0.5) < d0);
  assert.equal(g.wave.target, T.waveTargetAt(1));
});

test('boss timeout still costs a heart (HP kept, timer reset); third loss is game over', () => {
  const hearts = { value: 3, lose() { this.value--; } };
  const g = mk({ hearts });
  g.hero.invincible = 999; // shots wait at the edge: only the timeout may cost hearts here
  g.phase = 'boss';
  g.boss = { hp: 77, maxHp: 100, timeLeft: T.BOSS_TIME, x: 0.78 };
  g.update(T.BOSS_TIME + 0.1);
  assert.equal(hearts.value, 2);
  assert.equal(g.boss.hp, 77);
  assert.ok(g.boss.timeLeft > T.BOSS_TIME - 1);
  assert.ok(types(g).includes('bossTimeout'));
  g.update(T.BOSS_TIME + 0.1);
  g.update(T.BOSS_TIME + 0.1);
  assert.equal(hearts.value, 0);
  assert.equal(g.over, true);
});

test('formulas: costs, damage, crit, ally, hp', () => {
  assert.equal(T.tapDmgAt(1), 5);
  assert.equal(T.tapDmgAt(2), 6);
  assert.equal(T.swordCostAt(1), 10);
  assert.equal(T.swordCostAt(2), Math.round(10 * T.SWORD_COST_GROWTH));
  assert.equal(T.allyCostAt(0), 18);
  assert.equal(T.allyDpsAt(0), 0);
  assert.equal(T.allyDpsAt(1), 4);
  assert.equal(T.critChanceAt(2), 0);
  assert.equal(T.critChanceAt(3), 0.12);
  assert.equal(T.critChanceAt(99), 0.3);
  assert.equal(T.waveTargetAt(1), 4);
  assert.equal(T.waveTargetAt(100), 12);
  assert.equal(T.mobHpAt(1), 12);
  assert.equal(T.bossHpAt(1), 12 * T.BOSS_HP_MULT);
  const g = mk();
  g.gold = 9;
  assert.equal(g.buySword(), false);
  g.gold = 10;
  assert.equal(g.buySword(), true);
  assert.equal(g.swordLv, 2);
  assert.equal(g.tapDmg(), 6);
  g.gold = 18;
  assert.equal(g.buyAlly(), true);
  assert.equal(g.allyDps(), 4);
});

test('crit fires from sword Lv3 (full-power taps only); kills grant gold; ally supports', () => {
  const g = createTitans({ rng: () => 0, energy: fullEnergy() });
  g.swordLv = 3;
  emptyWave(g, 3);
  enemy(g, 'left', 0.3, 1000);
  g.tap('left');
  const ev = g.drainEvents();
  const hit = ev.find((e) => e.type === 'hit');
  assert.equal(hit.crit, true);
  assert.equal(hit.dmg, T.tapDmgAt(3) * 2);
  const h = mk();
  emptyWave(h, 3);
  enemy(h, 'left', 0.3, 1);
  h.tap('left');
  assert.equal(h.gold, T.mobGoldAt(1));
  const a = mk();
  a.allyLv = 1;
  emptyWave(a, 3);
  const e = enemy(a, 'left', 0.45, 100);
  a.update(T.ALLY_HIT_INTERVAL + 0.6);
  assert.ok(e.hp < 100);
  bossOpen(a, 1000);
  a.update(2);
  assert.ok(a.boss.hp < 1000 - 7);
  const sh = mk();
  sh.allyLv = 1;
  sh.phase = 'boss'; sh.boss = { hp: 1000, maxHp: 1000, timeLeft: 30, x: 0.78 }; // shielded by default
  sh.update(1);
  assert.equal(sh.boss.hp, 1000, 'allies cannot hurt the shielded boss');
});

test('adaptive approach speed follows ANSWER times: fast = 1x, slow / idle = down to 0.6x', () => {
  assert.equal(T.SPEED_MAX, 1);
  assert.equal(T.SPEED_MIN, 0.6);
  assert.equal(T.answerSpeedMult([], 0), 1);
  assert.equal(T.answerSpeedMult([1000, 2000], 0), 1);
  assert.equal(T.answerSpeedMult([60000], 0), T.SPEED_MIN);
  const mid = T.answerSpeedMult([5000], 0);
  assert.ok(mid < 1 && mid > T.SPEED_MIN);
  assert.ok(T.answerSpeedMult([8000], 0) < mid);
  assert.equal(T.answerSpeedMult([], 100), T.SPEED_MIN, 'no answers for a long time');
  assert.equal(T.answerSpeedMult([1000], 100), T.SPEED_MIN);
  assert.equal(T.answerSpeedMult([60000, 2000, 2000, 2000, 2000, 2000], 0), 1, 'only the last window counts');
  const g = mk();
  assert.equal(g.speedMult, 1);
  for (let i = 0; i < 5; i++) g.answer(bad(), { ms: 12000 });
  assert.equal(g.speedMult, T.SPEED_MIN);
  for (let i = 0; i < 5; i++) g.answer(ok(), { ms: 1500 });
  assert.equal(g.speedMult, 1);
  g.update(T.IDLE_SLOW_S + 1);
  assert.equal(g.speedMult, T.SPEED_MIN);
  // slower speed => slower approach
  const fast = mk(); const slow = mk();
  for (let i = 0; i < 5; i++) slow.answer(bad(), { ms: 12000 });
  fast.update(1); slow.update(1);
  assert.ok(Math.abs(slow.enemies[0].x - 0.5) > Math.abs(fast.enemies[0].x - 0.5));
});

test('balance sim: deterministic; answering bot median wall 6-14 with no early cliff; lazy bot median wall 2-5', () => {
  assert.deepEqual(simulate('answer', 4), simulate('answer', 4));
  assert.deepEqual(simulate('lazy', 4), simulate('lazy', 4));
  const walls = [];
  const sims = [];
  for (let s = 1; s <= 11; s++) { const r = simulate('answer', s); sims.push(r); walls.push(r.wall); }
  const m = median(walls);
  assert.ok(m >= 6 && m <= 14, `answering median wall ${m} (${walls.join(',')})`);
  assert.ok(Math.min(...walls) >= 4, `early cliff: ${walls.join(',')}`);
  const firstHearts = sims.map((r) => r.stats.firstHeartLostStage);
  assert.ok(median(firstHearts) >= 5 && Math.min(...firstHearts) >= 2, `hearts are lost late; early hits cost energy (${firstHearts.join(',')})`);
  const lazy = [];
  for (let s = 1; s <= 11; s++) lazy.push(simulate('lazy', s).wall);
  const lm = median(lazy);
  assert.ok(lm >= 2 && lm <= 5 && Math.max(...lazy) <= 8, `lazy wall ${lazy.join(',')}`);
  assert.ok(m - lm >= 3, 'answering must clearly beat not answering');
});

test('sustained tapping power: answering income covers ~40-60% of full-rate tapping (3 taps/s)', () => {
  let secs = 0, raw = 0;
  for (let s = 1; s <= 7; s++) { const r = simulate('answer', s); secs += r.stats.seconds; raw += r.stats.rawIncome; }
  const perSec = raw / secs;
  assert.ok(perSec / 3 >= 0.38 && perSec / 3 <= 0.62, `income ${perSec.toFixed(2)} cells/s = ${(perSec / 3 * 100).toFixed(0)}% of 3 taps/s`);
});

test('seeded rng helper is reproducible', () => {
  const a = seeded(1);
  const b = seeded(1);
  assert.equal(a(), b());
});

// ============================================================ boss fight v3: projectiles / shield / phases
function toBoss(g) {
  emptyWave(g, 1);
  g.wave.killed = 1;
  g.update(0.05);
  assert.equal(g.phase, 'boss');
  g.drainEvents();
  return g;
}
// advance until `n` projectiles are alive (or the time is up)
function untilShots(g, n = 1, maxSec = 20) {
  for (let t = 0; t < maxSec && g.projectiles.length < n; t += 0.05) g.update(0.05);
  return g.projectiles;
}
function atPhase(g, idx) { // put the real boss into phase idx (0..2) by HP and let the logic notice
  g.boss.hp = g.boss.maxHp * [1, 0.6, 0.3][idx];
  g.update(0.05);
  g.drainEvents();
}

test('boss fight: starts shielded in phase 1 with a telegraph, then fires a single projectile from the right', () => {
  const g = mk();
  emptyWave(g, 1); g.wave.killed = 1; g.update(0.05);
  const ev = types(g);
  assert.ok(ev.includes('bossStart') && ev.includes('bossTelegraph'));
  assert.equal(g.boss.phaseIdx, 0);
  assert.equal(g.boss.shielded, true);
  assert.equal(g.boss.cycle.state, 'telegraph');
  assert.deepEqual(g.projectiles, []);
  const shots = untilShots(g, 1);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].side, 'right');
  assert.equal(shots[0].hp, 1);
  assert.equal(shots[0].big, false);
  assert.ok(shots[0].x > 0.55 && shots[0].speed > 0);
  assert.ok(types(g).includes('projectileFire'));
  assert.equal(g.boss.cycle.state, 'volley');
});

test('boss fight: the shielded body takes NO damage from taps or allies; a tap with no shot on that side is a miss', () => {
  const energy = fullEnergy();
  const g = mk({ energy });
  g.allyLv = 3;
  toBoss(g);
  const hp0 = g.boss.hp;
  untilShots(g, 1);
  assert.equal(g.projectiles[0].side, 'right');
  g.drainEvents();
  const r = g.tap('left');                 // nothing on the left
  assert.equal(r.type, 'miss');
  assert.equal(energy.value, 19, 'a miss still costs a cell');
  assert.equal(g.boss.hp, hp0);
  assert.equal(g.projectiles.length, 1);
  g.update(0.2);
  assert.equal(g.boss.hp, hp0, 'allies do not hurt a shielded boss');
  assert.equal(g.tap('any').type, 'projectile');
  assert.equal(g.boss.hp, hp0);
  assert.equal(energy.value, 18);
});

test('boss fight: the damage window opens exactly when the LAST shot is removed (same call), not while shots are queued or alive', () => {
  const g = mk();
  toBoss(g); atPhase(g, 1);                       // phase 2: bursts
  g.boss.cycle.cursor = T.patternsAt(1, 1).findIndex((p) => p.shots.length === 2 && p.shots.every((s) => s.side === 'right'));
  let n = 0;
  while (g.boss.cycle.state !== 'volley' && n++ < 400) g.update(0.05);
  assert.equal(g.boss.cycle.state, 'volley');
  assert.equal(g.projectiles.length, 1, 'first shot of a 0.25 s burst');
  assert.equal(g.boss.cycle.queue.length, 1, 'the second is still queued');
  g.drainEvents();
  g.tap('right');                                 // removes the first shot, the second is not fired yet
  assert.equal(g.projectiles.length, 0);
  assert.equal(g.boss.shielded, true, 'still shielded: a shot is queued');
  assert.ok(!types(g).includes('shieldDown'));
  g.update(0.3);                                  // second shot fires
  assert.equal(g.projectiles.length, 1);
  g.update(0.2);
  g.tap('right');
  const ev = types(g);
  assert.ok(ev.indexOf('projectileRemoved') >= 0 && ev.indexOf('shieldDown') > ev.indexOf('projectileRemoved'));
  assert.equal(g.boss.shielded, false, 'window open in the same tap call');
  assert.equal(g.boss.cycle.state, 'window');
  assert.ok(Math.abs(g.boss.cycle.windowLeft - T.windowAt(1, 1)) < 1e-9);
});

test('boss fight: a body tap in the window hurts; the window closes (shieldUp) after its length, then a new telegraph', () => {
  const g = mk();
  toBoss(g);
  g.skipToWindow();
  assert.equal(g.boss.shielded, false);
  const hp0 = g.boss.hp;
  g.drainEvents();
  assert.equal(g.tap('left').type, 'hit', 'any direction hits the open boss');
  assert.equal(g.boss.hp, hp0 - T.tapDmgAt(1));
  g.update(T.windowAt(0, 1) + 0.1);
  const ev = types(g);
  assert.ok(ev.includes('shieldUp') && ev.includes('bossTelegraph'));
  assert.equal(g.boss.shielded, true);
  assert.equal(g.boss.cycle.state, 'telegraph');
  const hp1 = g.boss.hp;
  g.update(0.17);
  g.tap('any');
  assert.equal(g.boss.hp, hp1, 'closed again');
});

test('boss fight: phase thresholds (2/3, 1/3) fire once each; a big hit crossing both fires both, in order', () => {
  const g = mk();
  toBoss(g);
  g.skipToWindow();
  const max = g.boss.maxHp;
  g.boss.hp = max * 0.7; g.update(0.05);
  assert.equal(g.boss.phaseIdx, 0);
  g.boss.hp = max * 0.66; g.update(0.05);
  assert.equal(g.boss.phaseIdx, 1);
  assert.deepEqual(g.drainEvents().filter((e) => e.type === 'bossPhase').map((e) => e.n), [2]);
  g.boss.hp = max * 0.5; g.update(0.05); g.update(0.05);
  assert.deepEqual(g.drainEvents().filter((e) => e.type === 'bossPhase'), [], 'fires once');
  g.boss.hp = max * 0.32; g.update(0.05);
  assert.equal(g.boss.phaseIdx, 2);
  assert.deepEqual(g.drainEvents().filter((e) => e.type === 'bossPhase').map((e) => e.n), [3]);
  const h = mk();
  toBoss(h); h.skipToWindow();
  h.boss.hp = 1; h.update(0.05);
  assert.deepEqual(h.drainEvents().filter((e) => e.type === 'bossPhase').map((e) => e.n), [2, 3]);
  assert.equal(T.phaseOfRatio(2 / 3 + 0.001), 0);
  assert.equal(T.phaseOfRatio(2 / 3), 1);
  assert.equal(T.phaseOfRatio(1 / 3), 2);
});

test('boss fight: a projectile reaching the hero follows the enemy rule (energy first, heart at 0), 0.8 s invincibility', () => {
  const energy = fullEnergy(10);
  const hearts = { value: 3, lose() { this.value--; } };
  const g = mk({ energy, hearts });
  toBoss(g);
  untilShots(g, 1);
  g.drainEvents();
  const p = g.projectiles[0];
  g.update(T.projTravelAt(0, 1) + 0.2);
  const ev = g.drainEvents();
  assert.ok(ev.some((e) => e.type === 'projectileHit' && e.heart === false));
  assert.ok(ev.some((e) => e.type === 'energyHit' && e.cost === 4));
  assert.equal(energy.value, 6);
  assert.equal(hearts.value, 3);
  assert.equal(g.projectiles.includes(p), false);
  assert.ok(g.hero.invincible > 0 && g.hero.invincible <= T.HERO_HIT_INVINCIBLE);
  assert.ok(ev.some((e) => e.type === 'shieldDown'), 'the hit removed the last shot: window opens');
  // energy 0: a heart
  const e0 = fullEnergy(0), h0 = { value: 3, lose() { this.value--; } };
  const g2 = mk({ energy: e0, hearts: h0 });
  toBoss(g2); untilShots(g2, 1); g2.update(T.projTravelAt(0, 1) + 0.2);
  assert.equal(h0.value, 2);
  assert.ok(types(g2).includes('projectileHit'));
  // energy 2: costs min(4, 2), no heart
  const e2 = fullEnergy(2);
  const g3 = mk({ energy: e2 });
  toBoss(g3); untilShots(g3, 1); g3.update(T.projTravelAt(0, 1) + 0.2);
  assert.equal(e2.value, 0);
  assert.equal(g3.hearts, 3);
});

test('boss fight: while the hero is invincible a shot waits at the edge of the hit zone and can still be tapped', () => {
  const energy = fullEnergy(20);
  const g = mk({ energy });
  toBoss(g);
  untilShots(g, 1);
  g.hero.invincible = 5;
  g.update(T.projTravelAt(0, 1) + 0.1);
  assert.equal(g.projectiles.length, 1, 'held, not lost');
  assert.ok(Math.abs(Math.abs(g.projectiles[0].x - g.hero.x) - T.PROJ_HIT_DIST) < 1e-9);
  assert.equal(energy.value, 20);
  assert.equal(g.tap('right').type, 'projectile');
});

test('boss fight: a big projectile has 2 HP and needs two taps (phase 3)', () => {
  const g = mk();
  toBoss(g); atPhase(g, 2);
  g.boss.cycle.cursor = T.patternsAt(2, 1).findIndex((p) => p.shots.some((s) => s.big));
  for (let i = 0; i < 400 && !g.projectiles.some((p) => p.big); i++) g.update(0.05);
  const big = g.projectiles.find((p) => p.big);
  assert.ok(big);
  assert.equal(big.hp, 2);
  assert.equal(big.maxHp, 2);
  g.drainEvents();
  const r1 = g.tap(big.side);
  assert.equal(r1.type, 'projectile');
  assert.equal(r1.removed, false);
  assert.equal(big.hp, 1);
  assert.ok(g.projectiles.includes(big));
  g.update(0.01);
  const r2 = g.tap(big.side);
  assert.equal(r2.removed, true);
  assert.equal(g.projectiles.includes(big), false);
  const ev = g.drainEvents();
  assert.equal(ev.filter((e) => e.type === 'projectileTap').length, 2);
  assert.equal(ev.filter((e) => e.type === 'projectileRemoved').length, 1);
});

test('boss fight: at 0 energy a weak tap STILL removes a 1-HP projectile (no deadlock)', () => {
  const energy = fullEnergy(0);
  const g = mk({ energy });
  toBoss(g);
  untilShots(g, 1);
  g.drainEvents();
  const r = g.tap('right');
  assert.equal(r.type, 'projectile');
  assert.equal(r.removed, true);
  assert.equal(r.weak, true);
  const ev = types(g);
  assert.ok(ev.includes('noEnergy') && ev.includes('projectileRemoved') && ev.includes('shieldDown'));
  assert.equal(energy.value, 0);
});

test('boss fight: taps pick the nearest shot on the tapped side (left tap -> left, right tap -> right)', () => {
  const g = mk();
  toBoss(g); atPhase(g, 2);
  g.boss.cycle.cursor = T.patternsAt(2, 1).findIndex((p) => p.shots.some((s) => s.side === 'left') && p.shots.some((s) => s.side === 'right'));
  for (let i = 0; i < 80 && !(g.projectiles.some((p) => p.side === 'left') && g.projectiles.some((p) => p.side === 'right')); i++) g.update(0.05);
  const Ls = g.projectiles.filter((p) => p.side === 'left'), Rs = g.projectiles.filter((p) => p.side === 'right');
  assert.ok(Ls.length && Rs.length, 'phase 3 fires from both sides');
  const nearestL = Ls.reduce((a, b) => (Math.abs(b.x - g.hero.x) < Math.abs(a.x - g.hero.x) ? b : a));
  const r = g.tap('left');
  assert.equal(r.side, 'left');
  assert.equal(r.id, nearestL.id);
  assert.equal(g.hero.facing, 'left');
  g.update(0.01);
  assert.equal(g.tap('right').side, 'right');
  assert.equal(g.hero.facing, 'right');
});

test('boss fight: overdrive lightning wipes projectiles while shielded and hurts the body when the shield is down', () => {
  const g = mk();
  toBoss(g);
  untilShots(g, 1);
  const hp0 = g.boss.hp;
  for (let i = 0; i < 5; i++) g.answer(ok());
  assert.equal(g.projectiles.length, 0);
  assert.equal(g.boss.hp, hp0, 'shield blocks the lightning');
  assert.equal(g.boss.shielded, false, 'all shots gone: window opens');
  const h = mk();
  toBoss(h); h.skipToWindow();
  const hp1 = h.boss.hp;
  for (let i = 0; i < 5; i++) h.answer(ok());
  assert.ok(h.boss.hp < hp1);
});

test('boss fight: patterns are fair - travel never below ~1.1 s, windows shrink per phase, same-side shots are spaced', () => {
  for (let ph = 0; ph < 3; ph++) {
    for (let stage = 1; stage <= 80; stage++) {
      const tr = T.projTravelAt(ph, stage), trBig = T.projTravelAt(ph, stage, true);
      assert.ok(tr >= 1.15 - 1e-9 && trBig >= tr, `travel ${ph}/${stage}`);
      assert.ok(T.windowAt(ph, stage) >= T.WINDOW_MIN[ph] - 1e-9);
      assert.ok(T.patternsAt(ph, stage).length >= 1, `a pattern exists at ${ph}/${stage}`);
    }
    assert.ok(T.TELEGRAPH[ph] >= 0.35);
  }
  assert.equal(T.TELEGRAPH[2], 0.35);
  assert.ok(T.windowAt(0, 1) > T.windowAt(1, 1) && T.windowAt(1, 1) > T.windowAt(2, 1), 'windows shrink per phase');
  assert.ok(T.projTravelAt(0, 1) > T.projTravelAt(1, 1) && T.projTravelAt(1, 1) > T.projTravelAt(2, 1), 'shots speed up per phase');
  assert.ok(T.projTravelAt(0, 9) < T.projTravelAt(0, 1), 'stage N is harder');
  for (const phase of T.BOSS_PATTERNS) {
    for (const pat of phase) {
      for (const side of ['left', 'right']) {
        const ts = pat.shots.filter((x) => x.side === side).map((x) => x.t).sort((a, b) => a - b);
        for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= 0.25 - 1e-9, 'same-side spacing >= 0.25 s');
      }
      assert.ok(pat.shots.length <= 5);
    }
  }
  assert.ok(T.BOSS_PATTERNS[0].every((p) => p.shots.every((s) => s.side === 'right' && !s.big)), 'phase 1: single shots from the right');
  assert.ok(T.patternsAt(1, 3).some((p) => p.shots.filter((s) => s.side === 'right').length === 3 && p.shots.some((s) => s.side === 'left')), 'phase 2: burst of 3 + echo');
  assert.ok(T.patternsAt(2, 3).some((p) => p.shots.some((s) => s.big)) && T.patternsAt(2, 3).some((p) => p.shots.some((s) => s.side === 'left')), 'phase 3: big + both sides');
});

test('boss fight: fire-to-hero time matches the pattern travel time on both sides (a human can react)', () => {
  const g = mk({ energy: fullEnergy(20) });
  toBoss(g); atPhase(g, 2);
  g.boss.cycle.cursor = T.patternsAt(2, 1).findIndex((p) => p.shots.some((s) => s.side === 'left'));
  const born = new Map();
  const seen = new Set();
  let t = 0;
  while (seen.size < 2 && t < 30) {
    g.hero.invincible = 0; // measure the flight itself (a shot arriving during invincibility would wait)
    g.update(0.05); t += 0.05;
    for (const e of g.drainEvents()) {
      if (e.type === 'projectileFire') born.set(e.id, { t, side: e.side });
      if (e.type === 'projectileHit') {
        const b = born.get(e.id);
        seen.add(b.side);
        assert.ok(Math.abs((t - b.t) - T.projTravelAt(2, 1, e.big)) < 0.12, `shot ${e.id} (${b.side}) took ${(t - b.t).toFixed(2)} s`);
      }
    }
  }
  assert.equal(seen.size, 2, 'both sides measured');
});

test('boss fight: deterministic - the same seed gives the same volleys and events', () => {
  const run = (seed) => {
    const g = createTitans({ rng: seeded(seed), energy: fullEnergy() });
    toBoss(g);
    const log = [];
    for (let i = 0; i < 1200; i++) {
      g.update(0.05);
      if (i % 7 === 0 && g.projectiles.length) g.tap(g.projectiles[0].side);
      else if (i % 3 === 0 && !g.boss.shielded) g.tap('any');
      for (const e of g.drainEvents()) log.push(e.type + (e.id ?? '') + (e.n ?? ''));
      if (g.phase !== 'boss') break;
    }
    return log.join(',');
  };
  assert.equal(run(11), run(11));
  assert.ok(run(11).includes('projectileFire'));
});

test('boss fight: timeout clears the shots, keeps HP, restarts from a telegraph and costs a heart', () => {
  const hearts = { value: 3, lose() { this.value--; } };
  const g = mk({ hearts });
  toBoss(g);
  untilShots(g, 1);
  g.boss.timeLeft = 0.04;
  const hp0 = g.boss.hp;
  g.update(0.1);
  assert.equal(hearts.value, 2);
  assert.equal(g.projectiles.length, 0);
  assert.equal(g.boss.hp, hp0);
  assert.equal(g.boss.cycle.state, 'telegraph');
  assert.equal(g.boss.shielded, true);
});

test('boss fight: killing the boss clears the shots and moves to the next stage', () => {
  const g = mk();
  toBoss(g); g.skipToWindow();
  g.boss.hp = 1;
  g.tap('any');
  assert.equal(g.phase, 'wave');
  assert.equal(g.projectiles.length, 0);
  assert.equal(g.stage, 2);
});

test('stage scaling: more shots per volley and tougher bosses as stages climb', () => {
  assert.equal(T.extraShotsAt(0, 1), 0);
  assert.ok(T.extraShotsAt(1, 5) > T.extraShotsAt(1, 3) && T.extraShotsAt(1, 3) >= 1);
  assert.equal(T.extraShotsAt(0, 99), T.EXTRA_SHOT_CAP[0], 'capped per phase');
  for (let ph = 0; ph < 3; ph++) {
    for (const stage of [1, 3, 7, 20]) {
      for (const pat of T.patternsAt(ph, stage)) {
        const shots = T.volleyShots(pat, ph, stage);
        assert.equal(shots.length, pat.shots.length + T.extraShotsAt(ph, stage));
        for (const side of ['left', 'right']) {
          const ts = shots.filter((x) => x.side === side).map((x) => x.t).sort((a, b) => a - b);
          for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= 0.25 - 1e-9, 'same-side spacing kept');
        }
      }
    }
  }
  for (let st = 2; st <= 12; st++) assert.ok(T.bossHpAt(st) > T.bossHpAt(st - 1) * 1.4 - 1, 'boss HP keeps growing');
  assert.ok(T.bossHpAt(6) > T.mobHpAt(6) * T.BOSS_HP_MULT, 'boss gets a per-stage bonus on top of the mob growth');
});
