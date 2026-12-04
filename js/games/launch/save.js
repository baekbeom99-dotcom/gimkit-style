// 동물 발사: 이 기기(localStorage)에만 저장되는 진행. 모든 접근은 try/catch, 깨진 값은 기본값으로 정리한다.
export const SAVE_KEY = 'gimkit-energy:launch:v1';
export const FIRST_ANIMAL = 'penguin';
export const ANIMAL_IDS = ['penguin', 'cat', 'bunny', 'fox', 'bear', 'dragon', 'unicorn', 'griffin', 'phoenix', 'starlord'];
export const MYTHIC_ANIMAL_IDS = ['unicorn', 'griffin', 'phoenix', 'starlord'];
export const PAD_BONUS_PER_MYTHIC = 3;
export const CAPE_TIER_IDS = ['cloth', 'silk', 'wind', 'phoenix', 'cosmic'];
export const ROCKET_TIER_IDS = ['firework', 'steam', 'turbo', 'plasma', 'starship'];
export const WARP_TIER_IDS = ['portal', 'comet', 'blackhole', 'galaxy'];
export const CAPE_IDS = [...CAPE_TIER_IDS, ...ROCKET_TIER_IDS, ...WARP_TIER_IDS];
export const ITEM_IDS = CAPE_IDS;
export const UPGRADE_MAX = { power: 10, time: 5 };
export const EQUIP_SLOTS = 1;
export const CAPE_OFFSET_LIMIT = 0.35;

export function maxPowerLevel(save) {
  const owned = save && save.animals && Array.isArray(save.animals.owned) ? save.animals.owned : [];
  let extra = 0;
  for (const id of MYTHIC_ANIMAL_IDS) if (owned.includes(id)) extra += PAD_BONUS_PER_MYTHIC;
  return UPGRADE_MAX.power + extra;
}

export function defaultSave() {
  return {
    v: 2, coins: 0, best: 0,
    animals: { owned: [FIRST_ANIMAL], selected: FIRST_ANIMAL },
    capes: { owned: [], selected: null },
    capeOffset: {},
    pad: { power: 0, time: 0 },
  };
}

const nat = (n, max = 1e9) => {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0;
};
const clampOff = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(Math.max(-CAPE_OFFSET_LIMIT, Math.min(CAPE_OFFSET_LIMIT, v)) * 1000) / 1000;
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
  if (raw.capeOffset && typeof raw.capeOffset === 'object') {
    for (const id of ANIMAL_IDS) {
      const o = raw.capeOffset[id];
      if (!o || typeof o !== 'object') continue;
      const dx = clampOff(o.dx), dy = clampOff(o.dy);
      if (dx !== 0 || dy !== 0) s.capeOffset[id] = { dx, dy };
    }
  }
  const p = raw.pad && typeof raw.pad === 'object' ? raw.pad : {};
  s.pad.power = Math.min(nat(p.power), maxPowerLevel(s));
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
