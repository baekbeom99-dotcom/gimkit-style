// 애니멀X(동물 발사) 캔버스 렌더. 상태는 view로 받는다: { phase:'shop'|'charge'|'mash'|'flight'|'landed', save, charge, flight, mash, result }
import { rr, safeRadialGlow } from '../common/canvas-fx.js';
import { ANIMALS, CAPES, THRUST_STEP, MASH_PREP_SEC, MASH_SEC, MASH_CAP } from './logic.js';

const TAU = Math.PI * 2;
const fin = (n, d = 0) => (Number.isFinite(n) ? n : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---- 구간별 판타지 환경 (설원 -> 사막 -> 초원 -> 정글 -> 용암지대 -> 암흑지대 -> 천공성 -> 우주 은하) ----
export const ZONES = [
  {
    id: 'snow', name: '설원', icon: '❄', start: 0,
    skyTop: '#4aa8ff', skyBot: '#d6f1ff', mtn: '#b5cce8', mtnEdge: '#eff7ff',
    groundTop: '#dff0ff', groundBot: '#ffffff', trackOut: '#b2d1ef', trackIn: '#d2e7fb', trackLine: '#84add8',
    treeStyle: 'pine',
  },
  {
    id: 'desert', name: '사막', icon: '🏜', start: 250,
    skyTop: '#ff7e33', skyBot: '#ffe29c', mtn: '#d98c4a', mtnEdge: '#f6bc73',
    groundTop: '#e7b164', groundBot: '#fae0a8', trackOut: '#c98842', trackIn: '#eab974', trackLine: '#9e6228',
    treeStyle: 'cactus',
  },
  {
    id: 'meadow', name: '초원', icon: '🌿', start: 550,
    skyTop: '#319dff', skyBot: '#c6f4ff', mtn: '#6ec478', mtnEdge: '#a6e59c',
    groundTop: '#5ec956', groundBot: '#9eeb78', trackOut: '#9b8a74', trackIn: '#c2b299', trackLine: '#6b5e4d',
    treeStyle: 'oak',
  },
  {
    id: 'jungle', name: '정글', icon: '🌴', start: 900,
    skyTop: '#168773', skyBot: '#9ef2bd', mtn: '#216b4f', mtnEdge: '#4ca674',
    groundTop: '#267e46', groundBot: '#4eb562', trackOut: '#6b4e30', trackIn: '#916e47', trackLine: '#402c18',
    treeStyle: 'palm',
  },
  {
    id: 'lava', name: '용암지대', icon: '🌋', start: 1300,
    skyTop: '#3a0a18', skyBot: '#d93b1c', mtn: '#4a141c', mtnEdge: '#ff7a29',
    groundTop: '#2b1014', groundBot: '#5c1812', trackOut: '#421614', trackIn: '#782218', trackLine: '#ff942e',
    treeStyle: 'lava',
  },
  {
    id: 'dark', name: '암흑지대', icon: '🌑', start: 1800,
    skyTop: '#0b061f', skyBot: '#2f1459', mtn: '#1a0c38', mtnEdge: '#9e5cff',
    groundTop: '#140a2b', groundBot: '#29154f', trackOut: '#1f103d', trackIn: '#381e6b', trackLine: '#c58bff',
    treeStyle: 'crystal',
  },
  {
    id: 'sky', name: '천공성', icon: '☁', start: 2400,
    skyTop: '#3c9eff', skyBot: '#fff0c4', mtn: '#d8e9ff', mtnEdge: '#fff7d6',
    groundTop: '#e8f3ff', groundBot: '#fff9e6', trackOut: '#c9a64c', trackIn: '#ffe9a3', trackLine: '#ffffff',
    treeStyle: 'pillar',
  },
  {
    id: 'cosmos', name: '우주 은하', icon: '🌌', start: 3100,
    skyTop: '#060318', skyBot: '#271266', mtn: '#150b42', mtnEdge: '#5ee7ff',
    groundTop: '#0d072b', groundBot: '#20105c', trackOut: '#1b114d', trackIn: '#35228a', trackLine: '#7cf0ff',
    treeStyle: 'star',
  },
];

const CYCLE_DIST = 3800; // 3800m 이후 500m 단위로 8개 환경 순환
export function zoneIndexAt(x) {
  const dist = Math.max(0, fin(x));
  if (dist < CYCLE_DIST) {
    for (let i = ZONES.length - 1; i >= 0; i--) if (dist >= ZONES[i].start) return i;
    return 0;
  }
  return Math.floor((dist - CYCLE_DIST) / 500) % ZONES.length;
}
export const zoneAt = (x) => ZONES[zoneIndexAt(x)];

function blendedPalette(x) {
  const dist = Math.max(0, fin(x));
  const idx = zoneIndexAt(dist);
  const cur = ZONES[idx];
  const nextIdx = (idx + 1) % ZONES.length;
  const nextStart = dist < CYCLE_DIST
    ? (idx + 1 < ZONES.length ? ZONES[idx + 1].start : CYCLE_DIST)
    : CYCLE_DIST + (Math.floor((dist - CYCLE_DIST) / 500) + 1) * 500;
  const blend = clamp((dist - (nextStart - 45)) / 45, 0, 1);
  if (blend <= 0) return cur;
  const nxt = ZONES[nextIdx];
  return {
    ...cur,
    skyTop: mixHex(cur.skyTop, nxt.skyTop, blend),
    skyBot: mixHex(cur.skyBot, nxt.skyBot, blend),
    mtn: mixHex(cur.mtn, nxt.mtn, blend),
    mtnEdge: mixHex(cur.mtnEdge, nxt.mtnEdge, blend),
    groundTop: mixHex(cur.groundTop, nxt.groundTop, blend),
    groundBot: mixHex(cur.groundBot, nxt.groundBot, blend),
    trackOut: mixHex(cur.trackOut, nxt.trackOut, blend),
    trackIn: mixHex(cur.trackIn, nxt.trackIn, blend),
    trackLine: mixHex(cur.trackLine, nxt.trackLine, blend),
  };
}

// ---- AI 스프라이트 로더 & 프리로더 (4모션 사전 디코딩으로 전환 깜빡임 방지, Node 안전) ----
const spriteCache = {};
const POSE_IDS = ['idle', 'fly', 'spin', 'land'];
function getSpriteImage(name) {
  if (typeof Image === 'undefined' || !name) return null;
  let img = spriteCache[name];
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    try { img.src = new URL(`../../../assets/launch/${name}.png`, import.meta.url).href; }
    catch { img.src = `assets/launch/${name}.png`; }
    if (typeof img.decode === 'function') img.decode().catch(() => {});
    spriteCache[name] = img;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
export function preloadLaunchSprites(priorityAnimal = 'penguin') {
  if (typeof Image === 'undefined') return;
  const order = [priorityAnimal, ...Object.keys(ANIMALS).filter((id) => id !== priorityAnimal)];
  for (const aid of order) {
    for (const p of POSE_IDS) getSpriteImage(`${aid}-${p}`);
  }
}
export function spritePoseFor(phase, f) {
  if (phase === 'landed') return 'land';
  if (f && phase === 'flight') {
    if (f.burn > 0 || (f.roll > 0.05 && f.roll < 1)) return 'spin';
    return 'fly';
  }
  return 'idle';
}

export function createFx(rng = Math.random) {
  return {
    rng, parts: [], pops: [], booms: [], shake: 0,
    clouds: Array.from({ length: 8 }, (_, i) => ({ x: i * 42 + rng() * 28, y: 0.08 + rng() * 0.34, s: 0.75 + rng() * 0.85 })),
    camX: 0, trail: [], up: { t: 99, level: 0 }, amp: 6, landT: 99, lastZone: 0,
  };
}

// 파워 단계: 2문제 맞힐 때마다 1단계
export const POWER_STEP = THRUST_STEP;
const AURA = ['#9ad7ff', '#7cf7a0', '#ffe14d', '#ff9a3c', '#ff5ea8', '#c58bff'];
export const powerLevel = (charge) => Math.floor(Math.max(0, (charge && charge.correct) || 0) / POWER_STEP);
const auraColor = (lv) => AURA[Math.min(AURA.length - 1, Math.max(0, lv - 1))];

export function fxPowerUp(fx, level, label) {
  fx.up = { t: 0, level };
  fx.shake = 0.4;
  const c = auraColor(level);
  burst(fx, 0, 1.6, c, 18 + Math.min(level, 8) * 4);
  burst(fx, 0, 1.6, '#ffffff', 12);
  pop(fx, 0, 6.2, label || `🔥 추진력 ×${level}!`, c);
}

export function fxEvents(fx, evs, view) {
  for (const e of evs) {
    if (e.type === 'ring') {
      burst(fx, e.x, e.y, '#ffe14d', 12);
      fx.booms.push({ x: e.x, y: e.y, t: 0, life: 0.38, color: '#ffe14d', r: 2.2 });
    } else if (e.type === 'thrust') {
      burst(fx, e.x, e.y, '#ff9a3c', 18);
      burst(fx, e.x, e.y, '#ffffff', 10);
      fx.booms.push({ x: e.x, y: e.y, t: 0, life: 0.48, color: '#ffae38', r: 3.4 });
      fx.shake = 0.38;
      fx.amp = 10;
      pop(fx, e.x + 4, e.y + 3, '⚡ 재추진!', '#ffe14d');
    } else if (e.type === 'warp') {
      burst(fx, e.x, e.y, '#7cf0ff', 24);
      burst(fx, e.x, e.y, '#ffe678', 16);
      fx.booms.push({ x: e.x, y: e.y, t: 0, life: 0.55, color: '#7cf0ff', r: 5.2 });
      fx.shake = 0.5;
      fx.amp = 14;
      pop(fx, e.x + 6, e.y + 3.4, `🌀 +${e.jump || 90}m 워프!`, '#7cf0ff');
    } else if (e.type === 'hit') {
      burst(fx, e.x, e.y, '#ff6b6b', 10); fx.shake = 0.25; pop(fx, e.x, e.y + 2, '아야!', '#ff6b6b');
    } else if (e.type === 'box') {
      burst(fx, e.x, e.y, '#ffd23f', 14);
      fx.booms.push({ x: e.x, y: e.y, t: 0, life: 0.32, color: '#fff3a0', r: 1.8 });
      pop(fx, e.x, e.y + 2, `🪙+${e.coins}`, '#fff3a0');
    } else if (e.type === 'land') {
      const f = view && view.flight;
      if (f) {
        burst(fx, f.x, 0, '#fff3a0', 18); burst(fx, f.x, 0.3, '#ffffff', 14); burst(fx, f.x, 0.2, '#cfe3ff', 14);
      }
      fx.shake = 0.8; fx.amp = 18; fx.landT = 0;
    }
  }
}

function burst(fx, x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = fx.rng() * TAU, s = 3 + fx.rng() * 10;
    fx.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 2, life: 0.55 + fx.rng() * 0.45, t: 0, color });
  }
}
function pop(fx, x, y, text, color) { fx.pops.push({ x, y, text, color, t: 0, life: 1.15 }); }

export function fxUpdate(fx, dt, view) {
  for (const p of fx.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 18 * dt; }
  fx.parts = fx.parts.filter((p) => p.t < p.life);
  for (const p of fx.pops) p.t += dt;
  fx.pops = fx.pops.filter((p) => p.t < p.life);
  for (const b of fx.booms) b.t += dt;
  fx.booms = fx.booms.filter((b) => b.t < b.life);
  fx.shake = Math.max(0, fx.shake - dt);
  if (fx.shake <= 0) fx.amp = 6;
  if (fx.landT < 99) fx.landT += dt;
  if (fx.up) fx.up.t += dt;
  const f = view && view.flight;
  if (f && (view.phase === 'flight' || view.phase === 'landed')) {
    fx.camX = f.x;
    const zi = zoneIndexAt(f.x);
    if (zi !== fx.lastZone) {
      fx.lastZone = zi;
      const z = ZONES[zi];
      pop(fx, f.x + 8, f.y + 3.2, `${z.icon} ${z.name} 진입!`, '#fff');
    }
    if (view.phase === 'flight' && (fx.trail.length === 0 || f.x - fx.trail[fx.trail.length - 1].x > 1.0)) {
      fx.trail.push({ x: f.x, y: f.y, burn: f.burn > 0 });
      if (fx.trail.length > 70) fx.trail.shift();
    }
  } else {
    fx.camX = 0; fx.trail.length = 0; fx.lastZone = 0;
  }
}

// ---- 3인칭(스키점프 뒤에서 보는 시점) ----
const BACK = 9, CAM_H = 3.2, HORIZON_FRAC = 0.36, TRACK_HALF = 2.6;

function makeCam(w, h, ax, ay) {
  const focal = w * 0.95;
  const camX = ax - BACK;
  const camH = ay + CAM_H - Math.min(2.2, Math.max(0, ay) * 0.15);
  const horizon = Math.round(h * HORIZON_FRAC);
  return {
    focal, camX, camH, horizon,
    depth: (x) => x - camX,
    sx: (lat, d) => w / 2 + (lat * focal) / d,
    sy: (y, d) => horizon + ((camH - y) * focal) / d,
    scale: (d) => focal / d,
  };
}

export function drawLaunch(g, w, h, view, fx, time = 0) {
  const phase = view.phase;
  const f = view.flight;
  const inFlight = f && (phase === 'flight' || phase === 'landed');
  const ax = inFlight ? fin(f.x) : 0, ay = inFlight ? Math.max(0, fin(f.y)) : 0;
  const cam = makeCam(w, h, ax, ay);
  const H = cam.horizon;
  const sh = fx.shake > 0 ? (fx.rng() - 0.5) * (fx.amp || 6) * Math.min(1, fx.shake * 4) : 0;
  const alt = Math.min(1, ay / 260);
  const pal = blendedPalette(ax);
  const zone = zoneAt(ax);

  g.save();
  g.translate(sh, sh * 0.5);

  // 하늘 + 태양 광채
  const sky = g.createLinearGradient(0, 0, 0, H + 4);
  sky.addColorStop(0, mixHex(pal.skyTop, '#182268', alt));
  sky.addColorStop(1, mixHex(pal.skyBot, '#8fa0ea', alt));
  g.fillStyle = sky; g.fillRect(-10, -10, w + 20, H + 14);

  const sunX = w * 0.82, sunY = H * 0.26, sunR = Math.max(14, w * 0.055);
  if (zone.id === 'dark' || zone.id === 'cosmos') {
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 73.1 - ax * 0.25) % w + w) % w;
      const sy = ((i * 31.7) % (H * 0.82)) + 6;
      const tw = 0.45 + 0.55 * Math.sin(time * 4 + i * 1.7);
      g.globalAlpha = tw;
      g.fillRect(sx, sy, i % 3 === 0 ? 2.5 : 1.5, i % 3 === 0 ? 2.5 : 1.5);
    }
    g.globalAlpha = 1;
    safeRadialGlow(g, sunX, sunY, sunR * 2.6, zone.id === 'cosmos' ? 'rgba(124,240,255,0.45)' : 'rgba(180,120,255,0.45)', 'rgba(0,0,0,0)');
    g.fillStyle = zone.id === 'cosmos' ? '#7cf0ff' : '#e0c6ff';
    g.beginPath(); g.arc(sunX, sunY, sunR, 0, TAU); g.fill();
    if (zone.id === 'dark') {
      g.fillStyle = pal.skyTop;
      g.beginPath(); g.arc(sunX + sunR * 0.32, sunY - sunR * 0.14, sunR * 0.82, 0, TAU); g.fill();
    }
  } else {
    const glowC = zone.id === 'lava' ? 'rgba(255,95,30,0.55)' : 'rgba(255,244,180,0.45)';
    safeRadialGlow(g, sunX, sunY, sunR * 2.4, glowC, 'rgba(255,244,180,0)');
    g.fillStyle = zone.id === 'lava' ? '#ff6a24' : zone.id === 'desert' ? '#ffe07a' : '#fff7c2';
    g.beginPath(); g.arc(sunX, sunY, sunR, 0, TAU); g.fill();
  }

  // 원경 실루엣 (환경별)
  drawHorizon(g, w, H, pal, zone, ax);

  // 부드러운 뭉게구름
  for (const c of fx.clouds) {
    const cx = ((c.x * 6 - ax * 0.72) % (w + 140) + (w + 140)) % (w + 140) - 70;
    const cy = c.y * H * 0.9;
    drawCloud(g, cx, cy, c.s, zone.id === 'desert' ? '#ffe9cc' : '#ffffff');
  }

  // 지면 그라데이션 + 텍스처
  const gr = g.createLinearGradient(0, H, 0, h);
  gr.addColorStop(0, pal.groundTop);
  gr.addColorStop(1, pal.groundBot);
  g.fillStyle = gr; g.fillRect(-10, H, w + 20, h - H + 10);

  drawTrack(g, h, cam, pal);
  drawSideObjects(g, cam, ax);

  // 비행 중 궤적 리본 (trail)
  if (inFlight && fx.trail.length > 1) {
    g.lineCap = 'round';
    for (let i = 1; i < fx.trail.length; i++) {
      const a = fx.trail[i - 1], b = fx.trail[i];
      const da = cam.depth(a.x), db = cam.depth(b.x);
      if (da < 1 || db < 1) continue;
      const frac = i / fx.trail.length;
      g.strokeStyle = b.burn ? `rgba(255,180,60,${0.7 * frac})` : `rgba(255,255,255,${0.48 * frac})`;
      g.lineWidth = Math.max(1.5, cam.scale(db) * (b.burn ? 0.5 : 0.25) * frac);
      g.beginPath(); g.moveTo(cam.sx(0, da), cam.sy(a.y, da)); g.lineTo(cam.sx(0, db), cam.sy(b.y, db)); g.stroke();
    }
    g.lineCap = 'butt';
  }

  // 링 / 코인 개체 (먼 것부터)
  if (f) {
    const list = f.objects.filter((o) => { const d = cam.depth(o.x); return d >= BACK - 0.5 && d < 280; }).sort((p, q) => q.x - p.x);
    for (const o of list) drawObject(g, cam, o, time);
  }

  // 재추진 음파 충격파 링 (booms)
  for (const bm of fx.booms) {
    const d = cam.depth(bm.x);
    if (d < 1.2) continue;
    const q = bm.t / bm.life;
    const rad = cam.scale(d) * bm.r * (0.4 + 1.3 * q);
    g.save();
    g.globalAlpha = Math.max(0, 1 - q);
    g.strokeStyle = bm.color;
    g.lineWidth = Math.max(1.5, (1 - q) * 5);
    g.beginPath(); g.ellipse(cam.sx(0, d), cam.sy(bm.y, d), rad, rad * 0.72, 0, 0, TAU); g.stroke();
    g.restore();
  }

  // 발사대 + 그림자 + 동물
  drawPad(g, cam, view, time);
  const A = ANIMALS[(view.save && view.save.animals.selected) || 'penguin'] || ANIMALS.penguin;
  const capeId = (view.save && view.save.capes && view.save.capes.selected) || null;
  const animalScale = A.scale || 1;
  const size = Math.max(36, cam.scale(BACK) * 1.9) * animalScale;
  const aSx = cam.sx(0, BACK), sy0 = cam.sy(0, BACK);
  if (sy0 < h + 20) {
    g.fillStyle = 'rgba(30,45,85,0.28)';
    g.beginPath();
    g.ellipse(aSx, sy0, size * 0.45 / (1 + ay * 0.02), size * 0.1, 0, 0, TAU);
    g.fill();
  }

  let px = aSx, py = cam.sy(ay, BACK) - size * 0.5, rot = 0, sz = size, sxScale = 1, syScale = 1;
  if (phase === 'charge' && view.charge) {
    const p = Math.min(1, view.charge.points / 12);
    px += Math.sin(time * 30) * 2 * p;
    py -= Math.abs(Math.sin(time * 8)) * 5 * (0.3 + p);
    sz *= 1 + p * 0.22;
  } else if (phase === 'mash' && view.mash) {
    const pre = fin(view.mash.prep) > 0;
    px += Math.sin(time * (pre ? 24 : 38)) * (pre ? 1.5 : 2.8);
    py -= Math.abs(Math.sin(time * (pre ? 7 : 14))) * (pre ? 3.5 : 6);
  } else if (phase === 'shop') {
    const padLv = (view.save && view.save.pad && view.save.pad.power) || 0;
    py -= Math.abs(Math.sin(time * (2.4 + padLv * 0.25))) * (4 + Math.min(4, padLv * 0.35));
  } else if (inFlight) {
    // 착지 회전 + 공중 재추진 시 빠른 360도 배럴롤 회전 + 속도 스트레치
    rot = fin(f.roll) * TAU + fin(f.spin) * TAU;
    if (f.burn > 0) {
      const pulse = Math.sin(fin(f.spin) * Math.PI);
      sxScale = 1 + 0.12 * pulse;
      syScale = 1 - 0.08 * pulse;
    }
    if (phase === 'landed' && fx.landT < 0.3) {
      const k = Math.sin((fx.landT / 0.3) * Math.PI);
      sz *= 1 - 0.2 * k; py += size * 0.12 * k;
    }
  }

  const lv = (phase === 'charge' || phase === 'mash') ? powerLevel(view.charge) : 0;
  if (lv > 0) drawAura(g, px, py, size, lv, time, fx.up);

  g.save();
  g.translate(px, py);
  g.rotate(rot);
  g.scale(sxScale, syScale);

  // 뒤 배경 부드러운 글로우(가독성) + 상위 신수 고유 오라/이펙트
  safeRadialGlow(g, 0, 0, sz * 0.85, f && f.burn > 0 ? 'rgba(255,190,80,0.48)' : 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)');
  if (A.fx) drawAnimalFx(g, A.fx, sz, time, inFlight, !!(f && f.burn > 0));

  // 추진 불꽃 (재추진/발사 중)
  if (f && f.burn > 0) {
    drawJetFlame(g, 0, sz * 0.34, sz * 0.62, time);
  }

  // 캐릭터 4모션(출발전 idle / 공중 fly / 회전 spin / 착지 land):
  // 해당 모션이 아직 디코딩 중이면 같은 동물의 로드된 스프라이트를 우선 유지해 깜빡임(왔다갔다)을 방지
  const pose = spritePoseFor(phase, f);
  const aiImg = getSpriteImage(`${A.id}-${pose}`)
    || getSpriteImage(`${A.id}-fly`)
    || getSpriteImage(`${A.id}-idle`);
  const kPose = pose === 'fly' ? 1.4 : pose === 'spin' ? 1.25 : 1.32;
  let drawW = sz * kPose, drawH = drawW;
  if (aiImg) {
    drawH = drawW * (aiImg.naturalHeight / aiImg.naturalWidth);
    g.drawImage(aiImg, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    drawAnimalBack(g, A.id, sz * 1.1, phase === 'flight' ? time * 14 : time * 3, inFlight);
  }

  // 장착한 비행 장비 (CAPE_FIT 기준 목/등 앵커 + 실시간 물리 천/로켓/워프 렌더링)
  if (capeId && (inFlight || phase === 'shop' || phase === 'charge' || phase === 'mash')) {
    const burning = !!(f && f.burn > 0);
    drawCape(g, drawW, drawH, A.id, inFlight ? time * (burning ? 28 : 16) : time * 3.5, capeId, inFlight, pose, time, burning, null);
  }
  g.restore();

  if (phase === 'landed' && fx.landT < 0.7) {
    const k = fx.landT / 0.7;
    g.globalAlpha = 1 - k; g.strokeStyle = '#ffffff'; g.lineWidth = 6 * (1 - k) + 1;
    g.beginPath(); g.ellipse(aSx, sy0, size * (0.4 + k * 3), size * (0.12 + k * 0.5), 0, 0, TAU); g.stroke();
    g.globalAlpha = 1;
  }

  // 속도선 (비행 속도와 재추진에 따라 강도 급상승)
  if (phase === 'flight' && f) {
    const sp = Math.min(1, Math.hypot(fin(f.vx), fin(f.vy)) / 48);
    const burning = f.burn > 0;
    const count = burning ? 22 : 14;
    const cx = w / 2, cy = H + (h - H) * 0.34;
    g.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * TAU + 0.23, ph = (time * (burning ? 2.8 : 1.2 + sp) + i * 0.173) % 1;
      const r1 = w * (0.22 + 0.56 * ph), r2 = r1 + w * (burning ? 0.2 : 0.12 * sp) * (0.45 + ph);
      g.strokeStyle = burning ? (i % 2 ? `rgba(255,220,100,${0.3 + 0.5 * sp})` : `rgba(255,255,255,${0.3 + 0.5 * sp})`) : `rgba(255,255,255,${0.15 + 0.45 * sp})`;
      g.lineWidth = burning ? 2.6 : 1.8;
      g.beginPath(); g.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.9);
      g.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2 * 0.9); g.stroke();
    }
    g.lineCap = 'butt';
  }

  // 입자 / 팝업
  for (const p of fx.parts) {
    const d = cam.depth(p.x); if (d < 1) continue;
    const q = Math.max(3, cam.scale(d) * 0.35);
    g.globalAlpha = Math.max(0, 1 - p.t / p.life); g.fillStyle = p.color;
    g.fillRect(cam.sx(0, d) - q / 2, cam.sy(p.y, d) - q / 2, q, q);
  }
  g.globalAlpha = 1;
  g.font = `bold ${Math.round(Math.max(14, w / 22))}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const p of fx.pops) {
    const d = Math.max(2, cam.depth(p.x)), s = cam.scale(d);
    g.globalAlpha = Math.max(0, 1 - p.t / p.life);
    g.lineWidth = 3; g.strokeStyle = 'rgba(20,12,50,0.65)';
    const py2 = cam.sy(p.y, d) - p.t * 32 - s * 1.15;
    g.strokeText(p.text, cam.sx(0, d), py2);
    g.fillStyle = p.color;
    g.fillText(p.text, cam.sx(0, d), py2);
  }
  g.globalAlpha = 1;
  g.restore();

  // ---- 오버레이 ----
  if (f && f.warpFlash > 0) {
    g.fillStyle = `rgba(124,240,255,${(0.45 * Math.min(1, f.warpFlash / 0.55)).toFixed(3)})`;
    g.fillRect(0, 0, w, h);
  }
  if (fx.up && fx.up.t < 0.35 && (phase === 'charge' || phase === 'mash' || phase === 'shop')) {
    g.fillStyle = `rgba(255,255,255,${(0.35 * (1 - fx.up.t / 0.35)).toFixed(3)})`; g.fillRect(0, 0, w, h);
  }
  if (phase === 'charge' && view.charge) drawPowerGauge(g, w, h, view.charge);
  if (phase === 'mash' && view.mash) drawMashGauge(g, w, h, view.mash, time);
  if (inFlight) drawFlightHud(g, w, h, f, phase, view, zone);
  if (phase === 'shop') {
    const padLv = (view.save && view.save.pad && view.save.pad.power) || 0;
    const capeId2 = (view.save && view.save.capes && view.save.capes.selected) || null;
    const cpObj = capeId2 && CAPES[capeId2];
    const barH = Math.max(26, Math.round(h * 0.13));
    const maxTextW = Math.max(120, w - 20);
    const label = `🏆 최고 ${(view.save && view.save.best) || 0}m · 🚀 Lv.${padLv}${cpObj ? ` · ${cpObj.emoji} ${cpObj.name}` : ''}`;
    let px = Math.round(clamp(w / 26, 10, 18));
    g.fillStyle = 'rgba(15,10,40,0.46)'; g.fillRect(0, 0, w, barH);
    g.font = `bold ${px}px sans-serif`;
    const mw = g.measureText ? g.measureText(label).width : 0;
    if (mw > maxTextW && mw > 0) {
      px = Math.max(9, Math.floor(px * (maxTextW / mw)));
      g.font = `bold ${px}px sans-serif`;
    }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, w / 2, barH / 2, maxTextW);
  }
}

function drawHorizon(g, w, H, pal, zone, ax) {
  const step = w / 8;
  const par = (ax * 0.15) % (step * 2);
  g.fillStyle = pal.mtn;
  g.beginPath(); g.moveTo(-step * 2, H);
  for (let i = -2; i <= 10; i++) {
    const px = i * step - par;
    let peak = (14 + ((Math.abs(i) * 37) % 5) * 7) * (w / 390);
    if (zone.id === 'desert') peak *= i % 2 ? 1.15 : 0.7;
    else if (zone.id === 'meadow') peak = 12 + Math.sin(i * 1.4) * 7;
    else if (zone.id === 'jungle') peak = 18 + ((Math.abs(i) * 19) % 4) * 6;
    g.lineTo(px, H - peak);
  }
  g.lineTo(w + step * 2, H); g.closePath(); g.fill();
  g.fillStyle = pal.mtnEdge;
  g.globalAlpha = 0.25;
  g.fillRect(-10, H - 5, w + 20, 6);
  g.globalAlpha = 1;
}

function drawCloud(g, cx, cy, s, col) {
  g.save();
  g.globalAlpha = 0.85;
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(cx - 24 * s, cy + 6 * s);
  g.arc(cx - 12 * s, cy + 1 * s, 9 * s, Math.PI, TAU);
  g.arc(cx + 1 * s, cy - 3 * s, 12 * s, Math.PI, TAU);
  g.arc(cx + 14 * s, cy + 1 * s, 9 * s, Math.PI, TAU);
  g.lineTo(cx + 24 * s, cy + 6 * s);
  g.closePath();
  g.fill();
  g.restore();
}

function drawJetFlame(g, x, y, len, time) {
  const fl = len * (0.85 + 0.3 * Math.sin(time * 42));
  g.save();
  safeRadialGlow(g, x, y + fl * 0.3, fl * 0.8, 'rgba(255,150,40,0.65)', 'rgba(255,150,40,0)');
  g.fillStyle = '#ff5a1f';
  g.beginPath(); g.moveTo(x - len * 0.34, y); g.quadraticCurveTo(x, y + fl * 1.15, x + len * 0.34, y); g.closePath(); g.fill();
  g.fillStyle = '#ffd23f';
  g.beginPath(); g.moveTo(x - len * 0.22, y); g.quadraticCurveTo(x, y + fl * 0.82, x + len * 0.22, y); g.closePath(); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(x - len * 0.1, y); g.quadraticCurveTo(x, y + fl * 0.45, x + len * 0.1, y); g.closePath(); g.fill();
  g.restore();
}

function drawAura(g, px, py, size, lv, time, up) {
  const col = auraColor(lv), L = Math.min(lv, 10);
  const r = size * (0.75 + 0.09 * L), pulse = 1 + Math.sin(time * 6) * 0.06;
  for (let i = 3; i >= 1; i--) {
    g.globalAlpha = 0.10 + 0.04 * Math.min(L, 5); g.fillStyle = col;
    g.beginPath(); g.ellipse(px, py, r * pulse * (0.55 + i * 0.25), r * pulse * (0.55 + i * 0.25) * 1.1, 0, 0, TAU); g.fill();
  }
  g.strokeStyle = col; g.lineWidth = 2 + L * 0.4;
  for (let i = 0; i < 4 + L; i++) {
    const ph = (time * (0.9 + L * 0.12) + i * 0.37) % 1, x = px + Math.sin(i * 12.9898) * r * 0.7;
    g.globalAlpha = (1 - ph) * 0.8;
    g.beginPath(); g.moveTo(x, py + r * 0.5 - ph * r * 1.7); g.lineTo(x, py + r * 0.5 - ph * r * 1.7 - r * 0.35); g.stroke();
  }
  const n = 3 + L;
  g.fillStyle = '#fff';
  for (let i = 0; i < n; i++) {
    const a = time * (2 + L * 0.4) + (i * TAU) / n, q = Math.max(3, size * 0.07);
    g.globalAlpha = 0.95;
    g.fillRect(px + Math.cos(a) * r * 0.95 - q / 2, py + Math.sin(a) * r * 0.8 - q / 2, q, q);
  }
  if (up && up.t < 0.6) {
    const k = up.t / 0.6;
    g.globalAlpha = 1 - k; g.strokeStyle = '#fff'; g.lineWidth = 7 * (1 - k) + 1;
    g.beginPath(); g.ellipse(px, py, size * (0.5 + k * 2.6), size * (0.5 + k * 2.6) * 0.9, 0, 0, TAU); g.stroke();
  }
  g.globalAlpha = 1;
}

function drawTrack(g, h, cam, pal) {
  const d0 = 1.2, d1 = 320;
  const quad = (lat, da, db, col) => {
    g.fillStyle = col; g.beginPath();
    g.moveTo(cam.sx(-lat, da), cam.sy(0, da)); g.lineTo(cam.sx(lat, da), cam.sy(0, da));
    g.lineTo(cam.sx(lat, db), cam.sy(0, db)); g.lineTo(cam.sx(-lat, db), cam.sy(0, db)); g.closePath(); g.fill();
  };
  quad(TRACK_HALF, d0, d1, pal.trackOut);
  quad(TRACK_HALF * 0.88, d0, d1, pal.trackIn);
  g.strokeStyle = pal.trackLine; g.lineWidth = 2;
  for (const lat of [-0.95, 0.95]) { g.beginPath(); g.moveTo(cam.sx(lat, d0), cam.sy(0, d0)); g.lineTo(cam.sx(lat, d1), cam.sy(0, d1)); g.stroke(); }
  const first = Math.max(0, Math.floor((cam.camX + d0) / 10) * 10 + 10);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let m = first; m < cam.camX + d1; m += 10) {
    const d = cam.depth(m); if (d < d0) continue;
    const s = cam.scale(d), y = cam.sy(0, d);
    if (y > h + 10) continue;
    g.fillStyle = m % 50 === 0 ? 'rgba(255,120,50,0.92)' : 'rgba(255,255,255,0.82)';
    g.fillRect(cam.sx(-TRACK_HALF, d), y - Math.max(1, s * 0.12), 2 * TRACK_HALF * s, Math.max(1.5, s * 0.24));
    if (m % 20 === 0 && m > 0 && s > 2.4) {
      g.fillStyle = '#253555'; g.font = `bold ${Math.round(Math.max(10, Math.min(28, s * 1.05)))}px sans-serif`;
      g.fillText(`${m}m`, cam.sx(-TRACK_HALF - 2.2, d), y - s * 0.55);
    }
  }
}

// 키 큰 환경별 가로수/랜드마크 오브젝트: 가까이 빠르게 스쳐 지나가며 강한 속도감 제공
function drawSideObjects(g, cam, ax) {
  const step = 13, first = Math.floor((cam.camX + 4) / step) * step + step;
  for (let m = first + step * 20; m >= first; m -= step) {
    const d = cam.depth(m); if (d < 2) continue;
    const s = cam.scale(d);
    if (s < 0.5) continue;
    const z = zoneAt(m);
    for (const side of [-1, 1]) {
      const lat = side * (5.6 + ((Math.abs(m) * 7) % 3) * 0.75);
      const x = cam.sx(lat, d), y = cam.sy(0, d);
      if (z.treeStyle === 'pine') {
        const tw = s * 2.5, th = s * 11.2;
        g.fillStyle = '#5c3c1e'; g.fillRect(x - tw * 0.08, y - th * 0.16, tw * 0.16, th * 0.16);
        for (let k = 0; k < 4; k++) {
          const by = y - th * (0.1 + k * 0.21), bw = tw * (1 - k * 0.19);
          g.fillStyle = k % 2 ? '#29804d' : '#1f6a3f';
          g.beginPath(); g.moveTo(x - bw / 2, by); g.lineTo(x + bw / 2, by); g.lineTo(x, by - th * 0.34); g.closePath(); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.92)';
          g.beginPath(); g.moveTo(x - bw * 0.2, by - th * 0.23); g.lineTo(x + bw * 0.2, by - th * 0.23); g.lineTo(x, by - th * 0.34); g.closePath(); g.fill();
        }
      } else if (z.treeStyle === 'cactus') {
        const th = s * 10.5, cw = Math.max(3, s * 0.95);
        if (Math.abs(m) % 3 === 0) { // 사막 오벨리스크 기둥
          g.fillStyle = '#c47b3a'; g.beginPath(); g.moveTo(x - cw, y); g.lineTo(x - cw * 0.6, y - th * 0.9); g.lineTo(x, y - th); g.lineTo(x + cw * 0.6, y - th * 0.9); g.lineTo(x + cw, y); g.closePath(); g.fill();
          g.fillStyle = '#ebb06b'; g.fillRect(x - cw * 0.2, y - th * 0.75, cw * 0.4, th * 0.7);
        } else { // 거대 선인장 (경량 직사각+원형 캡으로 사막 전환 프레임 드랍 방지)
          g.fillStyle = '#2d9c56';
          g.fillRect(x - cw / 2, y - th + cw * 0.4, cw, th - cw * 0.4);
          g.beginPath(); g.arc(x, y - th + cw * 0.4, cw * 0.5, 0, TAU); g.fill();
          g.fillRect(x - cw * 1.45, y - th * 0.72, cw * 1.0, cw * 0.6);
          g.fillRect(x - cw * 1.45, y - th * 0.92, cw * 0.62, th * 0.24);
          g.fillRect(x + cw * 0.45, y - th * 0.56, cw * 1.0, cw * 0.6);
          g.fillRect(x + cw * 0.83, y - th * 0.82, cw * 0.62, th * 0.30);
          g.fillStyle = '#4ad178'; g.fillRect(x - cw * 0.18, y - th * 0.9, cw * 0.2, th * 0.82);
        }
      } else if (z.treeStyle === 'oak') {
        const tw = s * 2.8, th = s * 11.6;
        g.fillStyle = '#734a26'; g.fillRect(x - tw * 0.1, y - th * 0.48, tw * 0.2, th * 0.48);
        g.fillStyle = '#2c9a4b';
        g.beginPath(); g.ellipse(x, y - th * 0.64, tw * 0.56, th * 0.26, 0, 0, TAU); g.fill();
        g.fillStyle = '#4cd468';
        g.beginPath(); g.ellipse(x - tw * 0.14, y - th * 0.76, tw * 0.4, th * 0.22, 0, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(x + tw * 0.16, y - th * 0.72, tw * 0.36, th * 0.2, 0, 0, TAU); g.fill();
      } else if (z.treeStyle === 'palm') { // jungle: 거대 정글 야자수 & 열대 덩굴나무
        const th = s * 13.2, curve = side * s * 1.1;
        g.strokeStyle = '#6b4726'; g.lineWidth = Math.max(2, s * 0.72); g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + curve * 0.5, y - th * 0.55, x + curve, y - th); g.stroke();
        g.lineCap = 'butt';
        const tx = x + curve, ty = y - th;
        for (let f = 0; f < 5; f++) {
          const ang = -Math.PI + (f / 4) * Math.PI;
          const lx = tx + Math.cos(ang) * s * 2.6, ly = ty + Math.sin(ang) * s * 1.1 + s * 0.8;
          g.strokeStyle = f % 2 ? '#20a04a' : '#32c962'; g.lineWidth = Math.max(1.5, s * 0.52);
          g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo((tx + lx) * 0.5, ty - s * 0.6, lx, ly); g.stroke();
        }
      } else if (z.treeStyle === 'lava') { // 용암지대: 흑요석 화산 첨탑 + 용암 분출구
        const th = s * 12.2, cw = Math.max(3, s * 1.45);
        g.fillStyle = '#240c14';
        g.beginPath(); g.moveTo(x - cw, y); g.lineTo(x - cw * 0.45, y - th); g.lineTo(x + cw * 0.45, y - th); g.lineTo(x + cw, y); g.closePath(); g.fill();
        g.fillStyle = '#ff6a1a';
        g.fillRect(x - cw * 0.18, y - th * 0.92, cw * 0.36, th * 0.88);
        g.fillStyle = '#ffe14d';
        g.beginPath(); g.arc(x, y - th, cw * 0.55, 0, TAU); g.fill();
      } else if (z.treeStyle === 'crystal') { // 암흑지대: 발광 보라 크리스털 첨탑 + 유령불
        const th = s * 12.8, cw = Math.max(3, s * 1.25);
        g.fillStyle = '#4e1d96';
        g.beginPath(); g.moveTo(x - cw * 0.7, y); g.lineTo(x - cw * 0.9, y - th * 0.6); g.lineTo(x, y - th); g.lineTo(x + cw * 0.9, y - th * 0.6); g.lineTo(x + cw * 0.7, y); g.closePath(); g.fill();
        g.fillStyle = '#b47aff';
        g.beginPath(); g.moveTo(x - cw * 0.25, y - th * 0.1); g.lineTo(x, y - th * 0.92); g.lineTo(x + cw * 0.35, y - th * 0.55); g.closePath(); g.fill();
        g.fillStyle = '#ff6ad5';
        g.beginPath(); g.arc(x + side * cw * 1.1, y - th * 0.75, Math.max(2, cw * 0.32), 0, TAU); g.fill();
      } else if (z.treeStyle === 'pillar') { // 천공성: 황금·대리석 신전 기둥 + 부유 후광
        const th = s * 13.0, cw = Math.max(3, s * 1.15);
        g.fillStyle = '#eef5ff'; g.fillRect(x - cw * 0.48, y - th, cw * 0.96, th);
        g.fillStyle = '#ffd23f';
        g.fillRect(x - cw * 0.72, y - th, cw * 1.44, Math.max(2, th * 0.1));
        g.fillRect(x - cw * 0.72, y - Math.max(2, th * 0.1), cw * 1.44, Math.max(2, th * 0.1));
        g.strokeStyle = 'rgba(255,226,122,0.85)'; g.lineWidth = Math.max(1.2, s * 0.2);
        g.beginPath(); g.ellipse(x, y - th - s * 1.1, cw * 0.9, cw * 0.3, 0, 0, TAU); g.stroke();
      } else { // cosmos: 우주 은하 — 발광 고리 행성 & 네온 스타 기둥
        const th = s * 12.0, cw = Math.max(3, s * 1.35);
        g.fillStyle = '#2c1973'; g.fillRect(x - cw * 0.18, y - th * 0.72, cw * 0.36, th * 0.72);
        const py = y - th * 0.82;
        g.fillStyle = Math.abs(m) % 2 ? '#5ee7ff' : '#ff6ad5';
        g.beginPath(); g.arc(x, py, cw * 0.75, 0, TAU); g.fill();
        g.strokeStyle = '#ffe678'; g.lineWidth = Math.max(1.2, s * 0.22);
        g.beginPath(); g.ellipse(x, py, cw * 1.45, cw * 0.38, -0.25, 0, TAU); g.stroke();
      }
    }
  }
}

// 링 / 회전하는 금화 코인 (선물상자 -> 코인 모양 변경)
function drawObject(g, cam, o, time) {
  const d = cam.depth(o.x), s = cam.scale(d), x = cam.sx(0, d), y = cam.sy(o.y, d), r = o.r * s;
  if (r < 1.5) return;
  if (o.kind === 'ring') {
    g.lineWidth = Math.max(2, r * 0.26); g.strokeStyle = o.used ? 'rgba(255,225,77,0.25)' : '#ffd23f';
    g.beginPath(); g.ellipse(x, y, r, r, 0, 0, TAU); g.stroke();
    if (!o.used) {
      g.lineWidth = Math.max(1, r * 0.08); g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.ellipse(x, y, r * 0.84, r * 0.84, 0, 0, TAU); g.stroke();
    }
  } else if (!o.used) {
    const cy = y + Math.sin(time * 3.5 + o.x) * r * 0.14;
    const spin = Math.max(0.24, Math.abs(Math.cos(time * 4.5 + o.x)));
    const rx = r * 0.72 * spin, ry = r * 0.72;
    safeRadialGlow(g, x, cy, r * 1.15, 'rgba(255,220,70,0.4)', 'rgba(255,220,70,0)');
    g.fillStyle = '#e08e00';
    g.beginPath(); g.ellipse(x + r * 0.06 * (1 - spin), cy, rx, ry, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffd63f';
    g.strokeStyle = '#7a4500'; g.lineWidth = Math.max(1, r * 0.12);
    g.beginPath(); g.ellipse(x, cy, rx, ry, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#fff5a8';
    g.beginPath(); g.ellipse(x - rx * 0.25, cy - ry * 0.25, rx * 0.35, ry * 0.35, 0, 0, TAU); g.fill();
    g.fillStyle = '#b86800';
    g.fillRect(x - rx * 0.14, cy - ry * 0.42, Math.max(1.2, rx * 0.28), ry * 0.84);
  }
}

// 발사대: Lv 0..10 매 단계마다 눈에 띄는 시각적 진화
function drawPad(g, cam, view, time) {
  const da = cam.depth(-4), db = cam.depth(4);
  if (db < 1) return;
  const d0 = Math.max(1.2, da), lv = clamp((view.save && view.save.pad.power) || 0, 0, 22);
  const q = (lat, a, b, col) => {
    g.fillStyle = col; g.beginPath();
    g.moveTo(cam.sx(-lat, a), cam.sy(0, a)); g.lineTo(cam.sx(lat, a), cam.sy(0, a));
    g.lineTo(cam.sx(lat, b), cam.sy(0, b)); g.lineTo(cam.sx(-lat, b), cam.sy(0, b)); g.closePath(); g.fill();
  };

  // 데크 재질 및 색상 단계 (Lv 0 나무 -> Lv 1 강철 -> Lv 3 블루 네온 -> Lv 5 골드 -> Lv 9 플래티넘/코스믹)
  const outerCol = lv === 0 ? '#785a3a' : lv < 3 ? '#586480' : lv < 5 ? '#2b4f8c' : lv < 8 ? '#b86f18' : lv < 10 ? '#5c33b8' : '#3a1a8a';
  const deckCol = lv === 0 ? '#9c7850' : lv < 2 ? '#98a6c4' : lv < 5 ? '#6db8ff' : lv < 8 ? '#ffd23f' : lv < 10 ? '#ff7ad9' : '#fff08a';
  const coreCol = lv === 0 ? '#b8946a' : lv < 2 ? '#cfd8eb' : lv < 5 ? '#dff3ff' : lv < 8 ? '#fff5b0' : '#ffffff';
  q(TRACK_HALF + (lv >= 1 ? 0.15 : 0), d0, db, outerCol);
  q(TRACK_HALF * 0.9, d0, db, deckCol);
  q(TRACK_HALF * 0.72, d0, db, coreCol);

  // Lv 1+: 사이드 안전 연석/노란 경고 줄무늬
  if (lv >= 1) {
    q(TRACK_HALF * 0.94, d0, db, lv >= 5 ? '#ffe680' : '#ffd23f');
    q(TRACK_HALF * 0.88, d0, db, deckCol);
    q(TRACK_HALF * 0.72, d0, db, coreCol);
  }

  // Lv 2+: 빛나는 발사 유도 화살표(Lv 오를수록 수·속도·색상 강화)
  if (lv >= 2) {
    const arrows = lv >= 7 ? 5 : lv >= 4 ? 4 : 3;
    const speed = 3.5 + lv * 1.05;
    g.fillStyle = lv >= 9 ? '#ff3ad6' : lv >= 6 ? '#ff6a1a' : lv >= 3 ? '#29b6ff' : '#ffb02e';
    for (let k = 0; k < arrows; k++) {
      const a = cam.depth(-3.3 + k * (5.8 / arrows)), b = a + 1.15;
      if (a < 1.2) continue;
      g.globalAlpha = 0.4 + 0.6 * Math.sin(time * speed - k * 1.1);
      g.beginPath(); g.moveTo(cam.sx(0, b), cam.sy(0, b)); g.lineTo(cam.sx(-1.35, a), cam.sy(0, a)); g.lineTo(cam.sx(1.35, a), cam.sy(0, a)); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }

  // Lv 3+: 사이드 발광 네온 레일
  if (lv >= 3) {
    const railCol = lv >= 9 ? '#ff7aff' : lv >= 6 ? '#ffd23f' : '#3ad6ff';
    g.strokeStyle = railCol; g.lineWidth = 2.5 + lv * 0.35;
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(cam.sx(side * TRACK_HALF * 0.96, d0), cam.sy(0.06, d0));
      g.lineTo(cam.sx(side * TRACK_HALF * 0.96, db), cam.sy(0.06, db)); g.stroke();
    }
  }

  // Lv 6+: 바닥 부스터 배기구 + 상승 스파크
  if (lv >= 6) {
    const dVent = cam.depth(-2.1);
    if (dVent > 1.2) {
      const sv = cam.scale(dVent), vx = cam.sx(0, dVent), vy = cam.sy(0.04, dVent);
      safeRadialGlow(g, vx, vy, sv * (1.2 + lv * 0.12), lv >= 9 ? 'rgba(140,240,255,0.65)' : 'rgba(255,190,60,0.6)', 'rgba(0,0,0,0)');
      g.fillStyle = lv >= 9 ? '#7cf0ff' : '#ffd23f';
      for (let i = 0; i < 4 + (lv - 6); i++) {
        const ph = (time * 1.6 + i * 0.27) % 1;
        const sx = vx + Math.sin(i * 4.7) * sv * 1.3;
        g.globalAlpha = 1 - ph;
        g.fillRect(sx - 2, vy - ph * sv * 2.8, 4, 4);
      }
      g.globalAlpha = 1;
    }
  }

  // Lv 10: 중앙 코스믹 스타 문양
  if (lv >= 10) {
    const dc = cam.depth(-0.4), sc = cam.scale(dc);
    if (dc > 1.2) {
      const cx = cam.sx(0, dc), cy = cam.sy(0.06, dc);
      safeRadialGlow(g, cx, cy, sc * 2.2, 'rgba(255,245,140,0.75)', 'rgba(255,245,140,0)');
      g.fillStyle = '#fff8c2';
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = time * 1.4 + (i * Math.PI) / 4;
        const rr2 = (i % 2 === 0 ? 1.05 : 0.42) * sc;
        if (i === 0) g.moveTo(cx + Math.cos(ang) * rr2, cy + Math.sin(ang) * rr2 * 0.45);
        else g.lineTo(cx + Math.cos(ang) * rr2, cy + Math.sin(ang) * rr2 * 0.45);
      }
      g.closePath(); g.fill();
    }
  }

  // 게이트 기둥 (Lv 0~3: 1쌍, Lv 4+: 앞뒤 2쌍 발사 회랑)
  const gateZs = lv >= 4 ? [-1.6, 0.8] : [-0.8];
  for (const gz of gateZs) {
    const d = cam.depth(gz);
    if (d < 1.2) continue;
    const s = cam.scale(d);
    const ph = s * (1.8 + Math.min(lv, 14) * 0.16);
    for (const side of [-1, 1]) {
      const x = cam.sx(side * (TRACK_HALF + 0.45), d), y = cam.sy(0, d);
      g.fillStyle = lv === 0 ? '#8a5a2b' : lv >= 5 ? '#ffd23f' : '#e8324a';
      g.fillRect(x - s * 0.14, y - ph, s * 0.28, ph);
      g.fillStyle = lv >= 8 ? '#7cf0ff' : '#fff';
      g.fillRect(x - s * 0.14, y - ph * 0.72, s * 0.28, s * 0.26);

      if (lv >= 3) { // 빛나는 에너지 오브
        const orbC = lv >= 9 ? '#ff5ea8' : lv >= 5 ? '#ffe14d' : '#3ad6ff';
        safeRadialGlow(g, x, y - ph - s * 0.15, s * 0.9, orbC, 'rgba(0,0,0,0)');
        g.fillStyle = orbC; g.beginPath(); g.arc(x, y - ph, s * 0.27, 0, TAU); g.fill();
      }
      if (lv >= 5 && gz === gateZs[0]) { // Lv 5+: 챔프 페넌트 깃발
        const wv = Math.sin(time * 8 + side) * s * 0.18;
        g.fillStyle = lv >= 9 ? '#8a3ffc' : '#ff4d6d';
        g.beginPath(); g.moveTo(x, y - ph * 0.88); g.lineTo(x + side * s * 1.05, y - ph * 0.76 + wv); g.lineTo(x, y - ph * 0.6); g.closePath(); g.fill();
      }
      if (lv >= 7 && gz === gateZs[0]) { // Lv 7+: 측면 부스터 포드 & 불꽃
        const podX = x + side * s * 0.55, podY = y - s * 0.55;
        g.fillStyle = '#2d3566'; roundRect(g, podX - s * 0.28, podY - s * 0.45, s * 0.56, s * 0.9, s * 0.16); g.fill();
        const fLen = s * (0.55 + 0.2 * Math.sin(time * 24 + side));
        g.fillStyle = lv >= 9 ? '#7cf0ff' : '#ff9a3c';
        g.beginPath(); g.moveTo(podX - s * 0.15, podY + s * 0.42); g.lineTo(podX, podY + s * 0.42 + fLen); g.lineTo(podX + s * 0.15, podY + s * 0.42); g.closePath(); g.fill();
      }
    }

    // Lv 8+: 상공 홀로그램 게이트 아치 (Lv 9 이중 / Lv 10 무지개 오로라)
    if (lv >= 8) {
      const lx = cam.sx(-(TRACK_HALF + 0.45), d), rx = cam.sx(TRACK_HALF + 0.45, d);
      const topY = cam.sy(0, d) - ph;
      const arches = lv >= 10 ? ['#ffd23f', '#7cf0ff', '#ff5ea8'] : lv >= 9 ? ['#ff5ea8', '#ffd23f'] : ['#7cf0ff'];
      arches.forEach((col, idx) => {
        g.save();
        g.globalAlpha = 0.55 + 0.3 * Math.sin(time * 6 - idx);
        g.strokeStyle = col;
        g.lineWidth = Math.max(2, s * (0.16 - idx * 0.03));
        g.beginPath(); g.moveTo(lx, topY); g.quadraticCurveTo((lx + rx) / 2, topY - s * (1.35 + idx * 0.45), rx, topY); g.stroke();
        g.restore();
      });
    }
  }
}

function drawPowerGauge(g, w, h, c) {
  const bw = Math.min(w * 0.8, 360), bx = (w - bw) / 2, by = h * 0.07, bh = Math.max(18, h * 0.06);
  g.fillStyle = 'rgba(0,0,0,0.4)'; roundRect(g, bx - 4, by - 4, bw + 8, bh + 8, 12); g.fill();
  const t = Math.max(0, Math.min(1, fin(c.timeLeft) / Math.max(0.001, c.total)));
  g.fillStyle = t > 0.3 ? '#45d483' : '#ff6b6b'; roundRect(g, bx, by, bw * t, bh, 8); g.fill();
  g.fillStyle = '#fff'; g.font = `bold ${Math.round(bh * 0.7)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`⏱ ${Math.ceil(fin(c.timeLeft))}s`, w / 2, by + bh / 2);
  const p = fin(c.points);
  g.font = `bold ${Math.round(Math.max(22, w / 11))}px sans-serif`;
  g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 4;
  const txt = `💥 파워 ${p.toFixed(1)}`;
  g.strokeText(txt, w / 2, by + bh + 34); g.fillText(txt, w / 2, by + bh + 34);
  if (c.combo >= 3) { g.font = `bold ${Math.round(Math.max(16, w / 18))}px sans-serif`; g.fillStyle = '#ffd23f'; g.fillText(`🔥 ${c.combo}연속!`, w / 2, by + bh + 66); }
}

function drawMashGauge(g, w, h, m, time = 0) {
  const prep = Math.max(0, fin(m.prep));
  if (prep > 0) {
    const sec = Math.max(1, Math.ceil(prep));
    const frac = 1 - (prep - Math.floor(prep));
    const pulse = 1 + Math.sin(frac * Math.PI) * 0.12;
    g.save();
    g.fillStyle = 'rgba(12,8,34,0.62)';
    g.fillRect(0, 0, w, Math.round(h * 0.44));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffe27a';
    g.font = `bold ${Math.round(Math.max(14, w / 22))}px sans-serif`;
    g.fillText('📢 충전 완료! 곧 터치 연타가 시작돼요!', w / 2, h * 0.085);
    g.fillStyle = '#ffffff';
    g.font = `bold ${Math.round(Math.max(12, w / 26))}px sans-serif`;
    g.fillText('👇 아래 버튼을 누를 손가락 준비!', w / 2, h * 0.155);

    const cx = w / 2, cy = h * 0.30, cr = Math.max(24, Math.min(w, h) * 0.095);
    safeRadialGlow(g, cx, cy, cr * 1.9, 'rgba(255,190,60,0.45)', 'rgba(255,190,60,0)');
    g.fillStyle = 'rgba(27,19,64,0.88)';
    g.beginPath(); g.arc(cx, cy, cr, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = Math.max(3, cr * 0.15);
    g.beginPath(); g.arc(cx, cy, cr, 0, TAU); g.stroke();
    g.strokeStyle = '#ffd23f'; g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, cr, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(prep / Math.max(1, MASH_PREP_SEC), 0, 1));
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = '#ffd23f';
    g.font = `900 ${Math.round(cr * 1.2 * pulse)}px sans-serif`;
    g.fillText(String(sec), cx, cy + 2);
    g.restore();
    return;
  }

  const bw = w * 0.78, bh = Math.max(16, h * 0.07), bx = (w - bw) / 2, by = h * 0.2;
  const k = Math.min(1, Math.max(0, fin(m.taps) / MASH_CAP));
  g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(0, Math.max(0, by - h * 0.12), w, h * 0.3);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.font = `bold ${Math.round(Math.max(16, w / 15))}px sans-serif`;
  g.fillText(m.done ? `🔥 연타 ${m.taps}번! 속도 ×${fin(m.mult, 1).toFixed(2)}` : '🔥 지금 마구 연타! 👆👆👆', w / 2, by - h * 0.05);
  g.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(g, bx, by, bw, bh, bh / 2); g.fill();
  if (k > 0) { g.fillStyle = k >= 1 ? '#ffd23f' : '#ff9a3c'; roundRect(g, bx, by, Math.max(bh, bw * k), bh, bh / 2); g.fill(); }
  g.font = `bold ${Math.round(Math.max(12, w / 26))}px sans-serif`; g.fillStyle = '#fff';
  g.fillText(`${m.taps}번 · ${Math.max(0, MASH_SEC - fin(m.t)).toFixed(1)}초`, w / 2, by + bh + h * 0.045);
}

// 등급별 물리 천 망토 팔레트·실루엣·버클 스타일
export const CAPE_STYLE = {
  cloth: {
    grad: ['#f2444e', '#d41e2e', '#8f101e'],
    foldDark: 'rgba(110,12,24,0.52)',
    foldLight: 'rgba(255,150,155,0.42)',
    trim: '#ffd25a',
    outline: '#1b1340',
    clasp: 'round',
    claspFill: '#ffd25a',
    claspGem: '#fff8d6',
    hem: 'cloth',
    glow: null,
  },
  silk: {
    grad: ['#56b0ff', '#1d64e8', '#0f358f'],
    foldDark: 'rgba(10,32,96,0.5)',
    foldLight: 'rgba(210,238,255,0.58)',
    trim: '#ffd24a',
    outline: '#1b1340',
    clasp: 'brooch',
    claspFill: '#ffd24a',
    claspGem: '#56b0ff',
    hem: 'silk',
    glow: null,
  },
  wind: {
    grad: ['#76f5be', '#1cb87a', '#0c6b4f'],
    foldDark: 'rgba(9,78,56,0.48)',
    foldLight: 'rgba(232,255,246,0.62)',
    trim: '#e4fff5',
    outline: '#142b2e',
    clasp: 'wing',
    claspFill: '#e8f7ff',
    claspGem: '#76f5be',
    hem: 'wind',
    glow: 'rgba(118,245,190,0.42)',
  },
  phoenix: {
    grad: ['#c9182b', '#ff5e1a', '#ffd94a'],
    foldDark: 'rgba(138,16,24,0.46)',
    foldLight: 'rgba(255,244,160,0.66)',
    trim: '#ffe86b',
    outline: '#240c1a',
    clasp: 'brooch',
    claspFill: '#ffd23f',
    claspGem: '#ff2a3c',
    hem: 'phoenix',
    glow: 'rgba(255,155,40,0.55)',
  },
  cosmic: {
    grad: ['#22145e', '#6228d4', '#26c6f7'],
    foldDark: 'rgba(18,10,54,0.55)',
    foldLight: 'rgba(255,136,225,0.48)',
    trim: '#7cf0ff',
    outline: '#120933',
    clasp: 'diamond',
    claspFill: '#7cf0ff',
    claspGem: '#ffffff',
    hem: 'cosmic',
    glow: 'rgba(138,63,252,0.58)',
  },
};

// 캐릭터 6종 × 4모션 자세 분석 앵커:
// nx, ny: 목 뒤 중앙(-0.5..+0.5), sw: 양 어깨 버클 폭(iw 비율), len: 천 길이(ih 비율),
// deg: 척추 방향(시계방향 도, 0=아래), flare: 하단 퍼짐 배율, curl: 회전/기류 휘어짐
export const CAPE_FIT = {
  penguin: {
    idle: { nx: -0.01, ny: -0.05, sw: 0.27, len: 0.45, deg:    0, flare: 1.78, curl:  0.00 },
    fly:  { nx:  0.00, ny: -0.21, sw: 0.44, len: 0.47, deg:    0, flare: 2.08, curl:  0.00 },
    spin: { nx: -0.11, ny: -0.03, sw: 0.23, len: 0.38, deg: -138, flare: 1.65, curl:  0.34 },
    land: { nx: -0.08, ny: -0.10, sw: 0.25, len: 0.43, deg:  -13, flare: 1.82, curl:  0.00 },
  },
  cat: {
    idle: { nx: -0.04, ny: -0.03, sw: 0.21, len: 0.40, deg:    0, flare: 1.88, curl:  0.00 },
    fly:  { nx:  0.04, ny: -0.11, sw: 0.09, len: 0.42, deg:   18, flare: 2.80, curl: -0.60 },
    spin: { nx: -0.06, ny:  0.07, sw: 0.18, len: 0.21, deg:  -51, flare: 2.80, curl:  0.60 },
    land: { nx: -0.09, ny: -0.06, sw: 0.21, len: 0.34, deg:  -13, flare: 2.80, curl:  0.00 },
  },
  bunny: {
    idle: { nx:  0.00, ny:  0.15, sw: 0.17, len: 0.32, deg:    0, flare: 1.92, curl:  0.00 },
    fly:  { nx:  0.01, ny:  0.03, sw: 0.17, len: 0.23, deg:    5, flare: 2.15, curl: -0.60 },
    spin: { nx:  0.05, ny: -0.09, sw: 0.25, len: 0.43, deg:  -58, flare: 1.55, curl: -0.34 },
    land: { nx: -0.02, ny:  0.10, sw: 0.18, len: 0.29, deg:   -6, flare: 2.55, curl:  0.00 },
  },
  fox: {
    idle: { nx:  0.09, ny:  0.03, sw: 0.17, len: 0.35, deg:   14, flare: 1.88, curl: -0.52 },
    fly:  { nx:  0.06, ny:  0.02, sw: 0.10, len: 0.27, deg:   34, flare: 2.25, curl: -0.60 },
    spin: { nx: -0.04, ny:  0.00, sw: 0.11, len: 0.22, deg:  -65, flare: 1.60, curl:  0.60 },
    land: { nx: -0.03, ny:  0.02, sw: 0.18, len: 0.37, deg:   -8, flare: 2.00, curl:  0.00 },
  },
  bear: {
    idle: { nx:  0.00, ny: -0.16, sw: 0.25, len: 0.43, deg:    0, flare: 1.78, curl:  0.00 },
    fly:  { nx: -0.01, ny: -0.07, sw: 0.13, len: 0.31, deg:   20, flare: 1.85, curl: -0.60 },
    spin: { nx:  0.10, ny: -0.08, sw: 0.22, len: 0.37, deg: -135, flare: 1.60, curl:  0.34 },
    land: { nx:  0.00, ny: -0.08, sw: 0.24, len: 0.39, deg:    0, flare: 1.82, curl:  0.00 },
  },
  dragon: {
    idle: { nx:  0.00, ny: -0.17, sw: 0.17, len: 0.41, deg:    0, flare: 1.82, curl:  0.00 },
    fly:  { nx:  0.00, ny: -0.08, sw: 0.16, len: 0.29, deg:  -16, flare: 2.15, curl:  0.60 },
    spin: { nx: -0.07, ny:  0.08, sw: 0.16, len: 0.33, deg:  -74, flare: 1.60, curl:  0.60 },
    land: { nx:  0.00, ny: -0.03, sw: 0.17, len: 0.35, deg:    0, flare: 1.82, curl:  0.00 },
  },
  unicorn: {
    idle: { nx:  0.00, ny: -0.04, sw: 0.20, len: 0.38, deg:    0, flare: 1.85, curl:  0.00 },
    fly:  { nx:  0.08, ny: -0.07, sw: 0.16, len: 0.36, deg:   46, flare: 2.15, curl: -0.35 },
    spin: { nx: -0.04, ny: -0.04, sw: 0.18, len: 0.30, deg: -115, flare: 1.65, curl:  0.40 },
    land: { nx:  0.00, ny: -0.04, sw: 0.20, len: 0.36, deg:    0, flare: 1.85, curl:  0.00 },
  },
  griffin: {
    idle: { nx:  0.00, ny: -0.08, sw: 0.17, len: 0.36, deg:    0, flare: 1.82, curl:  0.00 },
    fly:  { nx:  0.06, ny: -0.06, sw: 0.15, len: 0.34, deg:   42, flare: 2.10, curl: -0.35 },
    spin: { nx: -0.04, ny:  0.02, sw: 0.16, len: 0.30, deg:  -90, flare: 1.60, curl:  0.40 },
    land: { nx:  0.00, ny: -0.07, sw: 0.17, len: 0.34, deg:    0, flare: 1.82, curl:  0.00 },
  },
  phoenix: {
    idle: { nx:  0.00, ny: -0.08, sw: 0.16, len: 0.36, deg:    0, flare: 1.82, curl:  0.00 },
    fly:  { nx:  0.07, ny: -0.06, sw: 0.15, len: 0.34, deg:   44, flare: 2.10, curl: -0.35 },
    spin: { nx: -0.03, ny:  0.02, sw: 0.15, len: 0.28, deg: -110, flare: 1.60, curl:  0.40 },
    land: { nx:  0.00, ny: -0.08, sw: 0.16, len: 0.34, deg:    0, flare: 1.82, curl:  0.00 },
  },
  starlord: {
    idle: { nx:  0.00, ny: -0.10, sw: 0.16, len: 0.38, deg:    0, flare: 1.85, curl:  0.00 },
    fly:  { nx: -0.04, ny: -0.07, sw: 0.15, len: 0.32, deg:  -34, flare: 2.15, curl:  0.45 },
    spin: { nx: -0.05, ny:  0.05, sw: 0.16, len: 0.31, deg:  -80, flare: 1.60, curl:  0.45 },
    land: { nx:  0.00, ny: -0.08, sw: 0.16, len: 0.35, deg:    0, flare: 1.85, curl:  0.00 },
  },
};

function drawStar4(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r * 0.32, y - r * 0.32);
  g.lineTo(x + r, y);
  g.lineTo(x + r * 0.32, y + r * 0.32);
  g.lineTo(x, y + r);
  g.lineTo(x - r * 0.32, y + r * 0.32);
  g.lineTo(x - r, y);
  g.lineTo(x - r * 0.32, y - r * 0.32);
  g.closePath();
  g.fill();
}

function traceCapePath(g, L, R, hem, time, lenPx, inFlight) {
  const N = L.length - 1;
  g.beginPath();
  g.moveTo(L[0][0], L[0][1]);
  g.quadraticCurveTo(0, lenPx * 0.04, R[0][0], R[0][1]);
  for (let i = 1; i <= N; i++) g.lineTo(R[i][0], R[i][1]);

  // 등급별 하단 실루엣 (R[N] -> L[N])
  const rx = R[N][0], ry = R[N][1], lx = L[N][0], ly = L[N][1];
  const mx = (rx + lx) * 0.5, my = (ry + ly) * 0.5;
  const span = Math.hypot(rx - lx, ry - ly);
  const amp = inFlight ? 1 : 0.45;
  if (hem === 'wind') {
    // 바람 망토: 중앙 V-노치 + 양쪽 깃털 제비꼬리
    const notch = lenPx * 0.2;
    const tip = lenPx * 0.12 * amp;
    g.lineTo(rx - (rx - mx) * 0.22, ry + tip);
    g.quadraticCurveTo(mx + (rx - mx) * 0.22, my - notch * 0.3, mx, my - notch);
    g.quadraticCurveTo(mx - (mx - lx) * 0.22, my - notch * 0.3, lx + (mx - lx) * 0.22, ly + tip);
    g.lineTo(lx, ly);
  } else if (hem === 'phoenix') {
    // 불꽃 망토: 일렁이는 5갈래 화염 혀
    const tips = 5;
    for (let k = 1; k <= tips; k++) {
      const f0 = (k - 0.5) / tips, f1 = k / tips;
      const flicker = (0.09 + 0.09 * Math.sin(time * (inFlight ? 22 : 9) + k * 2.1)) * lenPx;
      const vx = rx + (lx - rx) * f0, vy = ry + (ly - ry) * f0 + flicker * (k === 3 ? 1.55 : 1);
      const nx = rx + (lx - rx) * f1, ny = ry + (ly - ry) * f1 - (k < tips ? lenPx * 0.08 : 0);
      g.lineTo(vx, vy);
      g.lineTo(nx, ny);
    }
  } else if (hem === 'cosmic') {
    // 전설 망토: 중앙이 길게 뻗는 로열 스타 테일
    g.quadraticCurveTo(mx + (rx - mx) * 0.45, my - lenPx * 0.04, mx, my + lenPx * (0.16 + 0.04 * amp));
    g.quadraticCurveTo(mx - (mx - lx) * 0.45, my - lenPx * 0.04, lx, ly);
  } else if (hem === 'silk') {
    // 비단 망토: 우아한 2단 스캘럽 물결
    g.quadraticCurveTo(mx + (rx - mx) * 0.5, my + lenPx * 0.07, mx, my + lenPx * 0.09);
    g.quadraticCurveTo(mx - (mx - lx) * 0.5, my + lenPx * 0.07, lx, ly);
  } else {
    // 무명 망토: 자연스러운 부드러운 주름 곡선
    const w1 = Math.sin(time * 8) * span * 0.04;
    g.quadraticCurveTo(mx + (rx - mx) * 0.45, my + lenPx * 0.06 + w1, mx, my + lenPx * 0.03);
    g.quadraticCurveTo(mx - (mx - lx) * 0.45, my + lenPx * 0.06 - w1, lx, ly);
  }

  for (let i = N - 1; i >= 0; i--) g.lineTo(L[i][0], L[i][1]);
  g.closePath();
}

export const CAPE_FIT_KEY = 'gimkit-energy:launch:cape-fit:v2';
let _fitOverrides = null;
export function refreshCapeFitOverrides(storage = globalThis.localStorage) {
  _fitOverrides = null;
  try {
    const raw = storage && storage.getItem(CAPE_FIT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') _fitOverrides = parsed;
    }
  } catch { _fitOverrides = null; }
  return _fitOverrides;
}
refreshCapeFitOverrides();

export function resolveCapeFit(aid, pose, overrideMap = _fitOverrides) {
  const base = (CAPE_FIT[aid] && CAPE_FIT[aid][pose]) || CAPE_FIT.penguin.idle;
  const ov = overrideMap && overrideMap[aid] && overrideMap[aid][pose];
  if (!ov || typeof ov !== 'object') return base;
  const pick = (k, lo, hi) => (Number.isFinite(Number(ov[k])) ? clamp(Number(ov[k]), lo, hi) : base[k]);
  return {
    nx: pick('nx', -0.45, 0.45),
    ny: pick('ny', -0.45, 0.45),
    sw: pick('sw', 0.06, 0.55),
    len: pick('len', 0.12, 0.8),
    deg: pick('deg', -180, 180),
    flare: pick('flare', 1.0, 3.0),
    curl: pick('curl', -0.8, 0.8),
  };
}

// 상위 신비한 생물(용·유니콘·그리핀·피닉스·우주룡) 고유 화려한 오라 & 파티클 이펙트
function drawAnimalFx(g, kind, sz, time, inFlight, burning) {
  const pulse = 1 + Math.sin(time * (inFlight ? 10 : 4)) * 0.08;
  const r = sz * (burning ? 0.92 : 0.78) * pulse;
  g.save();
  if (kind === 'emerald') {
    safeRadialGlow(g, 0, 0, r * 1.1, 'rgba(72,245,150,0.42)', 'rgba(0,0,0,0)');
    g.strokeStyle = 'rgba(130,255,180,0.55)'; g.lineWidth = Math.max(1.5, sz * 0.025);
    g.beginPath(); g.arc(0, 0, r * 0.78, time * 2, time * 2 + Math.PI * 1.3); g.stroke();
  } else if (kind === 'rainbow') {
    const cols = ['#ff5ea8', '#ff9a3c', '#ffe14d', '#6ef2b8', '#4ce8ff', '#b57aff'];
    safeRadialGlow(g, 0, 0, r * 1.2, 'rgba(255,210,255,0.48)', 'rgba(0,0,0,0)');
    for (let i = 0; i < cols.length; i++) {
      const a = time * (inFlight ? 5.5 : 2.5) + (i * TAU) / cols.length;
      const sx = Math.cos(a) * r * 0.85, sy = Math.sin(a) * r * 0.72;
      drawStar4(g, sx, sy, Math.max(3, sz * 0.085), cols[i]);
    }
  } else if (kind === 'feather') {
    safeRadialGlow(g, 0, 0, r * 1.25, 'rgba(255,220,90,0.55)', 'rgba(0,0,0,0)');
    g.strokeStyle = 'rgba(255,234,130,0.75)'; g.lineWidth = Math.max(1.8, sz * 0.028);
    g.beginPath(); g.arc(0, 0, r * 0.82, -time * 2.4, -time * 2.4 + Math.PI * 1.5); g.stroke();
    g.fillStyle = '#ffe570';
    for (let i = 0; i < 6; i++) {
      const a = time * 3.2 + i * 1.05;
      g.save();
      g.translate(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.76);
      g.rotate(a + 0.6);
      g.beginPath(); g.ellipse(0, 0, sz * 0.09, sz * 0.032, 0, 0, TAU); g.fill();
      g.restore();
    }
  } else if (kind === 'flame') {
    safeRadialGlow(g, 0, 0, r * 1.35, 'rgba(255,120,30,0.65)', 'rgba(255,60,10,0)');
    for (let i = 0; i < 8; i++) {
      const a = time * (inFlight ? 7 : 3.5) + (i * TAU) / 8;
      const rr2 = r * (0.76 + 0.16 * Math.sin(time * 9 + i));
      g.fillStyle = i % 2 ? '#ffe66d' : '#ff5a1f';
      g.beginPath(); g.arc(Math.cos(a) * rr2, Math.sin(a) * rr2 * 0.82, Math.max(2.5, sz * 0.065), 0, TAU); g.fill();
    }
  } else if (kind === 'galaxy') {
    safeRadialGlow(g, 0, 0, r * 1.45, 'rgba(138,63,252,0.65)', 'rgba(30,200,255,0)');
    g.strokeStyle = 'rgba(124,240,255,0.78)'; g.lineWidth = Math.max(2, sz * 0.03);
    g.beginPath(); g.ellipse(0, 0, r * 0.96, r * 0.42, time * 1.4, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,122,217,0.68)';
    g.beginPath(); g.ellipse(0, 0, r * 0.88, r * 0.38, -time * 1.1, 0, TAU); g.stroke();
    for (let i = 0; i < 7; i++) {
      const a = time * 3.8 + (i * TAU) / 7;
      drawStar4(g, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.78, Math.max(3, sz * 0.09), i % 2 ? '#7cf0ff' : '#fff7b8');
    }
  }
  g.restore();
}

// 로켓 5종 실시간 캔버스 장비 & 추진 불꽃 렌더링
function drawRocketGear(g, s, capeId, inFlight, time, burning) {
  const fl = s * (burning ? 0.62 : inFlight ? 0.36 : 0.14) * (0.86 + 0.26 * Math.sin(time * 36));
  const bw = s * 0.34, bh = s * 0.36;
  const jet = (x, y, w, len, c1, c2) => {
    if (len < 2) return;
    g.fillStyle = c1;
    g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y + len * 1.2, x + w, y); g.closePath(); g.fill();
    g.fillStyle = c2;
    g.beginPath(); g.moveTo(x - w * 0.5, y); g.quadraticCurveTo(x, y + len * 0.72, x + w * 0.5, y); g.closePath(); g.fill();
  };
  g.save();
  g.translate(0, s * 0.06);
  g.strokeStyle = '#1b1340';
  g.lineWidth = Math.max(1.5, s * 0.026);
  if (capeId === 'firework') {
    for (const side of [-1, 1]) {
      const rx = side * bw * 0.45;
      jet(rx, bh * 0.5, bw * 0.22, fl, '#ff7a1a', '#fff07c');
      g.fillStyle = '#e01e37'; g.fillRect(rx - bw * 0.2, -bh * 0.35, bw * 0.4, bh * 0.85); g.strokeRect(rx - bw * 0.2, -bh * 0.35, bw * 0.4, bh * 0.85);
      g.fillStyle = '#ffe76b';
      g.beginPath(); g.moveTo(rx, -bh * 0.72); g.lineTo(rx - bw * 0.26, -bh * 0.32); g.lineTo(rx + bw * 0.26, -bh * 0.32); g.closePath(); g.fill(); g.stroke();
    }
  } else if (capeId === 'steam') {
    for (const side of [-1, 1]) {
      const rx = side * bw * 0.48;
      if (inFlight) {
        g.fillStyle = 'rgba(235,245,255,0.72)';
        g.beginPath(); g.arc(rx + Math.sin(time * 18 + side) * s * 0.05, bh * 0.65 + fl * 0.7, bw * 0.28, 0, TAU); g.fill();
      }
      jet(rx, bh * 0.48, bw * 0.2, fl * 0.9, '#ff6a1a', '#ffe76b');
      g.fillStyle = '#d49338'; roundRect(g, rx - bw * 0.24, -bh * 0.42, bw * 0.48, bh * 0.9, bw * 0.2); g.fill(); g.stroke();
    }
    g.fillStyle = '#fff7d6'; g.beginPath(); g.arc(0, 0, bw * 0.24, 0, TAU); g.fill(); g.stroke();
  } else if (capeId === 'turbo') {
    safeRadialGlow(g, 0, bh * 0.6, s * 0.55, 'rgba(60,210,255,0.52)', 'rgba(0,0,0,0)');
    for (const side of [-1, 1]) {
      const rx = side * bw * 0.52;
      jet(rx, bh * 0.48, bw * 0.24, fl * 1.15, '#1d6eff', '#a8ffff');
      g.fillStyle = '#2276e8'; roundRect(g, rx - bw * 0.24, -bh * 0.5, bw * 0.48, bh * 0.98, bw * 0.22); g.fill(); g.stroke();
      g.fillStyle = '#ff4757'; g.fillRect(rx - bw * 0.23, -bh * 0.2, bw * 0.46, bh * 0.14);
    }
  } else if (capeId === 'plasma') {
    safeRadialGlow(g, 0, bh * 0.2, s * 0.75, 'rgba(90,235,255,0.62)', 'rgba(92,45,232,0)');
    jet(0, bh * 0.42, bw * 0.34, fl * 1.25, '#5c2de8', '#b8ffff');
    g.fillStyle = '#231c54';
    g.beginPath(); g.moveTo(-bw * 0.62, -bh * 0.35); g.lineTo(bw * 0.62, -bh * 0.35); g.lineTo(bw * 0.78, bh * 0.08); g.lineTo(bw * 0.52, bh * 0.45); g.lineTo(-bw * 0.52, bh * 0.45); g.lineTo(-bw * 0.78, bh * 0.08); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#4ce8ff';
    g.beginPath(); g.moveTo(0, -bh * 0.28); g.lineTo(bw * 0.36, bh * 0.06); g.lineTo(0, bh * 0.38); g.lineTo(-bw * 0.36, bh * 0.06); g.closePath(); g.fill(); g.stroke();
    if (inFlight) {
      g.strokeStyle = '#b8ffff'; g.lineWidth = Math.max(1.4, s * 0.022);
      for (const side of [-1, 1]) {
        const zig = Math.sin(time * 40 + side) * bw * 0.18;
        g.beginPath(); g.moveTo(side * bw * 0.5, bh * 0.4); g.lineTo(side * bw * 0.7 + zig, bh * 0.7 + fl * 0.4); g.lineTo(side * bw * 0.4 - zig, bh * 0.9 + fl * 0.8); g.stroke();
      }
    }
  } else { // starship
    safeRadialGlow(g, 0, bh * 0.3, s * 0.9, 'rgba(255,110,215,0.65)', 'rgba(124,58,237,0)');
    jet(-bw * 0.55, bh * 0.45, bw * 0.22, fl * 1.15, '#7c3aed', '#fff6b8');
    jet(bw * 0.55, bh * 0.45, bw * 0.22, fl * 1.15, '#7c3aed', '#fff6b8');
    jet(0, bh * 0.48, bw * 0.32, fl * 1.4, '#ff6ad5', '#ffffff');
    if (inFlight) {
      g.strokeStyle = '#7cf0ff'; g.lineWidth = Math.max(1.5, s * 0.024);
      g.beginPath(); g.ellipse(0, bh * 0.68 + fl * 0.45, bw * 0.72, bw * 0.2, 0, 0, TAU); g.stroke();
    }
    g.fillStyle = '#ffd23f';
    g.beginPath(); g.moveTo(-bw * 0.45, -bh * 0.1); g.lineTo(-bw * 1.1, bh * 0.42); g.lineTo(-bw * 0.45, bh * 0.36); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(bw * 0.45, -bh * 0.1); g.lineTo(bw * 1.1, bh * 0.42); g.lineTo(bw * 0.45, bh * 0.36); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#dce6ff'; roundRect(g, -bw * 0.46, -bh * 0.55, bw * 0.92, bh * 1.02, bw * 0.32); g.fill(); g.stroke();
    g.fillStyle = '#4ce8ff'; g.beginPath(); g.arc(0, -bh * 0.12, bw * 0.22, 0, TAU); g.fill(); g.stroke();
  }
  g.restore();
}

// 차원 워프 엔진 4종 실시간 캔버스 장비 & 특수 이펙트 렌더링
function drawWarpGear(g, s, capeId, inFlight, time, burning) {
  const rad = s * (burning ? 0.33 : inFlight ? 0.28 : 0.24);
  g.save();
  g.translate(0, s * 0.04);
  if (capeId === 'portal') {
    safeRadialGlow(g, 0, 0, rad * 1.65, 'rgba(76,232,255,0.68)', 'rgba(78,36,214,0)');
    g.strokeStyle = '#4ce8ff'; g.lineWidth = Math.max(2.5, s * 0.052);
    g.beginPath(); g.arc(0, 0, rad * 0.78, 0, TAU); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.4, s * 0.022);
    g.beginPath(); g.arc(0, 0, rad * 0.52, time * 5, time * 5 + Math.PI * 1.25); g.stroke();
    for (let i = 0; i < 4; i++) {
      const a = time * 4 + (i * TAU) / 4;
      g.fillStyle = i % 2 ? '#ffe259' : '#7cf0ff';
      g.beginPath(); g.arc(Math.cos(a) * rad * 0.92, Math.sin(a) * rad * 0.92, Math.max(2.2, s * 0.045), 0, TAU); g.fill();
    }
  } else if (capeId === 'comet') {
    safeRadialGlow(g, 0, rad * 0.2, rad * 1.75, 'rgba(255,224,84,0.65)', 'rgba(76,232,255,0)');
    const tail = rad * (inFlight ? 1.85 : 0.95);
    const gr = g.createLinearGradient(0, -rad * 0.3, 0, tail);
    gr.addColorStop(0, '#fff6a8'); gr.addColorStop(0.5, '#4ce8ff'); gr.addColorStop(1, 'rgba(93,45,230,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(-rad * 0.45, 0); g.quadraticCurveTo(Math.sin(time * 16) * rad * 0.35, tail * 0.6, 0, tail); g.quadraticCurveTo(-Math.sin(time * 16) * rad * 0.35, tail * 0.6, rad * 0.45, 0); g.closePath(); g.fill();
    g.fillStyle = '#ffe054'; g.strokeStyle = '#1b1340'; g.lineWidth = Math.max(1.5, s * 0.025);
    g.beginPath(); g.arc(0, 0, rad * 0.46, 0, TAU); g.fill(); g.stroke();
    drawStar4(g, 0, 0, rad * 0.36, '#ffffff');
  } else if (capeId === 'blackhole') {
    safeRadialGlow(g, 0, 0, rad * 1.9, 'rgba(138,63,252,0.72)', 'rgba(255,94,168,0)');
    g.strokeStyle = '#ff6ad5'; g.lineWidth = Math.max(2.4, s * 0.046);
    g.beginPath(); g.ellipse(0, 0, rad * 1.18, rad * 0.36, -0.25 + Math.sin(time * 3) * 0.1, 0, TAU); g.stroke();
    g.fillStyle = '#080316'; g.strokeStyle = '#c58bff'; g.lineWidth = Math.max(1.6, s * 0.03);
    g.beginPath(); g.arc(0, 0, rad * 0.5, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#fff7b8'; g.lineWidth = Math.max(1.4, s * 0.022);
    g.beginPath(); g.ellipse(0, 0, rad * 0.88, rad * 0.24, -0.25, 0, Math.PI); g.stroke();
  } else { // galaxy: 은하수 아크 (빛나는 성좌 날개 + 왕관 코어)
    safeRadialGlow(g, 0, 0, rad * 2.1, 'rgba(124,240,255,0.72)', 'rgba(158,77,255,0)');
    const flap = Math.sin(time * (inFlight ? 14 : 4)) * 0.16;
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.rotate(flap);
      const wg = g.createLinearGradient(0, -rad * 0.6, rad * 1.6, rad * 0.8);
      wg.addColorStop(0, '#fff5a8'); wg.addColorStop(0.5, '#7cf0ff'); wg.addColorStop(1, '#9e4dff');
      g.fillStyle = wg; g.strokeStyle = '#1b1340'; g.lineWidth = Math.max(1.5, s * 0.025);
      g.beginPath();
      g.moveTo(rad * 0.15, -rad * 0.1);
      g.quadraticCurveTo(rad * 0.95, -rad * 0.95, rad * 1.65, -rad * 0.45);
      g.quadraticCurveTo(rad * 1.25, rad * 0.1, rad * 0.8, rad * 0.15);
      g.quadraticCurveTo(rad * 1.3, rad * 0.45, rad * 1.15, rad * 0.95);
      g.quadraticCurveTo(rad * 0.55, rad * 0.72, rad * 0.15, rad * 0.35);
      g.closePath(); g.fill(); g.stroke();
      drawStar4(g, rad * 0.92, -rad * 0.25, Math.max(2.4, s * 0.06), '#ffffff');
      g.restore();
    }
    g.fillStyle = '#ffe259'; g.strokeStyle = '#1b1340'; g.lineWidth = Math.max(1.5, s * 0.024);
    g.beginPath(); g.moveTo(0, -rad * 0.42); g.lineTo(rad * 0.28, 0); g.lineTo(0, rad * 0.55); g.lineTo(-rad * 0.28, 0); g.closePath(); g.fill(); g.stroke();
    drawStar4(g, 0, 0, rad * 0.24, '#ffffff');
  }
  g.restore();
}

// 등급별 실시간 비행 장비 (망토 5종 / 로켓 5종 / 차원 워프 엔진 4종)
export function drawCape(g, iw, ih, aid, flap, capeId, inFlight, pose = 'fly', time = 0, burning = false, customOff = null, fitOverride = null) {
  const gear = CAPES[capeId];
  const anc = fitOverride || resolveCapeFit(aid, pose);
  const s = Math.min(iw, ih);
  const cdx = customOff && Number.isFinite(customOff.dx) ? customOff.dx : 0;
  const cdy = customOff && Number.isFinite(customOff.dy) ? customOff.dy : 0;
  const rad = (anc.deg * Math.PI) / 180;
  const ox = cdx * Math.cos(rad) - cdy * Math.sin(rad);
  const oy = cdx * Math.sin(rad) + cdy * Math.cos(rad);

  if (gear && (gear.kind === 'rocket' || gear.kind === 'warp')) {
    g.save();
    g.translate((anc.nx + ox) * iw, (anc.ny + oy) * ih + ih * 0.1);
    g.rotate(rad);
    if (gear.kind === 'rocket') drawRocketGear(g, s, capeId, inFlight, time, burning);
    else drawWarpGear(g, s, capeId, inFlight, time, burning);
    g.restore();
    return;
  }

  const st = CAPE_STYLE[capeId] || CAPE_STYLE.cloth;
  const halfShoulder = Math.max(4, iw * anc.sw * 0.5);
  const lenPx = Math.max(10, ih * anc.len * (burning ? 1.16 : inFlight ? 1.08 : 1));
  const flare = anc.flare * (burning ? 1.12 : 1);
  const phase = inFlight ? time * (burning ? 24 : 15) : time * 3.8;
  const waveAmp = lenPx * (burning ? 0.22 : inFlight ? 0.16 : 0.065);
  const curl = anc.curl + (inFlight ? Math.sin(time * 2.6) * 0.08 : 0.03 * Math.sin(time * 1.9));

  // 다관절 천 메쉬(N=8) 계산: t=0 어깨 완전 고정 -> t=1 끝단으로 갈수록 진행파 증폭
  const N = 8;
  const L = [], R = [], C = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const amp = t * t;
    const primary = Math.sin(phase - t * 4.4);
    const secondary = Math.sin(phase * 1.72 - t * 7.6 + 1.1);
    const cx = (primary * 0.72 + secondary * 0.28) * waveAmp * amp + curl * lenPx * amp;
    const hw = halfShoulder * (1 + (flare - 1) * Math.pow(t, 0.84)) * (1 + 0.06 * Math.sin(phase * 1.25 - t * 5.0) * t);
    const cy = lenPx * t + Math.sin(phase * 1.1 - t * 4.8) * lenPx * 0.022 * t;
    L.push([cx - hw, cy]);
    R.push([cx + hw, cy]);
    C.push([cx, cy]);
  }
  const interp = (i, u) => [L[i][0] + (R[i][0] - L[i][0]) * u, L[i][1] + (R[i][1] - L[i][1]) * u];

  g.save();
  g.translate((anc.nx + ox) * iw, (anc.ny + oy) * ih);
  g.rotate(rad);

  // 1. 등급별 오라 글로우
  if (st.glow) {
    const glowR = lenPx * (burning ? 1.15 : 0.9);
    safeRadialGlow(g, C[4][0], C[4][1], glowR, st.glow, 'rgba(0,0,0,0)');
  }

  // 2. 캐릭터 등에 드리우는 부드러운 그림자
  g.save();
  g.translate(0, Math.max(1.5, s * 0.025));
  g.fillStyle = 'rgba(12,8,34,0.32)';
  traceCapePath(g, L, R, st.hem, time, lenPx, inFlight);
  g.fill();
  g.restore();

  // 3. 메인 천 그라데이션 채우기
  const grad = g.createLinearGradient(0, 0, C[N][0] * 0.4, lenPx * 1.08);
  grad.addColorStop(0, st.grad[0]);
  grad.addColorStop(0.55, st.grad[1]);
  grad.addColorStop(1, st.grad[2]);
  traceCapePath(g, L, R, st.hem, time, lenPx, inFlight);
  g.fillStyle = grad;
  g.fill();

  // 4. 동적 입체 주름(하이라이트 리본 + 어두운 골)
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const [x, y] = interp(i, 0.22);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  for (let i = N; i >= 0; i--) {
    const [x, y] = interp(i, 0.46);
    g.lineTo(x, y);
  }
  g.closePath();
  g.fillStyle = st.foldLight;
  g.fill();

  g.strokeStyle = st.foldDark;
  g.lineWidth = Math.max(1.1, s * 0.018);
  g.lineCap = 'round';
  for (const u of [0.32, 0.66]) {
    g.beginPath();
    for (let i = 1; i <= N - 1; i++) {
      const [x, y] = interp(i, u);
      if (i === 1) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }

  // 5. 등급별 디테일 문양 & 테두리 장식
  if (capeId === 'cloth') {
    g.strokeStyle = st.trim;
    g.lineWidth = Math.max(1.1, s * 0.018);
    if (g.setLineDash) g.setLineDash([Math.max(2, s * 0.03), Math.max(2, s * 0.025)]);
    g.beginPath();
    g.moveTo(L[N - 1][0], L[N - 1][1]);
    g.quadraticCurveTo(C[N - 1][0], C[N - 1][1] + lenPx * 0.04, R[N - 1][0], R[N - 1][1]);
    g.stroke();
    if (g.setLineDash) g.setLineDash([]);
  } else if (capeId === 'silk') {
    g.strokeStyle = st.trim;
    g.lineWidth = Math.max(1.6, s * 0.026);
    g.beginPath();
    g.moveTo(L[1][0], L[1][1]);
    for (let i = 2; i <= N; i++) g.lineTo(L[i][0], L[i][1]);
    g.quadraticCurveTo(C[N][0], C[N][1] + lenPx * 0.08, R[N][0], R[N][1]);
    for (let i = N - 1; i >= 1; i--) g.lineTo(R[i][0], R[i][1]);
    g.stroke();
  } else if (capeId === 'wind') {
    // 바람 깃털 테두리 + 흐르는 기류 리본 2줄
    g.strokeStyle = st.trim;
    g.lineWidth = Math.max(1.4, s * 0.022);
    g.beginPath();
    g.moveTo(L[N][0], L[N][1]); g.lineTo(C[N][0], C[N][1] - lenPx * 0.16); g.lineTo(R[N][0], R[N][1]);
    g.stroke();
    g.strokeStyle = 'rgba(228,255,245,0.75)';
    g.lineWidth = Math.max(1.2, s * 0.018);
    for (const side of [-1, 1]) {
      const tip = side < 0 ? L[N] : R[N];
      const swv = Math.sin(phase * 1.1 + side) * lenPx * 0.12;
      g.beginPath();
      g.moveTo(tip[0], tip[1]);
      g.quadraticCurveTo(tip[0] + swv, tip[1] + lenPx * 0.18, tip[0] - swv * 0.6, tip[1] + lenPx * (inFlight ? 0.36 : 0.16));
      g.stroke();
    }
  } else if (capeId === 'phoenix') {
    // 내부 황금 불꽃 심지 + 튀는 불티
    g.beginPath();
    for (let i = 2; i <= N; i++) {
      const [x, y] = interp(i, 0.3);
      if (i === 2) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.lineTo(C[N][0], C[N][1] + lenPx * 0.14);
    for (let i = N; i >= 2; i--) {
      const [x, y] = interp(i, 0.7);
      g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = 'rgba(255,242,140,0.52)';
    g.fill();
    for (let k = 0; k < (inFlight ? 5 : 2); k++) {
      const ph = (time * (inFlight ? 2.4 : 1.1) + k * 0.23) % 1;
      const [bx, by] = interp(N, 0.18 + k * 0.16);
      g.globalAlpha = Math.max(0, 1 - ph);
      g.fillStyle = k % 2 ? '#fff6a6' : '#ff9838';
      g.beginPath();
      g.arc(bx + Math.sin(time * 9 + k * 3) * lenPx * 0.06, by + ph * lenPx * 0.34, Math.max(1.3, s * 0.022 * (1 - ph * 0.5)), 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  } else if (capeId === 'cosmic') {
    // 전설 망토: 천과 함께 출렁이는 별자리 & 반짝이는 4각 별
    g.strokeStyle = st.trim;
    g.lineWidth = Math.max(1.5, s * 0.024);
    g.beginPath();
    g.moveTo(L[N][0], L[N][1]);
    g.quadraticCurveTo(C[N][0], C[N][1] + lenPx * 0.16, R[N][0], R[N][1]);
    g.stroke();
    const starPts = [[3, 0.34], [4, 0.66], [6, 0.42], [7, 0.64]];
    g.strokeStyle = 'rgba(124,240,255,0.45)';
    g.lineWidth = Math.max(0.8, s * 0.011);
    g.beginPath();
    starPts.forEach(([si, u], idx) => {
      const [x, y] = interp(si, u);
      if (idx === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.stroke();
    starPts.forEach(([si, u], idx) => {
      const [x, y] = interp(si, u);
      const tw = 0.72 + 0.38 * Math.sin(time * 7 + idx * 1.9);
      drawStar4(g, x, y, Math.max(2, s * 0.044 * tw), idx % 2 ? '#7cf0ff' : '#fff7b8');
    });
  }

  // 6. 깔끔한 만화 잉크 외곽선 (AI 캐릭터 스프라이트와 화풍 통일)
  traceCapePath(g, L, R, st.hem, time, lenPx, inFlight);
  g.strokeStyle = st.outline;
  g.lineWidth = Math.max(1.6, s * 0.026);
  g.lineJoin = 'round';
  g.stroke();

  // 7. 목덜미 칼라 밴드 + 양쪽 어깨 버클
  g.strokeStyle = st.trim;
  g.lineWidth = Math.max(1.8, s * 0.028);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(L[0][0], L[0][1]);
  g.quadraticCurveTo(0, lenPx * 0.045, R[0][0], R[0][1]);
  g.stroke();

  const cr = Math.max(2.4, s * 0.042);
  for (const side of [-1, 1]) {
    const bx = side * halfShoulder, by = 0;
    g.fillStyle = st.claspFill;
    g.strokeStyle = st.outline;
    g.lineWidth = Math.max(1.2, s * 0.018);
    if (st.clasp === 'diamond') {
      g.beginPath();
      g.moveTo(bx, by - cr * 1.25); g.lineTo(bx + cr, by); g.lineTo(bx, by + cr * 1.25); g.lineTo(bx - cr, by);
      g.closePath(); g.fill(); g.stroke();
    } else if (st.clasp === 'wing') {
      g.beginPath();
      g.moveTo(bx, by); g.lineTo(bx + side * cr * 1.6, by - cr * 0.6); g.lineTo(bx + side * cr * 0.5, by + cr * 0.8);
      g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.arc(bx, by, cr * 0.72, 0, TAU); g.fill(); g.stroke();
    } else {
      g.beginPath(); g.arc(bx, by, cr, 0, TAU); g.fill(); g.stroke();
    }
    g.fillStyle = st.claspGem;
    g.beginPath(); g.arc(bx, by, cr * 0.42, 0, TAU); g.fill();
  }
  g.lineCap = 'butt';
  g.restore();
}

const BACK_STYLE = {
  penguin: { body: '#26356b', head: '#1d2850', ears: 'none', tail: 'tip', tailC: '#26356b', wing: '#1d2850', feet: '#ff9a3c' },
  cat: { body: '#f2a65a', head: '#f2a65a', ears: 'tri', earC: '#d9803a', tail: 'long', tailC: '#f2a65a', stripe: '#d9803a' },
  bunny: { body: '#f4f4f8', head: '#f4f4f8', ears: 'long', earC: '#ffc2d4', tail: 'ball', tailC: '#ffffff' },
  fox: { body: '#ef7b2e', head: '#ef7b2e', ears: 'tri', earC: '#3a2418', tail: 'fluffy', tailC: '#ef7b2e', tipC: '#ffffff' },
  bear: { body: '#8a5a33', head: '#8a5a33', ears: 'round', earC: '#6b4423', tail: 'ball', tailC: '#6b4423' },
  dragon: { body: '#3fb36a', head: '#3fb36a', ears: 'horn', earC: '#ffe14d', tail: 'dragon', tailC: '#3fb36a', wing: '#7be0a0', spikes: '#ffe14d' },
};
function ell(g, x, y, rx, ry, c, ol = true) {
  g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  if (ol) { g.lineWidth = Math.max(1.2, rx * 0.14); g.strokeStyle = '#1b1340'; g.stroke(); }
}
function tri(g, x1, y1, x2, y2, x3, y3, c) { g.fillStyle = c; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.closePath(); g.fill(); }
export function drawAnimalBack(g, id, s, flap = 0, superman = false) {
  const st = BACK_STYLE[id] || BACK_STYLE.penguin, u = s / 10;
  if (st.wing) {
    const wy = superman ? -2.2 * u : 0.4 * u;
    const w = (superman ? 3.2 : 3.6) + Math.sin(flap) * 0.8;
    ell(g, -4.2 * u, wy, w * u * 0.55, 2.9 * u, st.wing);
    ell(g, 4.2 * u, wy, w * u * 0.55, 2.9 * u, st.wing);
    if (id === 'dragon') { tri(g, -3 * u, wy - 1.4 * u, -8 * u, wy - 3.4 * u, -4 * u, wy + 1.6 * u, st.wing); tri(g, 3 * u, wy - 1.4 * u, 8 * u, wy - 3.4 * u, 4 * u, wy + 1.6 * u, st.wing); }
  }
  if (st.tail === 'long') { g.strokeStyle = st.tailC; g.lineWidth = 1.5 * u; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 3.5 * u); g.quadraticCurveTo(4 * u, 5.5 * u, 3 * u, 1.5 * u); g.stroke(); g.lineCap = 'butt'; }
  else if (st.tail === 'ball') ell(g, 0, 3.6 * u, 1.5 * u, 1.4 * u, st.tailC);
  else if (st.tail === 'fluffy') { ell(g, 0, 4.2 * u, 2.3 * u, 2.5 * u, st.tailC); ell(g, 0, 5.6 * u, 1.4 * u, 1.1 * u, st.tipC, false); }
  else if (st.tail === 'dragon') { tri(g, -1.2 * u, 3 * u, 1.2 * u, 3 * u, 0, 6.4 * u, st.tailC); }
  else if (st.tail === 'tip') tri(g, -1 * u, 3.8 * u, 1 * u, 3.8 * u, 0, 5 * u, st.tailC);
  if (st.feet) { ell(g, -1.5 * u, 4.6 * u, 1.2 * u, 0.7 * u, st.feet); ell(g, 1.5 * u, 4.6 * u, 1.2 * u, 0.7 * u, st.feet); }
  ell(g, 0, 1.2 * u, 3.6 * u, 4 * u, st.body);
  if (st.stripe) { g.strokeStyle = st.stripe; g.lineWidth = 0.7 * u; for (const y of [0, 1.6, 3]) { g.beginPath(); g.moveTo(-2.4 * u, y * u); g.lineTo(2.4 * u, y * u); g.stroke(); } }
  if (st.spikes) { for (const y of [-0.6, 1.2, 3]) tri(g, -0.6 * u, y * u, 0.6 * u, y * u, 0, (y - 1.2) * u, st.spikes); }
  const hy = -3.6 * u;
  if (st.ears === 'tri') { tri(g, -2.8 * u, hy + 0.4 * u, -1 * u, hy - 3.4 * u, -0.1 * u, hy - 0.6 * u, st.body); tri(g, 2.8 * u, hy + 0.4 * u, 1 * u, hy - 3.4 * u, 0.1 * u, hy - 0.6 * u, st.body); tri(g, -2.2 * u, hy, -1.1 * u, hy - 2.4 * u, -0.5 * u, hy - 0.4 * u, st.earC); tri(g, 2.2 * u, hy, 1.1 * u, hy - 2.4 * u, 0.5 * u, hy - 0.4 * u, st.earC); }
  else if (st.ears === 'long') { ell(g, -1.5 * u, hy - 3 * u, 0.9 * u, 3 * u, st.body); ell(g, 1.5 * u, hy - 3 * u, 0.9 * u, 3 * u, st.body); ell(g, -1.5 * u, hy - 3 * u, 0.4 * u, 2.2 * u, st.earC, false); ell(g, 1.5 * u, hy - 3 * u, 0.4 * u, 2.2 * u, st.earC, false); }
  else if (st.ears === 'round') { ell(g, -2.6 * u, hy - 1.2 * u, 1.3 * u, 1.3 * u, st.earC); ell(g, 2.6 * u, hy - 1.2 * u, 1.3 * u, 1.3 * u, st.earC); }
  else if (st.ears === 'horn') { tri(g, -2 * u, hy - 0.8 * u, -1 * u, hy - 3.4 * u, -0.3 * u, hy - 0.8 * u, st.earC); tri(g, 2 * u, hy - 0.8 * u, 1 * u, hy - 3.4 * u, 0.3 * u, hy - 0.8 * u, st.earC); }
  ell(g, 0, hy + 0.6 * u, 3 * u, 2.8 * u, st.head);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(-1 * u, hy - 0.4 * u, 1.2 * u, 0.9 * u, 0, 0, TAU); g.fill();
}

function drawFlightHud(g, w, h, f, phase, view, zone) {
  const barH = Math.max(26, Math.round(h * 0.12));
  const midY = barH / 2;
  const padX = Math.max(8, Math.round(w * 0.03));
  g.fillStyle = 'rgba(12,8,34,0.48)'; g.fillRect(0, 0, w, barH);
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = `bold ${Math.round(clamp(w / 22, 12, 20))}px sans-serif`;
  g.fillText(`${zone.icon} ${Math.floor(fin(f.x))}m`, padX, midY, w * 0.36);
  g.textAlign = 'right'; g.font = `bold ${Math.round(clamp(w / 28, 10, 16))}px sans-serif`;
  g.fillStyle = '#bfe6ff';
  g.fillText(`⚡${Math.round(fin(f.vx))}m/s`, w - padX, midY, w * 0.3);
  if (f.thrustsLeft > 0 || f.burn > 0) {
    g.textAlign = 'center'; g.fillStyle = '#ffe27a';
    g.fillText(`🔥×${f.thrustsLeft + (f.burn > 0 ? 1 : 0)}`, w / 2, midY, w * 0.28);
  }
  if (phase === 'landed' && view.result) {
    g.textAlign = 'center'; g.font = `bold ${Math.round(clamp(w / 9, 22, 42))}px sans-serif`;
    g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 6;
    const t = `${view.result.distance}m!`;
    g.strokeText(t, w / 2, h * 0.3, w - 24); g.fillText(t, w / 2, h * 0.3, w - 24);
    if (view.result.record) { g.font = `bold ${Math.round(clamp(w / 18, 13, 24))}px sans-serif`; g.fillStyle = '#ffd23f'; g.fillText('🏆 신기록!', w / 2, h * 0.3 + Math.round(h * 0.11), w - 24); }
  }
}

function roundRect(g, x, y, w, h, r) {
  rr(g, x, y, w, h, r);
}

function parseRgb(col) {
  if (typeof col !== 'string') return [0, 0, 0];
  if (col[0] === '#' && col.length >= 7) {
    return [parseInt(col.slice(1, 3), 16) || 0, parseInt(col.slice(3, 5), 16) || 0, parseInt(col.slice(5, 7), 16) || 0];
  }
  const m = col.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}
function mixHex(a, b, t) {
  const k = clamp(fin(t), 0, 1);
  const pa = parseRgb(a), pb = parseRgb(b);
  let out = '#';
  for (let i = 0; i < 3; i++) {
    const v = clamp(Math.round(pa[i] + (pb[i] - pa[i]) * k), 0, 255);
    out += v.toString(16).padStart(2, '0');
  }
  return out;
}
