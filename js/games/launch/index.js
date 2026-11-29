// 애니멀X (동물 발사): 충전(문제 풀이) -> 연타 -> 슈퍼맨 비행(구간별 환경·망토 글라이딩·공중 재추진) -> 코인으로 성장.
// 로직은 logic.js(순수) / 저장은 save.js / 그리기는 render.js. 이 파일은 단계 전환, dock(DOM), 퀴즈 연결만 한다.
import {
  ANIMALS, CAPES, buyAnimal, selectAnimal, buyCape, selectCape, buyUpgrade, upgradeCost, chargeSeconds,
  getCapeOffset, nudgeCapeOffset, resetCapeOffset,
  createCharge, mashMult, MASH_PREP_SEC, MASH_SEC, thrustCount, createFlight, coinsFor,
} from './logic.js';
import { loadSave, writeSave, ANIMAL_IDS, CAPE_IDS, UPGRADE_MAX } from './save.js';
import { createFx, fxEvents, fxUpdate, fxPowerUp, powerLevel, POWER_STEP, drawLaunch, zoneAt, refreshCapeFitOverrides, preloadLaunchSprites } from './render.js';
import { mountQuizPanel } from '../../ui/quiz-panel.js';

const MASH_HOLD = 0.8;
const DOCK = { shop: [0.4, 240, 380], charge: [0.25, 176, 250], mash: [0.2, 128, 190], fly: [0.18, 110, 170], result: [0.24, 150, 230] };

export function dockHeightFor(viewportH, scale = 1, kind = 'shop') {
  const [frac, min, max] = DOCK[kind] || DOCK.shop;
  const vh = Number(viewportH) > 0 ? Number(viewportH) : 700;
  const sc = Number(scale) > 0 ? Number(scale) : 1;
  return Math.min(max, Math.max(min, Math.round((frac * vh) / sc)));
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function btn(cls, text, onClick, label) {
  const b = el('button', cls, text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

export default {
  id: 'launch',
  title: '애니멀X',
  icon: '🚀',
  controls: 'none',
  fullscreen: false,
  layout: 'split',
  hideHearts: true,
  create(ctx) {
    const g = ctx.g2d;
    const save = loadSave();
    const fx = createFx(ctx.rng);
    let phase = 'shop', tab = 'animals';
    let charge = null, mash = null, flight = null, result = null, panel = null;
    let time = 0, sessionBest = 0, destroyed = false, dockH = 0, ended = false;
    let dockEl = null, flash = '';
    const view = { phase, save, charge: null, flight: null, mash: null, result: null };

    const sfx = (name) => { try { ctx.sfx.play(name); } catch (e) { /* ignore */ } };
    const persist = () => writeSave(save);
    const setScore = () => { if (ctx.hud && ctx.hud.setScore) ctx.hud.setScore(`🪙${save.coins}`); };

    // ------------------------------------------------------------ dock
    function uiScale() {
      try { return parseFloat(document.documentElement.style.getPropertyValue('--ui-scale')) || 1; } catch (e) { return 1; }
    }
    function applyDockHeight(force) {
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 700;
      const h = dockHeightFor(vh, uiScale(), phase === 'landed' ? 'result' : phase === 'flight' ? 'fly' : phase);
      if (!force && h === dockH) return;
      dockH = h;
      const d = ctx.dock;
      if (d && d.style) {
        if (typeof d.style.setProperty === 'function') d.style.setProperty('--dock-h', h + 'px');
        else d.style['--dock-h'] = h + 'px';
      }
      if (ctx.resizeStage) ctx.resizeStage();
    }
    function mountDock(cls) {
      if (panel) { panel.destroy(); panel = null; }
      const d = ctx.dock;
      if (!d) return null;
      d.replaceChildren();
      dockEl = el('div', 'la-dock ' + cls);
      d.appendChild(dockEl);
      applyDockHeight(true);
      return dockEl;
    }

    // ---- 상점 & 망토 위치 직접 조절(드래그 + 미세조정 버튼)
    function say(t) { flash = t; }
    const equipText = () => {
      const cp = save.capes && save.capes.selected && CAPES[save.capes.selected];
      return cp ? `장착: ${cp.emoji} ${cp.name} (${cp.desc})` : '망토를 사서 글라이딩을 강화해요';
    };
    const posText = () => {
      const o = getCapeOffset(save, save.animals.selected);
      const sx = Math.round(o.dx * 100), sy = Math.round(o.dy * 100);
      return `X${sx >= 0 ? '+' : ''}${sx} · Y${sy >= 0 ? '+' : ''}${sy}`;
    };
    const refreshPosVal = () => {
      if (dockEl && dockEl.posVal) dockEl.posVal.textContent = posText();
    };
    const syncCanvasCursor = () => {
      const cv = g && g.canvas;
      if (!cv || !cv.style) return;
      cv.style.cursor = (phase === 'shop' && save.capes && save.capes.selected) ? (drag ? 'grabbing' : 'grab') : '';
    };
    let drag = null;
    const canvasEl = g && g.canvas && typeof g.canvas.addEventListener === 'function' ? g.canvas : null;
    const onCanvasDown = (ev) => {
      if (destroyed || phase !== 'shop' || !(save.capes && save.capes.selected)) return;
      if (ev.preventDefault) ev.preventDefault();
      drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      if (canvasEl.setPointerCapture && ev.pointerId != null) {
        try { canvasEl.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      }
      syncCanvasCursor();
    };
    const onCanvasMove = (ev) => {
      if (!drag || destroyed || phase !== 'shop') return;
      if (drag.id != null && ev.pointerId != null && ev.pointerId !== drag.id) return;
      const rect = canvasEl.getBoundingClientRect ? canvasEl.getBoundingClientRect() : { height: 320 };
      const unit = Math.max(70, (rect.height || 320) * 0.36);
      const ddx = (ev.clientX - drag.x) / unit;
      const ddy = (ev.clientY - drag.y) / unit;
      drag.x = ev.clientX;
      drag.y = ev.clientY;
      nudgeCapeOffset(save, save.animals.selected, ddx, ddy);
      refreshPosVal();
    };
    const onCanvasUp = (ev) => {
      if (!drag) return;
      if (drag.id != null && ev && ev.pointerId != null && ev.pointerId !== drag.id) return;
      drag = null;
      persist();
      syncCanvasCursor();
    };
    if (canvasEl) {
      canvasEl.addEventListener('pointerdown', onCanvasDown);
      canvasEl.addEventListener('pointermove', onCanvasMove);
      canvasEl.addEventListener('pointerup', onCanvasUp);
      canvasEl.addEventListener('pointercancel', onCanvasUp);
    }

    function buildShop() {
      const root = mountDock('la-shop');
      if (!root) return;
      const top = el('div', 'la-top');
      top.append(el('div', 'la-coins', `🪙 ${save.coins}`));
      const tabs = el('div', 'la-tabs');
      [['animals', '🐾 동물'], ['upgrades', '⚙ 발사대'], ['capes', '🦸 망토']].forEach(([id, label]) => {
        const b = btn('la-tab' + (tab === id ? ' on' : ''), label, () => { tab = id; flash = ''; buildShop(); });
        tabs.appendChild(b);
      });
      top.appendChild(tabs);
      const cards = el('div', 'la-cards');
      if (tab === 'animals') ANIMAL_IDS.forEach((id) => cards.appendChild(animalCard(id)));
      else if (tab === 'upgrades') ['power', 'time'].forEach((k) => cards.appendChild(upgradeCard(k)));
      else CAPE_IDS.forEach((id) => cards.appendChild(capeCard(id)));
      root.append(top, cards);
      if (tab === 'capes' && save.capes && save.capes.selected) {
        const bar = el('div', 'la-posbar');
        const step = (dx, dy) => () => {
          nudgeCapeOffset(save, save.animals.selected, dx, dy);
          persist();
          sfx('step');
          refreshPosVal();
        };
        const reset = () => {
          resetCapeOffset(save, save.animals.selected);
          persist();
          sfx('step');
          refreshPosVal();
        };
        const val = el('span', 'la-posval', posText());
        dockEl.posVal = val;
        bar.append(
          el('span', 'la-poslbl', '✋ 위치'),
          btn('la-posbtn', '◀', step(-0.02, 0), '망토 왼쪽으로'),
          btn('la-posbtn', '▲', step(0, -0.02), '망토 위로'),
          btn('la-posbtn', '▼', step(0, 0.02), '망토 아래로'),
          btn('la-posbtn', '▶', step(0.02, 0), '망토 오른쪽으로'),
          btn('la-posbtn reset', '↺', reset, '망토 위치 초기화'),
          val,
        );
        root.appendChild(bar);
      }
      const bottom = el('div', 'la-bottom');
      const msg = el('div', 'la-msg', flash || equipText());
      const go = btn('la-go', '🚀 충전 시작!', startCharge, '충전 시작');
      const quit = btn('la-quit', '끝내기', finish, '끝내기');
      bottom.append(quit, msg, go);
      root.appendChild(bottom);
      syncCanvasCursor();
    }
    function card(cls, icon, title, sub, price, can, onClick) {
      const c = btn('la-card ' + cls + (can ? ' can' : ''), '', onClick);
      const emo = el('div', 'la-emo');
      if (icon && typeof icon === 'object' && icon.img) {
        const im = el('img', 'la-cape-ico');
        im.setAttribute('src', icon.img);
        im.setAttribute('alt', title);
        emo.appendChild(im);
      } else {
        emo.textContent = icon;
      }
      c.append(emo, el('div', 'la-ct', title), el('div', 'la-cs', sub), el('div', 'la-cp', price));
      return c;
    }
    function animalCard(id) {
      const a = ANIMALS[id], owned = save.animals.owned.includes(id), sel = save.animals.selected === id;
      const price = sel ? '선택됨' : owned ? '선택' : `🪙${a.cost}`;
      return card(sel ? 'sel' : owned ? 'owned' : '', a.emoji, a.name, `파워 ×${a.power}`, price, owned || save.coins >= a.cost, () => {
        if (owned) { selectAnimal(save, id); sfx('step'); } else if (buyAnimal(save, id)) { sfx('correct'); say(`${a.name} 획득!`); } else { sfx('wrong'); say('코인이 부족해요'); }
        persist(); setScore(); buildShop();
      });
    }
    function upgradeCard(kind) {
      const lv = save.pad[kind], max = UPGRADE_MAX[kind], full = lv >= max, cost = upgradeCost(kind, lv);
      const title = kind === 'power' ? '초기 발사강도' : '충전 시간';
      const sub = kind === 'power' ? `Lv.${lv} · +${lv * 10}%` : `Lv.${lv} · ${chargeSeconds(save)}초`;
      return card(full ? 'owned' : '', kind === 'power' ? '🚀' : '⏱', title, sub, full ? 'MAX' : `🪙${cost}`, !full && save.coins >= cost, () => {
        if (buyUpgrade(save, kind)) {
          sfx('clear');
          say(`${title} Lv.${save.pad[kind]}!`);
          if (kind === 'power') fxPowerUp(fx, save.pad.power, `🚀 발사대 Lv.${save.pad.power}!`);
        } else {
          sfx('wrong');
          say(full ? '최고 레벨이에요' : '코인이 부족해요');
        }
        persist(); setScore(); buildShop();
      });
    }
    function capeCard(id) {
      const cp = CAPES[id];
      const owned = save.capes && save.capes.owned.includes(id);
      const sel = save.capes && save.capes.selected === id;
      const price = sel ? '장착됨' : owned ? '장착' : `🪙${cp.cost}`;
      return card(sel ? 'sel' : owned ? 'owned' : '', { img: `assets/launch/cape-${id}.svg` }, cp.name, cp.desc, price, owned || save.coins >= cp.cost, () => {
        if (owned) {
          selectCape(save, id);
          sfx('step');
          say(save.capes.selected === id ? `${cp.name} 장착!` : `${cp.name} 해제`);
        } else if (buyCape(save, id)) {
          sfx('clear');
          say(`${cp.name} 획득·장착!`);
          fxPowerUp(fx, CAPE_IDS.indexOf(id) + 2, `${cp.emoji} ${cp.name}!`);
        } else {
          sfx('wrong');
          say('코인이 부족해요');
        }
        persist(); setScore(); buildShop();
      });
    }

    // ---- 충전
    function startCharge() {
      if (destroyed || phase !== 'shop') return;
      drag = null;
      charge = createCharge({ save });
      persist();
      phase = 'charge';
      syncCanvasCursor();
      const root = mountDock('la-charge');
      if (root) {
        const info = el('div', 'la-info');
        const qwrap = el('div', 'la-qwrap');
        root.append(info, qwrap);
        dockEl.info = info;
        if (ctx.session) panel = mountQuizPanel(qwrap, { session: ctx.session, sfx: ctx.sfx, compact: true, lockOnWrong: false, onAnswer });
      }
      refreshInfo();
      sfx('step');
    }
    function onAnswer(r) {
      if (!charge || phase !== 'charge' || destroyed) return;
      const d = charge.answer(!!r.correct);
      if (d > 0) fx.pops.push({ x: 0, y: 4, text: `+${d}`, color: '#7cf7a0', t: 0, life: 1 });
      else if (d < 0) fx.pops.push({ x: 0, y: 4, text: `${d}`, color: '#ff6b6b', t: 0, life: 1 });
      if (d > 0 && charge.correct % POWER_STEP === 0) { fxPowerUp(fx, powerLevel(charge)); sfx('clear'); }
      refreshInfo();
    }
    function refreshInfo() {
      if (!dockEl || !dockEl.info || !charge) return;
      const i = dockEl.info;
      const lv = powerLevel(charge);
      i.textContent = `맞힌 문제 ${charge.correct}개 · 🔥 ${charge.combo}연속${lv ? ` · 🔥재추진 ×${lv}` : ''}`;
    }
    function refreshMashUi() {
      if (!dockEl || !mash) return;
      const tip = dockEl.mashTip, b = dockEl.mashBtn;
      if (mash.prep > 0) {
        const sec = Math.max(1, Math.ceil(mash.prep));
        if (tip) tip.textContent = `📢 예고: ${sec}초 후 아래 버튼을 마구 연타하세요!`;
        if (b) {
          b.disabled = true;
          b.className = 'la-mashbtn prep';
          b.textContent = `⏳ 준비! ${sec}초`;
        }
        return;
      }
      if (mash.done) {
        if (tip) tip.textContent = `🚀 총 ${mash.taps}번 연타! 발사 준비 완료!`;
        if (b) {
          b.disabled = true;
          b.className = 'la-mashbtn';
          b.textContent = `🔥 ${mash.taps}번 완료!`;
        }
        return;
      }
      if (tip) tip.textContent = `🔥 지금! ${MASH_SEC}초 동안 마구 누르세요!`;
      if (b) {
        b.disabled = false;
        b.className = 'la-mashbtn live';
        b.textContent = mash.taps > 0 ? `👆 연타! (${mash.taps}번)` : '👆 지금 연타!';
      }
    }
    function toMash() {
      phase = 'mash';
      mash = { prep: MASH_PREP_SEC, t: 0, taps: 0, mult: 1, done: false, hold: 0 };
      const root = mountDock('la-mash');
      if (root) {
        const tip = el('div', 'la-aimtip', '');
        const b = btn('la-mashbtn prep', '', () => {}, '연타');
        b.addEventListener('pointerdown', (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); tapMash(); });
        b.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); tapMash(); } });
        dockEl.mashTip = tip;
        dockEl.mashBtn = b;
        root.append(tip, b);
        refreshMashUi();
      }
      sfx('step');
    }
    function tapMash() {
      if (!mash || mash.prep > 0 || mash.done || phase !== 'mash' || destroyed) return;
      mash.taps += 1;
      mash.mult = mashMult(mash.taps);
      if (mash.taps % 5 === 0) sfx('step');
      fx.shake = Math.max(fx.shake, 0.08);
      refreshMashUi();
    }
    function endMash() {
      if (!mash || mash.done) return;
      mash.done = true;
      refreshMashUi();
      sfx(mash.taps >= 20 ? 'clear' : 'correct');
    }

    // ---- 비행
    function startFlight() {
      phase = 'flight';
      const capeId = save.capes && save.capes.selected;
      flight = createFlight({
        power: charge.power,
        mult: mash.mult,
        thrusts: thrustCount(charge.correct),
        animal: save.animals.selected,
        padLv: save.pad.power,
        cape: capeId,
        rng: ctx.rng,
      });
      fx.trail.length = 0;
      fx.booms.length = 0;
      sfx('jump');
      const root = mountDock('la-fly');
      if (!root) return;
      const row = el('div', 'la-flyrow');
      const tip = el('div', 'la-tip', '');
      dockEl.flyTip = tip;
      row.appendChild(tip);
      root.appendChild(row);
      refreshFlyBar();
    }
    function refreshFlyBar() {
      if (!dockEl || !dockEl.flyTip || !flight) return;
      const cp = flight.cape && CAPES[flight.cape];
      const z = zoneAt(flight.x);
      const thr = flight.thrustsLeft + (flight.burn > 0 ? 1 : 0);
      dockEl.flyTip.textContent = `${z.icon} ${z.name} · ${cp ? `${cp.emoji} ${cp.name} 글라이딩` : '맨몸 비행'}${thr > 0 ? ` · 🔥재추진 ×${thr}` : ''}`;
    }
    function onLanded() {
      phase = 'landed';
      const d = flight.distance;
      const gain = coinsFor(d, save.animals.selected) + flight.bonusCoins;
      save.coins += gain;
      const record = d > save.best;
      if (record) save.best = d;
      if (d > sessionBest) sessionBest = d;
      persist();
      result = { distance: d, coins: gain, bonus: flight.bonusCoins, record, mult: mash ? mash.mult : 1, taps: mash ? mash.taps : 0, thrusts: thrustCount(charge ? charge.correct : 0) };
      sfx(record ? 'clear' : 'correct');
      const root = mountDock('la-result');
      if (root) {
        const card1 = el('div', 'la-rcard');
        card1.append(
          el('div', 'la-rtitle', `${d}m 비행!`),
          el('div', 'la-rline', `🪙 +${gain}${flight.bonusCoins ? ` (🪙 보너스 +${flight.bonusCoins})` : ''}`),
          el('div', 'la-rline', `정답 ${charge ? charge.correct : 0}개 · 연타 ${result.taps}번 · 🔥재추진 ${result.thrusts}회${record ? ' · 🏆 신기록!' : ''}`),
        );
        const row = el('div', 'la-rbtns');
        row.append(btn('la-quit', '끝내기', finish, '끝내기'), btn('la-go', '🔁 다시 도전', toShop, '다시 도전'));
        root.append(card1, row);
      }
      setScore();
    }
    function toShop() {
      if (destroyed || phase !== 'landed') return;
      phase = 'shop'; flight = null; result = null; charge = null; mash = null; flash = '';
      fx.trail.length = 0; fx.booms.length = 0;
      setScore();
      buildShop();
    }
    function finish() {
      if (ended || destroyed) return;
      ended = true;
      persist();
      ctx.endGame(sessionBest);
    }

    // ------------------------------------------------------------ module
    return {
      get debug() {
        return { get save() { return save; }, get phase() { return phase; }, get charge() { return charge; }, get flight() { return flight; }, get mash() { return mash; }, tapMash, get result() { return result; }, get panel() { return panel; }, get dock() { return dockEl; }, get fx() { return fx; }, get best() { return sessionBest; }, giveCoins(n) { save.coins += n; setScore(); }, startCharge, buildShop };
      },
      start() {
        destroyed = false;
        refreshCapeFitOverrides();
        preloadLaunchSprites(save.animals.selected);
        const h = ctx.hud;
        if (h) {
          if (h.setEnergyVisible) h.setEnergyVisible(false);
          if (h.setChargeEnabled) h.setChargeEnabled(false);
        }
        setScore();
        buildShop();
      },
      update(dt) {
        if (destroyed) return;
        time += dt;
        if (phase === 'charge' && charge) {
          const before = Math.ceil(charge.timeLeft);
          charge.update(dt);
          if (Math.ceil(charge.timeLeft) !== before && charge.timeLeft > 0 && charge.timeLeft <= 3) sfx('step');
          if (charge.done) toMash();
        } else if (phase === 'mash' && mash) {
          if (mash.prep > 0) {
            const before = Math.ceil(mash.prep);
            mash.prep = Math.max(0, mash.prep - dt);
            const after = Math.ceil(mash.prep);
            if (mash.prep <= 0) {
              sfx('magic');
              fx.shake = Math.max(fx.shake, 0.2);
              refreshMashUi();
            } else if (after !== before) {
              sfx('step');
              refreshMashUi();
            }
          } else if (!mash.done) { mash.t += dt; if (mash.t >= MASH_SEC) endMash(); }
          else { mash.hold += dt; if (mash.hold >= MASH_HOLD) startFlight(); }
        } else if ((phase === 'flight' || phase === 'landed') && flight) {
          if (phase === 'flight') {
            flight.update(dt);
            view.flight = flight;
            const evs = flight.drainEvents();
            if (evs.length) {
              fxEvents(fx, evs, view);
              for (const e of evs) {
                if (e.type === 'ring' || e.type === 'box') sfx('correct');
                else if (e.type === 'thrust') sfx('magic');
                else if (e.type === 'hit') sfx('hit');
              }
            }
            refreshFlyBar();
            if (flight.landed) onLanded();
          }
        }
        view.phase = phase; view.charge = charge; view.flight = flight; view.mash = mash; view.result = result;
        fxUpdate(fx, dt, view);
      },
      render() {
        if (destroyed) return;
        view.phase = phase; view.charge = charge; view.flight = flight; view.mash = mash; view.result = result;
        drawLaunch(g, ctx.width, ctx.height, view, fx, time);
      },
      resize() { if (!destroyed) applyDockHeight(false); },
      destroy() {
        destroyed = true;
        drag = null;
        if (canvasEl) {
          canvasEl.removeEventListener('pointerdown', onCanvasDown);
          canvasEl.removeEventListener('pointermove', onCanvasMove);
          canvasEl.removeEventListener('pointerup', onCanvasUp);
          canvasEl.removeEventListener('pointercancel', onCanvasUp);
          if (canvasEl.style) canvasEl.style.cursor = '';
        }
        if (panel) panel.destroy();
        panel = null;
        if (ctx.dock && ctx.dock.replaceChildren) ctx.dock.replaceChildren();
        dockEl = null;
      },
    };
  },
};
