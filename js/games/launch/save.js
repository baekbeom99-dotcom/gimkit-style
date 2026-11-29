// 동물 발사: 이 기기(localStorage)에만 저장되는 진행. 모든 접근은 try/catch, 깨진 값은 기본값으로 정리한다.
export const SAVE_KEY = 'gimkit-energy:launch:v1';
export const FIRST_ANIMAL = 'penguin';
export const ANIMAL_IDS = ['penguin', 'cat', 'bunny', 'fox', 'bear', 'dragon'];
export const CAPE_IDS = ['cloth', 'silk', 'wind', 'phoenix', 'cosmic'];
export const ITEM_IDS = CAPE_IDS;
export const UPGRADE_MAX = { power: 10, time: 5 };
export const EQUIP_SLOTS = 1;

export function defaultSave() {
  return {
    v: 2, coins: 0, best: 0,
    animals: { owned: [FIRST_ANIMAL], selected: FIRST_ANIMAL },
    capes: { owned: [], selected: null },
    pad: { power: 0, time: 0 },
  };
}

const nat = (n, max = 1e9) => {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0;
};

export function sanitizeSave(raw) {
  const s = defaultSave();
  if (!raw || typeof raw !== 'object') return s;
  s.coins = nat(raw.coins);
  s.best = nat(raw.best);
  const a = raw.animals && typeof raw.animals === 'object' ? raw.animals : {};
  const owned = Array.isArray(a.owned) ? a.owned.filter((id) => ANIMAL_IDS.includes(id)) : [];
  s.animals.owned = [...new Set([FIRST_ANIMAL, ...owned])];
  s.animals.selected = s.animals.owned.includes(a.selected) ? a.selected : FIRST_ANIMAL;
  const cp = raw.capes && typeof raw.capes === 'object' ? raw.capes : {};
  const ownedCapes = Array.isArray(cp.owned) ? cp.owned.filter((id) => CAPE_IDS.includes(id)) : [];
  s.capes.owned = [...new Set(ownedCapes)];
  s.capes.selected = s.capes.owned.includes(cp.selected) ? cp.selected : null;
  const p = raw.pad && typeof raw.pad === 'object' ? raw.pad : {};
  s.pad.power = Math.min(nat(p.power), UPGRADE_MAX.power);
  s.pad.time = Math.min(nat(p.time), UPGRADE_MAX.time);
  return s;
}

export function loadSave(storage = globalThis.localStorage) {
  try {
    const txt = storage.getItem(SAVE_KEY);
    return txt ? sanitizeSave(JSON.parse(txt)) : defaultSave();
  } catch { return defaultSave(); }
}

export function writeSave(save, storage = globalThis.localStorage) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch { return false; }
}
