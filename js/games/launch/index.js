// 동물 발사: 충전(문제 풀이) -> 연타 -> 자동 비행(아이템으로 개입) -> 코인으로 성장. 진행은 이 기기에만 저장.
// 로직은 logic.js(순수) / 저장은 save.js / 그리기는 render.js. 이 파일은 단계 전환, dock(DOM), 퀴즈 연결만 한다.
import {
  ANIMALS, ITEMS, buyAnimal, selectAnimal, buyUpgrade, buyItem, toggleEquip, upgradeCost, chargeSeconds,
  createCharge, mashMult, MASH_SEC, thrustCount, createFlight, coinsFor,
} from './logic.js';
import { loadSave, writeSave, ANIMAL_IDS, ITEM_IDS, UPGRADE_MAX } from './save.js';
import { createFx, fxEvents, fxUpdate, fxPowerUp, powerLevel, POWER_STEP, drawLaunch } from './render.js';
import { mountQuizPanel } from '../../ui/quiz-panel.js';

const MASH_HOLD = 0.8;
// 단계별 dock 높이: 상점은 카드가 필요해 크고, 충전/비행은 위 게임 화면을 최대한 넓게 쓰도록 작게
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
  title: '동물 발사',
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

    // ---- 상점
    const itemCount = (id) => save.items[id] || 0;
    function say(t) { flash = t; }
    function buildShop() {
      const root = mountDock('la-shop');
      if (!root) return;
      const top = el('div', 'la-top');
      top.append(el('div', 'la-coins', `🪙 ${save.coins}`));
      const tabs = el('div', 'la-tabs');
      [['animals', '🐾 동물'], ['upgrades', '⚙ 강화'], ['items', '🎒 아이템']].forEach(([id, label]) => {
        const b = btn('la-tab' + (tab === id ? ' on' : ''), label, () => { tab = id; flash = ''; buildShop(); });
        tabs.appendChild(b);
      });
      top.appendChild(tabs);
      const cards = el('div', 'la-cards');
      if (tab === 'animals') ANIMAL_IDS.forEach((id) => cards.appendChild(animalCard(id)));
      else if (tab === 'upgrades') ['power', 'time'].forEach((k) => cards.appendChild(upgradeCard(k)));
      else ITEM_IDS.forEach((id) => cards.appendChild(itemCard(id)));
      const bottom = el('div', 'la-bottom');
      const msg = el('div', 'la-msg', flash || equipText());
      const go = btn('la-go', '🚀 충전 시작!', startCharge, '충전 시작');
      const quit = btn('la-quit', '끝내기', finish, '끝내기');
      bottom.append(quit, msg, go);
      root.append(top, cards, bottom);
    }
    const equipText = () => (save.equipped.length ? `장착: ${save.equipped.map((id) => ITEMS[id].emoji).join(' ')}` : '아이템을 사서 장착해요');
    function card(cls, emoji, title, sub, price, can, onClick) {
      const c = btn('la-card ' + cls + (can ? ' can' : ''), '', onClick);
      c.append(el('div', 'la-emo', emoji), el('div', 'la-ct', title), el('div', 'la-cs', sub), el('div', 'la-cp', price));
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
      const title = kind === 'power' ? '발사대 파워' : '충전 시간';
      const sub = kind === 'power' ? `Lv.${lv} · +${lv * 8}%` : `Lv.${lv} · ${chargeSeconds(save)}초`;
      return card(full ? 'owned' : '', kind === 'power' ? '💥' : '⏱', title, sub, full ? 'MAX' : `🪙${cost}`, !full && save.coins >= cost, () => {
        if (buyUpgrade(save, kind)) { sfx('correct'); say(`${title} 레벨 업!`); } else { sfx('wrong'); say(full ? '최고 레벨이에요' : '코인이 부족해요'); }
        persist(); setScore(); buildShop();
      });
    }
    function itemCard(id) {
      const it = ITEMS[id], n = itemCount(id), eq = save.equipped.includes(id);
      const sub = `${it.desc}${it.kind === 'fly' ? ' (비행 중)' : ''}`;
      const c = card(eq ? 'sel' : '', it.emoji, `${it.name} ×${n}`, sub, `🪙${it.cost}`, save.coins >= it.cost, () => {
        if (buyItem(save, id)) { sfx('correct'); say(`${it.name} 구매!`); } else { sfx('wrong'); say(save.coins < it.cost ? '코인이 부족해요' : '더 살 수 없어요'); }
        persist(); setScore(); buildShop();
      });
      if (n > 0) {
        const e = btn('la-eq' + (eq ? ' on' : ''), eq ? '장착됨' : '장착', (ev) => {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          if (toggleEquip(save, id)) sfx('step'); else { sfx('wrong'); say('장착은 2개까지예요'); }
          persist(); buildShop();
        });
        c.appendChild(e);
      }
      return c;
    }

    // ---- 충전
    function startCharge() {
      if (destroyed || phase !== 'shop') return;
      charge = createCharge({ save });
      persist();
      phase = 'charge';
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
      i.textContent = `맞힌 문제 ${charge.correct}개 · 🔥 ${charge.combo}연속${lv ? ` · 🔥추진 ×${lv}` : ''}${charge.shield ? ' · 🛡' : ''}`;
    }
    function toMash() {
      phase = 'mash';
      mash = { t: 0, taps: 0, mult: 1, done: false, hold: 0 };
      const root = mountDock('la-mash');
      if (root) {
        root.append(el('div', 'la-aimtip', `${MASH_SEC}초 동안 마구 눌러요! 많이 누를수록 빨리 날아가요`));
        const b = btn('la-mashbtn', '👆 연타!', () => {}, '연타');
        // click보다 빠른 pointerdown으로 센다(빠른 연타에서 누락 방지)
        b.addEventListener('pointerdown', (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); tapMash(); });
        b.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); tapMash(); } });
        dockEl.mashBtn = b;
        root.appendChild(b);
      }
      sfx('magic');
    }
    function tapMash() {
      if (!mash || mash.done || phase !== 'mash' || destroyed) return;
      mash.taps += 1;
      mash.mult = mashMult(mash.taps);
      if (mash.taps % 5 === 0) sfx('step');
      fx.shake = Math.max(fx.shake, 0.08);
    }
    function endMash() {
      if (!mash || mash.done) return;
      mash.done = true;
      if (dockEl && dockEl.mashBtn) dockEl.mashBtn.disabled = true;
      sfx(mash.taps >= 20 ? 'clear' : 'correct');
    }

    // ---- 비행
    function startFlight() {
      phase = 'flight';
      flight = createFlight({ power: charge.power, mult: mash.mult, thrusts: thrustCount(charge.correct), animal: save.animals.selected, padLv: save.pad.power, rng: ctx.rng });
      fx.trail.length = 0;
      sfx('jump');
      const root = mountDock('la-fly');
      if (!root) return;
      const row = el('div', 'la-flyrow');
      const flyItems = save.equipped.filter((id) => ITEMS[id] && ITEMS[id].kind === 'fly' && itemCount(id) > 0);
      if (!flyItems.length) row.appendChild(el('div', 'la-tip', '날아가는 모습을 구경해요! 🎬'));
      flyItems.forEach((id) => {
        const b = btn('la-fbtn', `${ITEMS[id].emoji} ${ITEMS[id].name}  ×${itemCount(id)}`, () => useFlyItem(id, b), ITEMS[id].name);
        row.appendChild(b);
      });
      root.appendChild(row);
    }
    function useFlyItem(id, b) {
      if (!flight || phase !== 'flight' || destroyed) return;
      if (!flight.useItem(id)) { sfx('wrong'); return; }
      save.items[id] = Math.max(0, itemCount(id) - 1);
      if (!save.items[id]) { delete save.items[id]; save.equipped = save.equipped.filter((x) => x !== id); }
      persist();
      if (b) { b.disabled = true; b.classList.add('used'); }
      sfx('magic');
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
          el('div', 'la-rline', `🪙 +${gain}${flight.bonusCoins ? ` (🎁 ${flight.bonusCoins} 포함)` : ''}`),
          el('div', 'la-rline', `정답 ${charge ? charge.correct : 0}개 · 연타 ${result.taps}번 · 🔥추진 ${result.thrusts}회${record ? ' · 🏆 신기록!' : ''}`),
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
      fx.trail.length = 0;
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
          if (!mash.done) { mash.t += dt; if (mash.t >= MASH_SEC) endMash(); }
          else { mash.hold += dt; if (mash.hold >= MASH_HOLD) startFlight(); }
        } else if ((phase === 'flight' || phase === 'landed') && flight) {
          if (phase === 'flight') {
            flight.update(dt);
            view.flight = flight;
            const evs = flight.drainEvents();
            if (evs.length) { fxEvents(fx, evs, view); for (const e of evs) { if (e.type === 'ring' || e.type === 'box') sfx('correct'); else if (e.type === 'hit') sfx('hit'); } }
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
        if (panel) panel.destroy();
        panel = null;
        if (ctx.dock && ctx.dock.replaceChildren) ctx.dock.replaceChildren();
        dockEl = null;
      },
    };
  },
};
