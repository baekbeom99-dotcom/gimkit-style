import test from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, fxUpdate, drawLaunch, ZONES, zoneAt, spritePoseFor, CAPE_FIT, CAPE_STYLE, CAPE_FIT_KEY, resolveCapeFit, refreshCapeFitOverrides } from '../js/games/launch/render.js';
import { createFlight, createCharge } from '../js/games/launch/logic.js';
import { defaultSave, ANIMAL_IDS, CAPE_IDS } from '../js/games/launch/save.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

function recorder() {
  const bad = [];
  let depth = 0, minDepth = 0;
  const num = (v) => typeof v === 'number' && !Number.isFinite(v);
  const g = new Proxy({}, {
    get: (t, k) => {
      if (k === 'createLinearGradient') return () => ({
        addColorStop(stop, col) {
          if (num(stop) || typeof col !== 'string' || col.includes('NaN')) bad.push(['addColorStop', [stop, col]]);
        },
      });
      if (k === 'measureText') return (s) => ({ width: String(s).length * 8 });
      if (k === 'save') return () => { depth++; };
      if (k === 'restore') return () => { depth--; minDepth = Math.min(minDepth, depth); };
      return (...a) => { if (a.some(num)) bad.push([String(k), a]); };
    },
    set: () => true,
  });
  return { g, bad, depth: () => depth, minDepth: () => minDepth };
}

test('zones cover all 8 fantastical biomes and cycle cleanly', () => {
  assert.deepEqual(ZONES.map((z) => z.id), ['snow', 'desert', 'meadow', 'jungle', 'lava', 'dark', 'sky', 'cosmos']);
  assert.equal(zoneAt(0).id, 'snow');
  assert.equal(zoneAt(260).id, 'desert');
  assert.equal(zoneAt(600).id, 'meadow');
  assert.equal(zoneAt(950).id, 'jungle');
  assert.equal(zoneAt(1350).id, 'lava');
  assert.equal(zoneAt(1850).id, 'dark');
  assert.equal(zoneAt(2450).id, 'sky');
  assert.equal(zoneAt(3200).id, 'cosmos');
  assert.equal(zoneAt(3850).id, 'snow');
});

test('spritePoseFor maps shop/charge/mash -> idle, flight -> fly/spin, landed -> land', () => {
  assert.equal(spritePoseFor('shop', null), 'idle');
  assert.equal(spritePoseFor('charge', null), 'idle');
  assert.equal(spritePoseFor('mash', null), 'idle');
  assert.equal(spritePoseFor('flight', { burn: 0, roll: 0 }), 'fly');
  assert.equal(spritePoseFor('flight', { burn: 0.3, roll: 0 }), 'spin');
  assert.equal(spritePoseFor('flight', { burn: 0, roll: 0.4 }), 'spin');
  assert.equal(spritePoseFor('landed', { burn: 0, roll: 1 }), 'land');
});

test('CAPE_FIT covers every animal and 4 poses, and CAPE_STYLE covers all 5 capes', () => {
  for (const aid of ANIMAL_IDS) {
    assert.ok(CAPE_FIT[aid], aid);
    for (const pose of ['idle', 'fly', 'spin', 'land']) {
      const a = CAPE_FIT[aid][pose];
      assert.ok(a && Number.isFinite(a.nx) && Number.isFinite(a.ny) && a.sw > 0 && a.len > 0 && a.flare > 0 && Number.isFinite(a.deg) && Number.isFinite(a.curl));
    }
  }
  for (const cid of ['cloth', 'silk', 'wind', 'phoenix', 'cosmic']) {
    const s = CAPE_STYLE[cid];
    assert.ok(s && Array.isArray(s.grad) && s.grad.length === 3 && s.trim && s.hem);
  }
  const ov = { cat: { fly: { nx: 0.2, ny: -0.25, sw: 0.3, len: 0.5, deg: 40, flare: 2.2, curl: 0.1 } } };
  const resolved = resolveCapeFit('cat', 'fly', ov);
  assert.equal(resolved.nx, 0.2);
  assert.equal(resolved.ny, -0.25);
  assert.equal(resolved.deg, 40);
  const store = { getItem: (k) => (k === CAPE_FIT_KEY ? JSON.stringify(ov) : null) };
  assert.equal(refreshCapeFitOverrides(store).cat.fly.deg, 40);
  refreshCapeFitOverrides(null);
});

test('draws every phase, zone, pad level, and cape without throwing, NaN, or unbalanced save/restore', () => {
  const save = defaultSave();
  save.animals.owned.push('dragon'); save.animals.selected = 'dragon';
  save.capes = { owned: [...CAPE_IDS], selected: 'cosmic' };
  save.pad.power = 10;
  const charge = createCharge({ save }); charge.answer(true); charge.answer(true); charge.answer(true);
  const flight = createFlight({ power: 6, thrusts: 3, cape: 'cosmic', rng: seeded(3) });
  const fx = createFx(seeded(1));
  for (const [w, h] of [[360, 320], [820, 500]]) {
    const { g, bad, depth, minDepth } = recorder();
    const mashPre = { prep: 2.2, t: 0, taps: 0, mult: 1, done: false };
    const mash = { prep: 0, t: 0.4, taps: 7, mult: 1.05, done: false };
    drawLaunch(g, w, h, { phase: 'mash', save, charge, flight, mash: mashPre }, fx, 0.2);
    for (const phase of ['shop', 'charge', 'mash', 'flight', 'landed']) {
      const view = { phase, save, charge, flight, mash, result: { distance: 123, record: true } };
      for (let i = 0; i < 40; i++) {
        if (phase === 'flight' || phase === 'landed') flight.update(1 / 30);
        fxEvents(fx, flight.drainEvents(), view);
        fxUpdate(fx, 1 / 30, view);
        drawLaunch(g, w, h, view, fx, i / 30);
      }
    }
    assert.deepEqual(bad, []);
    assert.equal(depth(), 0, `${w}x${h} save/restore depth`);
    assert.ok(minDepth() >= 0);
  }
  assert.ok(flight.x > 0);
});

test('renders all 8 zones, biome transition blends, all 14 gear tiers, mythic animals, and warp booms cleanly', () => {
  const sampleAnimals = ['penguin', 'dragon', 'unicorn', 'griffin', 'phoenix', 'starlord'];
  for (const x of [0, 225, 525, 960, 1280, 1380, 1780, 1900, 2380, 2500, 3080, 3200, 3780]) {
    for (let i = 0; i < CAPE_IDS.length; i++) {
      const cape = CAPE_IDS[i];
      const aid = sampleAnimals[i % sampleAnimals.length];
      const save = defaultSave();
      save.animals = { owned: [aid], selected: aid };
      save.capes = { owned: [cape], selected: cape };
      save.pad.power = 10;
      const f = createFlight({ power: 10, thrusts: 3, animal: aid, padLv: 10, cape, rng: seeded(4) });
      f.x = x; f.y = 4; f.burn = 0.35; f.spin = 0.5; f.warpFlash = 0.2;
      f.objects = [
        { kind: 'ring', x: x + 22, y: 4, r: 2.4, used: false },
        { kind: 'box', x: x + 36, y: 4.5, r: 1.05, used: false },
      ];
      const fx = createFx(seeded(2));
      fxEvents(fx, [{ type: 'thrust', x, y: 4 }, { type: 'warp', x: x + 5, y: 4, jump: 90 }, { type: 'box', x: x + 10, y: 4, coins: 25 }], { flight: f });
      const { g, bad, depth } = recorder();
      drawLaunch(g, 360, 320, { phase: 'flight', save, flight: f }, fx, 1.2);
      assert.deepEqual(bad, []);
      assert.equal(depth(), 0);
    }
  }
});

test('power-up effect: level per 2 correct, aura and burst draw cleanly', async () => {
  const { fxPowerUp, powerLevel } = await import('../js/games/launch/render.js');
  assert.equal(powerLevel({ correct: 0 }), 0); assert.equal(powerLevel({ correct: 3 }), 1); assert.equal(powerLevel({ correct: 20 }), 10);
  assert.equal(powerLevel(null), 0);
  const { g, bad, depth } = recorder();
  const fx = createFx(seeded(7));
  const charge = createCharge({ save: defaultSave() });
  for (let i = 0; i < 4; i++) charge.answer(true);
  fxPowerUp(fx, powerLevel(charge));
  assert.ok(fx.parts.length > 10 && fx.pops.length === 1);
  const view = { phase: 'charge', save: defaultSave(), charge };
  for (let i = 0; i < 40; i++) { fxUpdate(fx, 1 / 30, view); drawLaunch(g, 360, 320, view, fx, i / 30); }
  assert.deepEqual(bad, []);
  assert.equal(depth(), 0);
});
