// 동물 발사 순수 로직: 데이터 / 경제 / 충전 / 망토 글라이딩 / 비행 물리. DOM·캔버스 없음(테스트 가능).
import { ANIMAL_IDS, CAPE_IDS, UPGRADE_MAX, CAPE_OFFSET_LIMIT, maxPowerLevel } from './save.js';

// ---- 데이터 ----
// power: 발사 속도 배율, bounce: 바운스 반발, drag: 공기저항 배율(작을수록 멀리), lift: 고유 양력, scale: 덩치 배율
export const ANIMALS = {
  penguin:  { id: 'penguin',  name: '펭귄',   emoji: '🐧', cost: 0,      power: 1.0,  bounce: 0.45, drag: 1.00, lift: 0.00, scale: 1.00, fx: null },
  cat:      { id: 'cat',      name: '고양이', emoji: '🐱', cost: 250,    power: 1.25, bounce: 0.50, drag: 0.90, lift: 0.05, scale: 1.06, fx: null },
  bunny:    { id: 'bunny',    name: '토끼',   emoji: '🐰', cost: 750,    power: 1.50, bounce: 0.70, drag: 0.82, lift: 0.10, scale: 1.12, fx: null },
  fox:      { id: 'fox',      name: '여우',   emoji: '🦊', cost: 2000,   power: 1.85, bounce: 0.55, drag: 0.72, lift: 0.16, scale: 1.20, fx: null },
  bear:     { id: 'bear',     name: '곰',     emoji: '🐻', cost: 5000,   power: 2.25, bounce: 0.35, drag: 0.64, lift: 0.22, scale: 1.32, fx: null },
  dragon:   { id: 'dragon',   name: '용',     emoji: '🐲', cost: 12000,  power: 2.80, bounce: 0.50, drag: 0.50, lift: 0.30, scale: 1.50, fx: 'emerald' },
  unicorn:  { id: 'unicorn',  name: '유니콘', emoji: '🦄', cost: 30000,  power: 3.60, bounce: 0.55, drag: 0.42, lift: 0.36, scale: 1.62, fx: 'rainbow' },
  griffin:  { id: 'griffin',  name: '그리핀', emoji: '🦅', cost: 75000,  power: 4.60, bounce: 0.50, drag: 0.35, lift: 0.42, scale: 1.74, fx: 'feather' },
  phoenix:  { id: 'phoenix',  name: '피닉스', emoji: '🔥', cost: 180000, power: 6.00, bounce: 0.55, drag: 0.28, lift: 0.48, scale: 1.88, fx: 'flame' },
  starlord: { id: 'starlord', name: '우주룡', emoji: '🌌', cost: 450000, power: 8.00, bounce: 0.60, drag: 0.22, lift: 0.54, scale: 2.05, fx: 'galaxy' },
};

// 비행 장비(망토 5종 -> 로켓 5종 -> 차원 워프 엔진 4종): 비쌀수록 활공·추진·특수능력이 강력해진다.
export const CAPES = {
  cloth:     { id: 'cloth',     kind: 'cape',   name: '무명 망토',     emoji: '🧣', cost: 150,      lift: 0.14, drag: 0.92, color: '#e22634', trim: '#ffd640', desc: '하강 -14% · 저항 -8%' },
  silk:      { id: 'silk',      kind: 'cape',   name: '비단 망토',     emoji: '🪁', cost: 500,      lift: 0.25, drag: 0.84, color: '#2b7fff', trim: '#fff1a8', desc: '하강 -25% · 저항 -16%' },
  wind:      { id: 'wind',      kind: 'cape',   name: '바람 망토',     emoji: '🕊', cost: 1400,     lift: 0.36, drag: 0.75, color: '#27c27c', trim: '#e0fff2', desc: '하강 -36% · 저항 -25%' },
  phoenix:   { id: 'phoenix',   kind: 'cape',   name: '불꽃 망토',     emoji: '🔥', cost: 3500,     lift: 0.46, drag: 0.66, color: '#ff6a1a', trim: '#ffe259', desc: '하강 -46% · 저항 -34%' },
  cosmic:    { id: 'cosmic',    kind: 'cape',   name: '전설 망토',     emoji: '🌌', cost: 8500,     lift: 0.56, drag: 0.56, color: '#8a3ffc', trim: '#7cf0ff', desc: '하강 -56% · 저항 -44%' },
  firework:  { id: 'firework',  kind: 'rocket', name: '폭죽 로켓',     emoji: '🧨', cost: 20000,    lift: 0.60, drag: 0.52, extraThrusts: 1, vxBonus: 0.08, color: '#e01e37', trim: '#ffe76b', desc: '🚀 재추진+1 · 활공 60%' },
  steam:     { id: 'steam',     kind: 'rocket', name: '스팀 제트팩',   emoji: '⚙',  cost: 48000,    lift: 0.64, drag: 0.47, extraThrusts: 1, vxBonus: 0.16, color: '#d49338', trim: '#fff4c2', desc: '🚀 재추진+1 · 속도+16%' },
  turbo:     { id: 'turbo',     kind: 'rocket', name: '터보 로켓',     emoji: '🚀', cost: 110000,   lift: 0.68, drag: 0.42, extraThrusts: 2, vxBonus: 0.25, color: '#2276e8', trim: '#5ee7ff', desc: '🚀 재추진+2 · 속도+25%' },
  plasma:    { id: 'plasma',    kind: 'rocket', name: '플라즈마 팩',   emoji: '⚡', cost: 260000,   lift: 0.72, drag: 0.37, extraThrusts: 2, vxBonus: 0.35, color: '#1cd4ff', trim: '#c58bff', desc: '⚡ 재추진+2 · 속도+35%' },
  starship:  { id: 'starship',  kind: 'rocket', name: '스타쉽 엔진',   emoji: '🛸', cost: 600000,   lift: 0.76, drag: 0.32, extraThrusts: 3, vxBonus: 0.48, color: '#8a3ffc', trim: '#ffd23f', desc: '🛸 재추진+3 · 속도+48%' },
  portal:    { id: 'portal',    kind: 'warp',   name: '포털 링',       emoji: '🌀', cost: 1300000,  lift: 0.79, drag: 0.28, extraThrusts: 3, vxBonus: 0.60, warps: 1, color: '#22c8ff', trim: '#ffe259', desc: '🌀 워프+1 · 재추진+3' },
  comet:     { id: 'comet',     kind: 'warp',   name: '혜성 코어',     emoji: '🌠', cost: 2800000,  lift: 0.82, drag: 0.24, extraThrusts: 4, vxBonus: 0.74, warps: 1, magnet: 8, color: '#ffe054', trim: '#4ce8ff', desc: '🌠 자석 · 워프+1 · 추진+4' },
  blackhole: { id: 'blackhole', kind: 'warp',   name: '블랙홀 코어',   emoji: '🕳', cost: 6000000,  lift: 0.85, drag: 0.20, extraThrusts: 5, vxBonus: 0.90, warps: 2, magnet: 11, color: '#8a3ffc', trim: '#ff6ad5', desc: '🕳 워프+2 · 자석 · 추진+5' },
  galaxy:    { id: 'galaxy',    kind: 'warp',   name: '은하수 아크',   emoji: '👑', cost: 12000000, lift: 0.88, drag: 0.16, extraThrusts: 6, vxBonus: 1.10, warps: 3, magnet: 15, coinMult: 1.5, color: '#7cf0ff', trim: '#fff5a8', desc: '👑 워프+3 · 자석 · 코인×1.5' },
};
export const ITEMS = CAPES;

export const CHARGE_BASE_SEC = 15;
export const CHARGE_TIME_STEP = 1;     // 시간 업그레이드 1단계당 +1초
export const POWER_PER_LEVEL = 0.10;   // 발사대 초기 발사강도 1단계당 +10%
export const BASE_POINT = 1;           // 정답 1개 = 1파워
export const COMBO_STEP = 3;           // 3연속부터 콤보 보너스
export const COMBO_BONUS = 0.5;
export const WRONG_PENALTY = 0.5;
export const MIN_POWER = 0.5;          // 정답 0개여도 최소 파워

export const upgradeCost = (kind, lv) => Math.round((kind === 'time' ? 60 : 40) * Math.pow(1.7, lv));
export const animalCost = (id) => (ANIMALS[id] ? ANIMALS[id].cost : Infinity);
export const capeCost = (id) => (CAPES[id] ? CAPES[id].cost : Infinity);
export const capeStats = (id) => {
  const c = CAPES[id];
  return c ? {
    id: c.id, kind: c.kind || 'cape', lift: c.lift, drag: c.drag,
    extraThrusts: c.extraThrusts || 0, vxBonus: c.vxBonus || 0,
    warps: c.warps || 0, magnet: c.magnet || 0, coinMult: c.coinMult || 1, cape: c,
  } : { id: null, kind: null, lift: 0, drag: 1, extraThrusts: 0, vxBonus: 0, warps: 0, magnet: 0, coinMult: 1, cape: null };
};
export const chargeSeconds = (save) => CHARGE_BASE_SEC + CHARGE_TIME_STEP * save.pad.time;

function spend(save, cost) {
  if (!(save.coins >= cost)) return false;
  save.coins -= cost;
  return true;
}
export function buyAnimal(save, id) {
  const a = ANIMALS[id];
  if (!a || save.animals.owned.includes(id) || !spend(save, a.cost)) return false;
  save.animals.owned.push(id);
  save.animals.selected = id;
  return true;
}
export function selectAnimal(save, id) {
  if (!save.animals.owned.includes(id)) return false;
  save.animals.selected = id;
  return true;
}
export function buyCape(save, id) {
  const c = CAPES[id];
  if (!c || !save.capes || save.capes.owned.includes(id) || !spend(save, c.cost)) return false;
  save.capes.owned.push(id);
  save.capes.selected = id;
  return true;
}
export function selectCape(save, id) {
  if (!save.capes) return false;
  if (id === null) { save.capes.selected = null; return true; }
  if (!CAPE_IDS.includes(id) || !save.capes.owned.includes(id)) return false;
  save.capes.selected = save.capes.selected === id ? null : id;
  return true;
}
export function getCapeOffset(save, animalId) {
  const o = save && save.capeOffset && save.capeOffset[animalId];
  return {
    dx: o && Number.isFinite(o.dx) ? o.dx : 0,
    dy: o && Number.isFinite(o.dy) ? o.dy : 0,
  };
}
export function nudgeCapeOffset(save, animalId, ddx, ddy) {
  if (!save || !ANIMAL_IDS.includes(animalId)) return { dx: 0, dy: 0 };
  if (!save.capeOffset || typeof save.capeOffset !== 'object') save.capeOffset = {};
  const cur = getCapeOffset(save, animalId);
  const clamp = (v) => Math.round(Math.max(-CAPE_OFFSET_LIMIT, Math.min(CAPE_OFFSET_LIMIT, v)) * 1000) / 1000;
  const dx = clamp(cur.dx + (Number(ddx) || 0));
  const dy = clamp(cur.dy + (Number(ddy) || 0));
  if (dx === 0 && dy === 0) delete save.capeOffset[animalId];
  else save.capeOffset[animalId] = { dx, dy };
  return { dx, dy };
}
export function resetCapeOffset(save, animalId) {
  if (save && save.capeOffset && animalId in save.capeOffset) delete save.capeOffset[animalId];
  return { dx: 0, dy: 0 };
}
export function buyUpgrade(save, kind) {
  if (kind !== 'power' && kind !== 'time') return false;
  const lv = save.pad[kind];
  const max = kind === 'power' ? maxPowerLevel(save) : UPGRADE_MAX[kind];
  if (lv >= max || !spend(save, upgradeCost(kind, lv))) return false;
  save.pad[kind] = lv + 1;
  return true;
}
export const coinsFor = (distance, animalId) => Math.max(1, Math.round(Math.max(0, distance) * 0.5 * (1 + 0.05 * ANIMAL_IDS.indexOf(animalId))));

// ---- 연타(충전 뒤 3초 예고 카운트다운 후 화면 연타 보너스) ----
export const MASH_PREP_SEC = 3, MASH_SEC = 3, MASH_CAP = 40, MASH_MAX_BONUS = 0.25;
export const mashMult = (taps) => 1 + MASH_MAX_BONUS * Math.min(1, Math.max(0, Number(taps) || 0) / MASH_CAP);

// ---- 추진력: 정답 THRUST_STEP개마다 공중 재추진 1회 ----
export const THRUST_STEP = 2;
export const thrustCount = (correct) => Math.floor(Math.max(0, Number(correct) || 0) / THRUST_STEP);
export const LAUNCH_DEG = 12;          // 슈퍼맨처럼 낮고 앞으로 뻗는 고정 발사 벡터
export const VX_MAX = 85;              // 재추진·링·강력한 동물 가속 최대 속도 상한
export const VY_MAX = 4.2;             // 아무리 세게 쏴도 너무 높게 솟지 않고 앞으로 뻗음
export const ROLL_SEC = 0.4;           // 착지 직전 회전 시간
export const FLY_GRAVITY = 4.5;        // 기본 비행 중력 (저레벨 비거리 과다 방지)
export const THRUST_FIRST = 0.35, THRUST_GAP = 0.28, THRUST_DUR = 0.42, THRUST_ACC = 11.5, THRUST_KICK = 3.2, THRUST_LIFT = 0.38;

// ---- 충전 ----
export function createCharge(opts = {}) {
  const total = opts && opts.save ? chargeSeconds(opts.save) : CHARGE_BASE_SEC;
  const c = {
    total, timeLeft: total, points: 0, combo: 0, correct: 0, wrong: 0, done: false,
    update(dt) { if (c.done) return; c.timeLeft = Math.max(0, c.timeLeft - dt); if (c.timeLeft <= 0) c.done = true; },
    answer(correct) {
      if (c.done) return 0;
      if (correct) {
        c.combo += 1; c.correct += 1;
        const gain = BASE_POINT + (c.combo >= COMBO_STEP ? COMBO_BONUS : 0);
        c.points += gain;
        return gain;
      }
      c.wrong += 1;
      c.combo = 0;
      const before = c.points;
      c.points = Math.max(0, c.points - WRONG_PENALTY);
      return c.points - before;
    },
    get power() { return Math.max(MIN_POWER, c.points); },
  };
  return c;
}

// ---- 비행 ----
export const GRAVITY = 9.8;
export const V_BASE = 7.6, V_PER_POWER = 2.0;
export const STOP_SPEED = 2.2, MAX_BOUNCES = 6, MAX_TIME = 90;
export const launchSpeed = ({ power, mult, animal, padLv }) =>
  (V_BASE + V_PER_POWER * power) * mult * (ANIMALS[animal] ? ANIMALS[animal].power : 1) * (1 + POWER_PER_LEVEL * padLv);

// 비행 중 개체: ring(통과하면 가속, 낮은 빈도) / box(작은 수집 코인).
export const RING_RATE = 0.22, COIN_RADIUS = 1.05;
function spawnObjects(rng, fromX, toX, out) {
  let x = fromX;
  while (x < toX) {
    x += 22 + rng() * 28;
    const r = rng();
    const kind = r < RING_RATE ? 'ring' : 'box';
    out.push({ kind, x, y: 1.4 + rng() * 5.5, r: kind === 'box' ? COIN_RADIUS : 2.4, used: false });
  }
  return x;
}

export function createFlight({ power, mult = 1, angle = LAUNCH_DEG, thrusts = 0, animal = 'penguin', padLv = 0, cape = null, rng = Math.random }) {
  const rad = (Math.max(5, Math.min(85, Number.isFinite(angle) ? angle : LAUNCH_DEG)) * Math.PI) / 180;
  const a = ANIMALS[animal] || ANIMALS.penguin;
  const cp = capeStats(cape);
  const v0 = launchSpeed({ power, mult, animal, padLv });
  const events = [];
  const land = () => { f.y = 0; f.roll = 1; f.spin = 0; f.vx = f.vy = 0; f.landed = true; f.distance = Math.max(0, Math.floor(f.x)); events.push({ type: 'land', distance: f.distance }); };
  const vyCap = VY_MAX * (1 + Math.max(0, a.power - 1) * 0.22);
  const totalLift = Math.min(0.90, cp.lift + (a.lift || 0) * (1 - cp.lift * 0.5));
  const vxMax = VX_MAX * (1 + cp.vxBonus);
  const f = {
    x: 0, y: 0.01, vx: v0 * Math.cos(rad), vy: Math.min(vyCap, v0 * Math.sin(rad)), v0, t: 0, bounces: 0, maxY: 0, roll: 0, spin: 0,
    wind: (rng() * 2 - 1) * 2.2, objects: [], landed: false, distance: 0, bonusCoins: 0, cape: cp.id, coinMult: cp.coinMult,
    thrustsLeft: Math.max(0, Math.floor(Number(thrusts) || 0)) + cp.extraThrusts, thrustsUsed: 0, burn: 0, burnWait: THRUST_FIRST,
    warpsLeft: cp.warps, warpWait: 1.4, warpFlash: 0,
    _gen: 0,
    drainEvents() { const e = events.slice(); events.length = 0; return e; },
    step(dt) {
      if (f.landed) return;
      f.t += dt;
      if (f.warpFlash > 0) f.warpFlash = Math.max(0, f.warpFlash - dt);
      if (f._gen < f.x + 120) f._gen = spawnObjects(rng, Math.max(f._gen, 40), f.x + 220, f.objects);
      const baseG = f.burn > 0 ? FLY_GRAVITY * (1 - THRUST_LIFT) : FLY_GRAVITY;
      const g = baseG * (1 - totalLift);
      // 워프 엔진 특수 능력: 비행 중 순간 +90m 차원 점프!
      if (f.warpsLeft > 0 && f.y > 0.4) {
        f.warpWait -= dt;
        if (f.warpWait <= 0) {
          f.warpsLeft -= 1;
          f.warpWait = 1.9;
          f.warpFlash = 0.55;
          f.x += 90;
          f.vx = Math.min(vxMax, f.vx + 8);
          f.vy = Math.max(f.vy, 1.3);
          events.push({ type: 'warp', x: f.x, y: f.y, jump: 90 });
        }
      }
      // 공중 재추진: 전방 속도 킥 + 빠른 360도 배럴롤 회전
      if (f.burn <= 0 && f.thrustsLeft > 0 && f.y > 0.3) {
        f.burnWait -= dt;
        if (f.burnWait <= 0) {
          f.burn = THRUST_DUR;
          f.spin = 0;
          f.thrustsLeft -= 1;
          f.thrustsUsed += 1;
          f.vx = Math.min(vxMax, f.vx + THRUST_KICK);
          f.vy = Math.max(f.vy, 0.7);
          events.push({ type: 'thrust', n: f.thrustsUsed, x: f.x, y: f.y });
        }
      }
      if (f.burn > 0) {
        f.burn -= dt;
        f.vx += THRUST_ACC * dt;
        f.spin = Math.min(1, 1 - Math.max(0, f.burn) / THRUST_DUR);
        if (f.burn <= 0) { f.burnWait = THRUST_GAP; f.spin = 0; }
      }
      const drag = 0.05 * a.drag * cp.drag;
      f.vx += (f.wind - drag * f.vx) * dt;
      f.vy += (-g - drag * f.vy) * dt;
      // 글라이딩 하강 속도 제한: 좋은 장비/신수일수록 천천히 부드럽게 활공
      const maxSink = -8.5 * (1 - totalLift * 0.65);
      if (f.vy < maxSink) f.vy = maxSink;
      if (f.vx > vxMax) f.vx = Math.max(vxMax, f.vx - 40 * dt);
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.y > f.maxY) f.maxY = f.y;
      if (f.vy < 0 && f.y > 0) { const ttg = f.y / -f.vy; if (ttg < ROLL_SEC) f.roll = Math.max(f.roll, 1 - ttg / ROLL_SEC); }
      for (const o of f.objects) {
        if (o.used) continue;
        if (cp.magnet > 0 && o.kind === 'box' && Math.abs(o.x - f.x) < cp.magnet) {
          const dist = Math.hypot(o.x - f.x, o.y - f.y);
          if (dist < cp.magnet) {
            o.x += (f.x - o.x) * Math.min(1, dt * 10);
            o.y += (f.y - o.y) * Math.min(1, dt * 10);
          }
        }
        if (Math.abs(o.x - f.x) > o.r + 1) continue;
        if (Math.hypot(o.x - f.x, o.y - f.y) <= o.r + 0.8) {
          o.used = true;
          if (o.kind === 'ring') { f.vx = Math.min(vxMax, f.vx * 1.12); f.vy = Math.max(f.vy, 0) + 0.4; events.push({ type: 'ring', x: o.x, y: o.y }); }
          else { const c = 10 + Math.floor(rng() * 40); f.bonusCoins += c; events.push({ type: 'box', x: o.x, y: o.y, coins: c }); }
        }
      }
      if (f.t > MAX_TIME) { land(); return; }
      if (f.y <= 0) land();
    },
    update(dt) {
      let left = Math.min(dt, 0.1);
      while (left > 1e-9 && !f.landed) { const s = Math.min(left, 1 / 60); f.step(s); left -= s; }
    },
  };
  spawnObjects(rng, 20, 220, f.objects);
  f._gen = f.objects.length ? f.objects[f.objects.length - 1].x : 220;
  return f;
}
