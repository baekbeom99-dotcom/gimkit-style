// Headless bot simulation for Titan Rush balance. Usage: node tests/titans-sim.mjs [runs]
//   answering bot: ~3 taps/s at the nearest enemy (8% wrong side), one question every ~5.5 s (80% accuracy,
//                  5 s answer time, wrong answers cost the 0.6 s panel lock), greedy upgrades
//   lazy bot:      same taps, NEVER answers
//   boss shield:   both bots notice each projectile after a reaction time of 0.35 s +/- 0.15, tap the side it flies from
//                  (8% wrong side), ignore 10% of them entirely (those hit the hero); they only tap the body in the damage window
import { createTitans, ENERGY_MAX, ENERGY_GAIN_MULT } from '../js/games/titans/logic.js';
import { createEnergy } from '../js/core/energy.js';
import { energyGain } from '../js/core/quiz-engine.js';

export function seeded(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buyGreedy(g) {
  for (let i = 0; i < 20; i++) {
    if (g.gold >= g.swordCost()) { g.buySword(); continue; }
    if (g.gold >= g.allyCost() && g.allyCost() < g.swordCost() * 0.6) { g.buyAlly(); continue; }
    break;
  }
}

// Returns { wall, time, swordLv, allyLv, over, stats }. wall = stage where the 3rd heart was lost.
export function simulate(botKind, seed, opts = {}) {
  const rng = seeded(seed);
  const botRng = seeded(seed * 7919 + 13);
  const energy = createEnergy(ENERGY_MAX);
  energy.add(energy.max);
  const g = createTitans({ rng, energy });
  const DT = 1 / 30;
  const maxTime = opts.maxTime || 3 * 3600;
  const tapRate = opts.tapRate || 3;
  const answerEvery = opts.answerEvery || 5.5;
  const answerSec = opts.answerSec || 5;
  const accuracy = opts.accuracy || 0.8;
  const tapErr = opts.tapErr ?? 0.08;
  const lockSec = 0.6;
  const lazy = botKind === 'lazy';
  let t = 0, nextTap = 0, nextAns = answerEvery, streak = 0;
  const st = { taps: 0, spent: 0, income: 0, rawIncome: 0, answers: 0, correct: 0, overdrives: 0, energyHits: 0, heartLosses: 0, weakTaps: 0, firstHeartStage: 0, firstHeartLostStage: 0, projHits: 0, hearts: { wave: 0, projectile: 0, boss: 0 }, bosses: 0, bossTimeouts: 0, fired: 0 };
  const known = new Map(); // projectile id -> { born, react, ignore }
  const reactBase = opts.react ?? 0.35, reactVar = opts.reactVar ?? 0.15, missRate = opts.projMiss ?? 0.10;
  while (!g.over && t < maxTime && g.stage < 200) {
    buyGreedy(g);
    for (const p of g.projectiles) {
      if (!known.has(p.id)) known.set(p.id, { born: t, react: reactBase + (botRng() * 2 - 1) * reactVar, ignore: botRng() < missRate });
    }
    if (t >= nextTap) {
      nextTap = t + 1 / tapRate;
      if (g.phase === 'boss') {
        let dir = 'any', go = true;
        if (g.boss.shielded) {
          go = false;
          let best = null;
          for (const p of g.projectiles) {
            const k = known.get(p.id);
            if (k && !k.ignore && t - k.born >= k.react && (!best || Math.abs(p.x - g.hero.x) < Math.abs(best.x - g.hero.x))) best = p;
          }
          if (best) {
            go = true; dir = best.side;
            if (botRng() < tapErr) dir = dir === 'left' ? 'right' : 'left';
          }
        }
        if (go) {
          const before = energy.value;
          const r = g.tap(dir);
          if (r.type !== 'ignored') { st.taps++; if (before >= 1) st.spent++; else st.weakTaps++; }
        }
      } else {
        let near = null;
        for (const e of g.enemies) if (!near || Math.abs(e.x - 0.5) < Math.abs(near.x - 0.5)) near = e;
        if (near) {
          let dir = near.side;
          if (botRng() < tapErr) dir = dir === 'left' ? 'right' : 'left';
          const before = energy.value;
          const r = g.tap(dir);
          if (r.type !== 'ignored') { st.taps++; if (before >= 1) st.spent++; else st.weakTaps++; }
        }
      }
    }
    if (!lazy && t >= nextAns) {
      const correct = botRng() < accuracy;
      streak = correct ? streak + 1 : 0;
      const gain = correct ? energyGain(streak) * ENERGY_GAIN_MULT : 0;
      const before = energy.value;
      g.answer({ correct, gain, streak, lockMs: correct ? 0 : 600 }, { ms: answerSec * 1000 });
      st.answers++; if (correct) st.correct++;
      st.rawIncome += gain; st.income += Math.max(0, energy.value - before);
      nextAns = t + answerEvery * (0.82 + botRng() * 0.36) + (correct ? 0 : lockSec);
    }
    g.update(DT);
    for (const e of g.drainEvents()) {
      if (e.type === 'overdrive') st.overdrives++;
      else if (e.type === 'projectileHit') st.projHits++;
      else if (e.type === 'projectileFire') st.fired++;
      else if (e.type === 'bossStart') st.bosses++;
      else if (e.type === 'bossTimeout') st.bossTimeouts++;
      else if (e.type === 'energyHit') st.energyHits++;
      else if (e.type === 'heroHit' && e.heart) { st.heartLosses++; st.hearts[e.reason] = (st.hearts[e.reason] || 0) + 1; if (!st.firstHeartLostStage) st.firstHeartLostStage = g.stage; }
    }
    t += DT;
  }
  return { wall: g.stage, time: Math.round(t), swordLv: g.swordLv, allyLv: g.allyLv, over: g.over, stats: { ...st, seconds: t } };
}

export function median(a) {
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

if (process.argv[1] && process.argv[1].endsWith('titans-sim.mjs')) {
  const runs = Number(process.argv[2]) || 31;
  for (const kind of ['answer', 'lazy']) {
    const r = [];
    for (let i = 1; i <= runs; i++) r.push(simulate(kind, i));
    const w = r.map((x) => x.wall);
    const sum = (f) => r.reduce((a, x) => a + f(x), 0);
    const secs = sum((x) => x.stats.seconds);
    console.log(kind, 'median wall', median(w), 'min', Math.min(...w), 'max', Math.max(...w), 'time(s) med', median(r.map((x) => x.time)),
      'sword', median(r.map((x) => x.swordLv)), 'ally', median(r.map((x) => x.allyLv)),
      'firstHeartStage med', median(r.map((x) => x.stats.firstHeartLostStage)));
    console.log('  per second: taps', (sum((x) => x.stats.taps) / secs).toFixed(2), 'cells spent', (sum((x) => x.stats.spent) / secs).toFixed(2),
      'raw income', (sum((x) => x.stats.rawIncome) / secs).toFixed(2), 'effective income', (sum((x) => x.stats.income) / secs).toFixed(2),
      '| overdrives/run', (sum((x) => x.stats.overdrives) / runs).toFixed(1), 'energyHits/run', (sum((x) => x.stats.energyHits) / runs).toFixed(1),
      'weak taps share', (sum((x) => x.stats.weakTaps) / Math.max(1, sum((x) => x.stats.taps))).toFixed(2));
    console.log('  boss: projectile hits per boss', (sum((x) => x.stats.projHits) / Math.max(1, sum((x) => x.stats.bosses))).toFixed(2),
      'shots/boss', (sum((x) => x.stats.fired) / Math.max(1, sum((x) => x.stats.bosses))).toFixed(1),
      'timeouts/boss', (sum((x) => x.stats.bossTimeouts) / Math.max(1, sum((x) => x.stats.bosses))).toFixed(2));
    console.log('  wall distribution', w.slice().sort((a, b) => a - b).join(','));
  }
}
