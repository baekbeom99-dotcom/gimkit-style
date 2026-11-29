// 동물 발사 캔버스 렌더. 상태는 view로 받는다: { phase:'shop'|'charge'|'mash'|'flight'|'landed', save, charge, flight, mash, result }
import { ANIMALS, THRUST_STEP, MASH_SEC, MASH_CAP } from './logic.js';


export function createFx(rng = Math.random) {
  return { rng, parts: [], pops: [], shake: 0, clouds: Array.from({ length: 8 }, (_, i) => ({ x: i * 40 + rng() * 30, y: 0.08 + rng() * 0.35, s: 0.7 + rng() * 0.8 })), camX: 0, trail: [], up: { t: 99, level: 0 }, amp: 6, landT: 99 };
}

// 파워 단계: 2문제 맞힐 때마다 1단계. 단계가 오를수록 오라가 커지고 색이 뜨거워진다.
export const POWER_STEP = THRUST_STEP;
const AURA = ['#9ad7ff', '#7cf7a0', '#ffe14d', '#ff9a3c', '#ff5ea8', '#c58bff'];
export const powerLevel = (charge) => Math.floor(Math.max(0, (charge && charge.correct) || 0) / POWER_STEP);
const auraColor = (lv) => AURA[Math.min(AURA.length - 1, Math.max(0, lv - 1))];

// 파워업 순간: 화면 번쩍 + 링 + 큰 폭발 + 흔들림 + 문구
export function fxPowerUp(fx, level) {
  fx.up = { t: 0, level };
  fx.shake = 0.4;
  const c = auraColor(level);
  burst(fx, 0, 1.6, c, 16 + Math.min(level, 8) * 4);
  burst(fx, 0, 1.6, '#ffffff', 10);
  pop(fx, 0, 6.5, `🔥 추진력 ×${level}!`, c);
}

export function fxEvents(fx, evs, view) {
  for (const e of evs) {
    if (e.type === 'ring') burst(fx, e.x, e.y, '#ffe14d', 10);
    else if (e.type === 'thrust') { burst(fx, e.x, e.y, '#ffb347', 14); fx.shake = 0.3; pop(fx, e.x + 4, e.y + 3, '🔥 추진!', '#ffb347'); }
    else if (e.type === 'hit') { burst(fx, e.x, e.y, '#ff6b6b', 10); fx.shake = 0.25; pop(fx, e.x, e.y + 2, '아야!', '#ff6b6b'); }
    else if (e.type === 'box') { burst(fx, e.x, e.y, '#7cf7a0', 12); pop(fx, e.x, e.y + 2, `🪙+${e.coins}`, '#fff'); }
    else if (e.type === 'item') { const f = view && view.flight; if (f) burst(fx, f.x, f.y, '#9ad7ff', 12); }
    else if (e.type === 'land') { const f = view && view.flight; if (f) { burst(fx, f.x, 0, '#fff3a0', 18); burst(fx, f.x, 0.3, '#ffffff', 14); burst(fx, f.x, 0.2, '#cfe3ff', 14); } fx.shake = 0.8; fx.amp = 18; fx.landT = 0; }
  }
}

function burst(fx, x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = fx.rng() * Math.PI * 2, s = 3 + fx.rng() * 9;
    fx.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 2, life: 0.6 + fx.rng() * 0.4, t: 0, color });
  }
}
function pop(fx, x, y, text, color) { fx.pops.push({ x, y, text, color, t: 0, life: 1.1 }); }

export function fxUpdate(fx, dt, view) {
  for (const p of fx.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 18 * dt; }
  fx.parts = fx.parts.filter((p) => p.t < p.life);
  for (const p of fx.pops) p.t += dt;
  fx.pops = fx.pops.filter((p) => p.t < p.life);
  fx.shake = Math.max(0, fx.shake - dt);
  if (fx.shake <= 0) fx.amp = 6;
  if (fx.landT < 99) fx.landT += dt;
  if (fx.up) fx.up.t += dt;
  const f = view && view.flight;
  if (f && (view.phase === 'flight' || view.phase === 'landed')) {
    fx.camX = f.x;
    if (view.phase === 'flight' && (fx.trail.length === 0 || f.x - fx.trail[fx.trail.length - 1].x > 1.2)) { fx.trail.push({ x: f.x, y: f.y }); if (fx.trail.length > 60) fx.trail.shift(); }
  } else { fx.camX = 0; fx.trail.length = 0; }
}

const fin = (n, d = 0) => (Number.isFinite(n) ? n : d);

// ---- 3인칭(스키점프 뒤에서 보는 시점) ----
// 카메라는 동물 뒤 BACK m, 위 CAM_H m에서 트랙 앞쪽(+x)을 본다. x=앞, y=위, 옆(lat)=0이 트랙 중앙.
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

  g.save();
  g.translate(sh, sh * 0.5);
  // 하늘(높이 올라갈수록 짙게)
  const sky = g.createLinearGradient(0, 0, 0, H + 4);
  sky.addColorStop(0, mix('#4aa8ff', '#1c2670', alt));
  sky.addColorStop(1, mix('#d6f1ff', '#8fa0ea', alt));
  g.fillStyle = sky; g.fillRect(-10, -10, w + 20, H + 14);
  // 먼 산 + 구름
  g.fillStyle = mix('#b9cdea', '#6b7bc0', alt);
  g.beginPath(); g.moveTo(-10, H);
  for (let i = 0; i <= 8; i++) g.lineTo((i / 8) * w, H - (14 + ((i * 37) % 5) * 7) * (w / 390));
  g.lineTo(w + 10, H); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  for (const c of fx.clouds) {
    const cx = ((c.x * 6 - ax * 0.72) % (w + 120) + (w + 120)) % (w + 120) - 60, cy = c.y * H * 0.9;
    g.beginPath(); g.ellipse(cx, cy, 30 * c.s, 11 * c.s, 0, 0, Math.PI * 2); g.ellipse(cx + 18 * c.s, cy + 3, 22 * c.s, 9 * c.s, 0, 0, Math.PI * 2); g.fill();
  }
  // 눈 덮인 지면
  const gr = g.createLinearGradient(0, H, 0, h);
  gr.addColorStop(0, '#dfefff'); gr.addColorStop(1, '#ffffff');
  g.fillStyle = gr; g.fillRect(-10, H, w + 20, h - H + 10);
  drawTrack(g, h, cam);
  drawSideTrees(g, cam);
  // 개체(먼 것부터)
  if (f) {
    const list = f.objects.filter((o) => { const d = cam.depth(o.x); return d >= BACK - 0.5 && d < 280; }).sort((p, q) => q.x - p.x);
    for (const o of list) drawObject(g, cam, o, time);
  }
  // 발사대 + 그림자 + 동물
  drawPad(g, cam, view, time);
  const A = ANIMALS[(view.save && view.save.animals.selected) || 'penguin'] || ANIMALS.penguin;
  const size = Math.max(36, cam.scale(BACK) * 1.9);
  const aSx = cam.sx(0, BACK), sy0 = cam.sy(0, BACK);
  if (sy0 < h + 20) {
    g.fillStyle = 'rgba(40,60,100,0.28)'; g.beginPath();
    g.ellipse(aSx, sy0, size * 0.45 / (1 + ay * 0.02), size * 0.1, 0, 0, Math.PI * 2); g.fill();
  }
  let px = aSx, py = cam.sy(ay, BACK) - size * 0.5, rot = 0, sz = size;
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(px, py, size * 0.62, size * 0.62, 0, 0, Math.PI * 2); g.fill();
  if (phase === 'charge' && view.charge) {
    const p = Math.min(1, view.charge.points / 12);
    px += Math.sin(time * 30) * 2 * p; py -= Math.abs(Math.sin(time * 8)) * 5 * (0.3 + p); sz *= 1 + p * 0.25;
  } else if (phase === 'shop') py -= Math.abs(Math.sin(time * 2.4)) * 5;
  else if (inFlight) {
    // 슈퍼맨 자세: 거의 수평으로 앞을 향해 날고, 내려오는 동안 한 바퀴 구르며 착지
    rot = fin(f.roll) * Math.PI * 2;
    if (phase === 'landed' && fx.landT < 0.3) { const k = Math.sin((fx.landT / 0.3) * Math.PI); sz *= 1 - 0.2 * k; py += size * 0.12 * k; }
  }
  const lv = (phase === 'charge' || phase === 'mash') ? powerLevel(view.charge) : 0;
  if (lv > 0) drawAura(g, px, py, size, lv, time, fx.up);
  g.save(); g.translate(px, py); g.rotate(rot);
  g.font = `${Math.round(sz)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (f && (f.thrust > 0 || f.burn > 0)) g.fillText('🔥', 0, sz * (f.burn > 0 ? 0.95 : 0.75));
  drawAnimalBack(g, A.id, sz * 1.1, phase === 'flight' ? time * 14 : time * 3);
  if (inFlight) drawCape(g, sz, phase === 'flight' ? time * 16 : 0);
  if (f && f.glide > 0) g.fillText('🪂', 0, -sz * 0.95);
  g.restore();
  if (phase === 'landed' && fx.landT < 0.7) {
    const k = fx.landT / 0.7;
    g.globalAlpha = 1 - k; g.strokeStyle = '#ffffff'; g.lineWidth = 6 * (1 - k) + 1;
    g.beginPath(); g.ellipse(aSx, sy0, size * (0.4 + k * 3), size * (0.12 + k * 0.5), 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
  }
  // 속도선
  if (phase === 'flight' && f) {
    const sp = Math.min(1, Math.hypot(fin(f.vx), fin(f.vy)) / 45);
    g.strokeStyle = `rgba(255,255,255,${0.15 + 0.45 * sp})`; g.lineWidth = 2;
    const cx = w / 2, cy = H + (h - H) * 0.35;
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.3, ph = (time * (1.2 + sp) + i * 0.173) % 1;
      const r1 = w * (0.25 + 0.55 * ph), r2 = r1 + w * 0.12 * sp * (0.4 + ph);
      g.beginPath(); g.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.9); g.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2 * 0.9); g.stroke();
    }
  }
  // 입자 / 팝업(월드 좌표 -> 투영)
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
    g.globalAlpha = Math.max(0, 1 - p.t / p.life); g.fillStyle = p.color;
    g.fillText(p.text, cam.sx(0, d), cam.sy(p.y, d) - p.t * 30 - s * 1.2);
  }
  g.globalAlpha = 1;
  g.restore();

  // ---- 오버레이(흔들림 없음) ----
  if (fx.up && fx.up.t < 0.35 && (phase === 'charge' || phase === 'mash')) {
    g.fillStyle = `rgba(255,255,255,${(0.4 * (1 - fx.up.t / 0.35)).toFixed(3)})`; g.fillRect(0, 0, w, h);
  }
  if (phase === 'charge' && view.charge) drawPowerGauge(g, w, h, view.charge);
  if (phase === 'mash' && view.mash) drawMashGauge(g, w, h, view.mash);
  if (inFlight) drawFlightHud(g, w, h, f, phase, view);
  if (phase === 'shop') {
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w, Math.round(h * 0.2));
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(Math.max(16, w / 16))}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`🏆 최고 기록 ${(view.save && view.save.best) || 0}m`, w / 2, h * 0.1);
  }
}

// 파워 오라: 단계가 오를수록 커지고 뜨거운 색 + 맴도는 불꽃 + 솟구치는 기운선. 방금 오른 순간엔 링이 퍼진다.
function drawAura(g, px, py, size, lv, time, up) {
  const col = auraColor(lv), L = Math.min(lv, 10);
  const r = size * (0.75 + 0.09 * L), pulse = 1 + Math.sin(time * 6) * 0.06;
  for (let i = 3; i >= 1; i--) {
    g.globalAlpha = 0.10 + 0.04 * Math.min(L, 5); g.fillStyle = col;
    g.beginPath(); g.ellipse(px, py, r * pulse * (0.55 + i * 0.25), r * pulse * (0.55 + i * 0.25) * 1.1, 0, 0, Math.PI * 2); g.fill();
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
    const a = time * (2 + L * 0.4) + (i * Math.PI * 2) / n, q = Math.max(3, size * 0.07);
    g.globalAlpha = 0.95;
    g.fillRect(px + Math.cos(a) * r * 0.95 - q / 2, py + Math.sin(a) * r * 0.8 - q / 2, q, q);
  }
  if (up && up.t < 0.6) {
    const k = up.t / 0.6;
    g.globalAlpha = 1 - k; g.strokeStyle = '#fff'; g.lineWidth = 7 * (1 - k) + 1;
    g.beginPath(); g.ellipse(px, py, size * (0.5 + k * 2.6), size * (0.5 + k * 2.6) * 0.9, 0, 0, Math.PI * 2); g.stroke();
  }
  g.globalAlpha = 1;
}

// 트랙: 지평선으로 모이는 길 + 10m 가로선(20m마다 숫자)
function drawTrack(g, h, cam) {
  const d0 = 1.2, d1 = 320;
  const quad = (lat, da, db, col) => {
    g.fillStyle = col; g.beginPath();
    g.moveTo(cam.sx(-lat, da), cam.sy(0, da)); g.lineTo(cam.sx(lat, da), cam.sy(0, da));
    g.lineTo(cam.sx(lat, db), cam.sy(0, db)); g.lineTo(cam.sx(-lat, db), cam.sy(0, db)); g.closePath(); g.fill();
  };
  quad(TRACK_HALF, d0, d1, '#b9d6f2');
  quad(TRACK_HALF * 0.9, d0, d1, '#cfe5fa');
  g.strokeStyle = '#8fb4da'; g.lineWidth = 2;
  for (const lat of [-0.9, 0.9]) { g.beginPath(); g.moveTo(cam.sx(lat, d0), cam.sy(0, d0)); g.lineTo(cam.sx(lat, d1), cam.sy(0, d1)); g.stroke(); }
  const first = Math.max(0, Math.floor((cam.camX + d0) / 10) * 10 + 10);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let m = first; m < cam.camX + d1; m += 10) {
    const d = cam.depth(m); if (d < d0) continue;
    const s = cam.scale(d), y = cam.sy(0, d);
    if (y > h + 10) continue;
    g.fillStyle = m % 50 === 0 ? 'rgba(255,120,60,0.9)' : 'rgba(255,255,255,0.8)';
    g.fillRect(cam.sx(-TRACK_HALF, d), y - Math.max(1, s * 0.12), 2 * TRACK_HALF * s, Math.max(1.5, s * 0.24));
    if (m % 20 === 0 && m > 0 && s > 2.5) {
      g.fillStyle = '#35507a'; g.font = `bold ${Math.round(Math.max(10, Math.min(30, s * 1.1)))}px sans-serif`;
      g.fillText(`${m}m`, cam.sx(-TRACK_HALF - 2.4, d), y - s * 0.6);
    }
  }
}

// 길 양옆 소나무(원근)
function drawSideTrees(g, cam) {
  const step = 14, first = Math.floor((cam.camX + 4) / step) * step + step;
  for (let m = first + step * 22; m >= first; m -= step) {
    const d = cam.depth(m); if (d < 2) continue;
    const s = cam.scale(d);
    for (const side of [-1, 1]) {
      const lat = side * (6.5 + ((m * 7) % 3));
      const x = cam.sx(lat, d), y = cam.sy(0, d), tw = s * 1.4, th = s * 5;
      g.fillStyle = '#6b4a2b'; g.fillRect(x - tw * 0.08, y - th * 0.18, tw * 0.16, th * 0.18);
      for (let k = 0; k < 3; k++) {
        const by = y - th * (0.12 + k * 0.28), bw = tw * (1 - k * 0.22);
        g.fillStyle = k % 2 ? '#2f8a54' : '#237a47';
        g.beginPath(); g.moveTo(x - bw / 2, by); g.lineTo(x + bw / 2, by); g.lineTo(x, by - th * 0.38); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.moveTo(x - bw * 0.18, by - th * 0.27); g.lineTo(x + bw * 0.18, by - th * 0.27); g.lineTo(x, by - th * 0.38); g.closePath(); g.fill();
      }
    }
  }
}

// 링/선물상자: 트랙 중앙에서 이쪽을 향해 있다
function drawObject(g, cam, o, time) {
  const d = cam.depth(o.x), s = cam.scale(d), x = cam.sx(0, d), y = cam.sy(o.y, d), r = o.r * s;
  if (r < 1.5) return;
  if (o.kind === 'ring') {
    g.lineWidth = Math.max(2, r * 0.26); g.strokeStyle = o.used ? 'rgba(255,225,77,0.25)' : '#ffd23f';
    g.beginPath(); g.ellipse(x, y, r, r, 0, 0, Math.PI * 2); g.stroke();
    if (!o.used) { g.lineWidth = Math.max(1, r * 0.08); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(x, y, r * 0.86, r * 0.86, 0, 0, Math.PI * 2); g.stroke(); }
  } else if (!o.used) {
    g.font = `${Math.round(r * 2)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🎁', x, y + Math.sin(time * 3 + o.x) * r * 0.1);
  }
}

// 발사대: 트랙 시작 구간의 슬랩 + 진행 방향 화살표 + 양옆 게이트
function drawPad(g, cam, view, time) {
  const da = cam.depth(-4), db = cam.depth(4);
  if (db < 1) return;
  const d0 = Math.max(1.2, da), lv = (view.save && view.save.pad.power) || 0;
  const q = (lat, a, b, col) => {
    g.fillStyle = col; g.beginPath();
    g.moveTo(cam.sx(-lat, a), cam.sy(0, a)); g.lineTo(cam.sx(lat, a), cam.sy(0, a));
    g.lineTo(cam.sx(lat, b), cam.sy(0, b)); g.lineTo(cam.sx(-lat, b), cam.sy(0, b)); g.closePath(); g.fill();
  };
  q(TRACK_HALF, d0, db, '#7a8296');
  q(TRACK_HALF * 0.92, d0, db, lv >= 5 ? '#ffd23f' : '#c9d2e8');
  q(TRACK_HALF * 0.8, d0, db, '#aab6d4');
  g.fillStyle = '#ffb02e';
  for (let k = 0; k < 3; k++) {
    const a = cam.depth(-3 + k * 2.2), b = a + 1.3;
    if (a < 1.2) continue;
    g.globalAlpha = 0.55 + 0.45 * Math.sin(time * 5 - k);
    g.beginPath(); g.moveTo(cam.sx(0, b), cam.sy(0, b)); g.lineTo(cam.sx(-1.2, a), cam.sy(0, a)); g.lineTo(cam.sx(1.2, a), cam.sy(0, a)); g.closePath(); g.fill();
  }
  g.globalAlpha = 1;
  for (const side of [-1, 1]) {
    const d = cam.depth(-1), s = cam.scale(d), x = cam.sx(side * (TRACK_HALF + 0.4), d), y = cam.sy(0, d);
    g.fillStyle = '#e8324a'; g.fillRect(x - s * 0.12, y - s * 2, s * 0.24, s * 2);
    g.fillStyle = '#fff'; g.fillRect(x - s * 0.12, y - s * 1.4, s * 0.24, s * 0.3);
  }
}

function drawPowerGauge(g, w, h, c) {
  const bw = Math.min(w * 0.8, 360), bx = (w - bw) / 2, by = h * 0.07, bh = Math.max(18, h * 0.06);
  g.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(g, bx - 4, by - 4, bw + 8, bh + 8, 12); g.fill();
  const t = Math.max(0, Math.min(1, fin(c.timeLeft) / Math.max(0.001, c.total)));
  g.fillStyle = t > 0.3 ? '#45d483' : '#ff6b6b'; roundRect(g, bx, by, bw * t, bh, 8); g.fill();
  g.fillStyle = '#fff'; g.font = `bold ${Math.round(bh * 0.7)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`⏱ ${Math.ceil(fin(c.timeLeft))}s`, w / 2, by + bh / 2);
  const p = fin(c.points);
  g.font = `bold ${Math.round(Math.max(22, w / 11))}px sans-serif`;
  g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 4;
  const txt = `💥 파워 ${p.toFixed(1)}${c.boost > 1 ? ' ×1.2' : ''}`;
  g.strokeText(txt, w / 2, by + bh + 34); g.fillText(txt, w / 2, by + bh + 34);
  if (c.combo >= 3) { g.font = `bold ${Math.round(Math.max(16, w / 18))}px sans-serif`; g.fillStyle = '#ffd23f'; g.fillText(`🔥 ${c.combo}연속!`, w / 2, by + bh + 66); }
  if (c.shield) { g.font = `${Math.round(bh)}px sans-serif`; g.fillText('🛡', bx - 20, by + bh / 2); }
}

// 연타 게이지: 가로 막대가 탭 수만큼 차오르고, 남은 시간과 배율을 보여준다.
function drawMashGauge(g, w, h, m) {
  const bw = w * 0.78, bh = Math.max(16, h * 0.07), bx = (w - bw) / 2, by = h * 0.2;
  const k = Math.min(1, Math.max(0, fin(m.taps) / MASH_CAP));
  g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(0, Math.max(0, by - h * 0.12), w, h * 0.3);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.font = `bold ${Math.round(Math.max(16, w / 15))}px sans-serif`;
  g.fillText(m.done ? `🔥 연타 ${m.taps}번! 속도 ×${fin(m.mult, 1).toFixed(2)}` : '화면을 연타! 👆👆👆', w / 2, by - h * 0.05);
  g.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(g, bx, by, bw, bh, bh / 2); g.fill();
  if (k > 0) { g.fillStyle = k >= 1 ? '#ffd23f' : '#ff9a3c'; roundRect(g, bx, by, Math.max(bh, bw * k), bh, bh / 2); g.fill(); }
  g.font = `bold ${Math.round(Math.max(12, w / 26))}px sans-serif`; g.fillStyle = '#fff';
  g.fillText(`${m.taps}번 · ${Math.max(0, MASH_SEC - fin(m.t)).toFixed(1)}초`, w / 2, by + bh + h * 0.045);
}

// 슈퍼히어로 망토(뒤에서 보면 등을 덮고 양옆으로 펄럭인다)
function drawCape(g, s, flap) {
  const wv = Math.sin(flap) * s * 0.06;
  g.fillStyle = 'rgba(226,38,52,0.93)';
  g.beginPath();
  g.moveTo(-s * 0.26, -s * 0.12); g.lineTo(s * 0.26, -s * 0.12);
  g.quadraticCurveTo(s * 0.5 + wv, s * 0.3, s * 0.62 + wv, s * 0.72);
  g.lineTo(-s * 0.62 - wv, s * 0.72);
  g.quadraticCurveTo(-s * 0.5 - wv, s * 0.3, -s * 0.26, -s * 0.12);
  g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,214,64,0.95)'; g.beginPath(); g.arc(0, -s * 0.1, s * 0.05, 0, Math.PI * 2); g.fill();
}

// 뒷모습 동물: 이모지가 아니라 캔버스로 그린다(얼굴 없음). 중심 (0,0), 크기 s ~ 한 변.
const BACK_STYLE = {
  penguin: { body: '#26356b', head: '#1d2850', ears: 'none', tail: 'tip', tailC: '#26356b', wing: '#1d2850', feet: '#ff9a3c' },
  cat: { body: '#f2a65a', head: '#f2a65a', ears: 'tri', earC: '#d9803a', tail: 'long', tailC: '#f2a65a', stripe: '#d9803a' },
  bunny: { body: '#f4f4f8', head: '#f4f4f8', ears: 'long', earC: '#ffc2d4', tail: 'ball', tailC: '#ffffff' },
  fox: { body: '#ef7b2e', head: '#ef7b2e', ears: 'tri', earC: '#3a2418', tail: 'fluffy', tailC: '#ef7b2e', tipC: '#ffffff' },
  bear: { body: '#8a5a33', head: '#8a5a33', ears: 'round', earC: '#6b4423', tail: 'ball', tailC: '#6b4423' },
  dragon: { body: '#3fb36a', head: '#3fb36a', ears: 'horn', earC: '#ffe14d', tail: 'dragon', tailC: '#3fb36a', wing: '#7be0a0', spikes: '#ffe14d' },
};
function ell(g, x, y, rx, ry, c) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); }
function tri(g, x1, y1, x2, y2, x3, y3, c) { g.fillStyle = c; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.closePath(); g.fill(); }
export function drawAnimalBack(g, id, s, flap = 0) {
  const st = BACK_STYLE[id] || BACK_STYLE.penguin, u = s / 10;
  // 날개(뒤)
  if (st.wing) {
    const w = 3.6 + Math.sin(flap) * 0.8;
    ell(g, -4.2 * u, 0.4 * u, w * u * 0.55, 2.9 * u, st.wing); ell(g, 4.2 * u, 0.4 * u, w * u * 0.55, 2.9 * u, st.wing);
    if (id === 'dragon') { tri(g, -3 * u, -1 * u, -8 * u, -3 * u, -4 * u, 2 * u, st.wing); tri(g, 3 * u, -1 * u, 8 * u, -3 * u, 4 * u, 2 * u, st.wing); }
  }
  // 꼬리(뒤쪽 = 아래에 살짝 보임)
  if (st.tail === 'long') { g.strokeStyle = st.tailC; g.lineWidth = 1.5 * u; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 3.5 * u); g.quadraticCurveTo(4 * u, 5.5 * u, 3 * u, 1.5 * u); g.stroke(); g.lineCap = 'butt'; }
  else if (st.tail === 'ball') ell(g, 0, 3.6 * u, 1.5 * u, 1.4 * u, st.tailC);
  else if (st.tail === 'fluffy') { ell(g, 0, 4.2 * u, 2.3 * u, 2.5 * u, st.tailC); ell(g, 0, 5.6 * u, 1.4 * u, 1.1 * u, st.tipC); }
  else if (st.tail === 'dragon') { tri(g, -1.2 * u, 3 * u, 1.2 * u, 3 * u, 0, 6.4 * u, st.tailC); }
  else if (st.tail === 'tip') tri(g, -1 * u, 3.8 * u, 1 * u, 3.8 * u, 0, 5 * u, st.tailC);
  if (st.feet) { ell(g, -1.5 * u, 4.6 * u, 1.2 * u, 0.6 * u, st.feet); ell(g, 1.5 * u, 4.6 * u, 1.2 * u, 0.6 * u, st.feet); }
  // 몸(등)
  ell(g, 0, 1.2 * u, 3.6 * u, 4 * u, st.body);
  if (st.stripe) { g.strokeStyle = st.stripe; g.lineWidth = 0.7 * u; for (const y of [0, 1.6, 3]) { g.beginPath(); g.moveTo(-2.4 * u, y * u); g.lineTo(2.4 * u, y * u); g.stroke(); } }
  if (st.spikes) { for (const y of [-0.6, 1.2, 3]) tri(g, -0.6 * u, y * u, 0.6 * u, y * u, 0, (y - 1.2) * u, st.spikes); }
  // 귀/뿔(머리 뒤)
  const hy = -3.6 * u;
  if (st.ears === 'tri') { tri(g, -2.8 * u, hy + 0.4 * u, -1 * u, hy - 3.4 * u, -0.1 * u, hy - 0.6 * u, st.body); tri(g, 2.8 * u, hy + 0.4 * u, 1 * u, hy - 3.4 * u, 0.1 * u, hy - 0.6 * u, st.body); tri(g, -2.2 * u, hy, -1.1 * u, hy - 2.4 * u, -0.5 * u, hy - 0.4 * u, st.earC); tri(g, 2.2 * u, hy, 1.1 * u, hy - 2.4 * u, 0.5 * u, hy - 0.4 * u, st.earC); }
  else if (st.ears === 'long') { ell(g, -1.5 * u, hy - 3 * u, 0.9 * u, 3 * u, st.body); ell(g, 1.5 * u, hy - 3 * u, 0.9 * u, 3 * u, st.body); ell(g, -1.5 * u, hy - 3 * u, 0.4 * u, 2.2 * u, st.earC); ell(g, 1.5 * u, hy - 3 * u, 0.4 * u, 2.2 * u, st.earC); }
  else if (st.ears === 'round') { ell(g, -2.6 * u, hy - 1.2 * u, 1.3 * u, 1.3 * u, st.earC); ell(g, 2.6 * u, hy - 1.2 * u, 1.3 * u, 1.3 * u, st.earC); }
  else if (st.ears === 'horn') { tri(g, -2 * u, hy - 0.8 * u, -1 * u, hy - 3.4 * u, -0.3 * u, hy - 0.8 * u, st.earC); tri(g, 2 * u, hy - 0.8 * u, 1 * u, hy - 3.4 * u, 0.3 * u, hy - 0.8 * u, st.earC); }
  // 머리(뒤통수)
  ell(g, 0, hy + 0.6 * u, 3 * u, 2.8 * u, st.head);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(-1 * u, hy - 0.4 * u, 1.2 * u, 0.9 * u, 0, 0, Math.PI * 2); g.fill();
}

function drawFlightHud(g, w, h, f, phase, view) {
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w, Math.round(h * 0.13));
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = `bold ${Math.round(Math.max(18, w / 14))}px sans-serif`;
  g.fillText(`📏 ${Math.floor(fin(f.x))}m`, 12, h * 0.065);
  g.textAlign = 'right'; g.font = `bold ${Math.round(Math.max(13, w / 24))}px sans-serif`;
  const wind = f.wind >= 0 ? `💨 →${f.wind.toFixed(1)}` : `💨 ←${(-f.wind).toFixed(1)}`;
  g.fillText(wind, w - 12, h * 0.065);
  if (f.thrustsLeft > 0 || f.burn > 0) { g.textAlign = 'center'; g.fillText(`🔥×${f.thrustsLeft + (f.burn > 0 ? 1 : 0)}`, w / 2, h * 0.065); }
  if (phase === 'landed' && view.result) {
    g.textAlign = 'center'; g.font = `bold ${Math.round(Math.max(28, w / 8))}px sans-serif`;
    g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 6;
    const t = `${view.result.distance}m!`;
    g.strokeText(t, w / 2, h * 0.3); g.fillText(t, w / 2, h * 0.3);
    if (view.result.record) { g.font = `bold ${Math.round(Math.max(16, w / 16))}px sans-serif`; g.fillStyle = '#ffd23f'; g.fillText('🏆 신기록!', w / 2, h * 0.3 + 40); }
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.max(0, Math.min(1, t))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
