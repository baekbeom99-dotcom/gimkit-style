import test from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, fxUpdate, drawLaunch } from '../js/games/launch/render.js';
import { createFlight, createCharge } from '../js/games/launch/logic.js';
import { defaultSave } from '../js/games/launch/save.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

function recorder() {
  const bad = [];
  const num = (v) => typeof v === 'number' && !Number.isFinite(v);
  const g = new Proxy({}, {
    get: (t, k) => {
      if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (k === 'measureText') return (s) => ({ width: String(s).length * 8 });
      return (...a) => { if (a.some(num)) bad.push([String(k), a]); };
    },
    set: () => true,
  });
  return { g, bad };
}

test('draws every phase without throwing or NaN, in narrow and wide sizes', () => {
  const save = defaultSave(); save.animals.owned.push('dragon'); save.animals.selected = 'dragon'; save.pad.power = 6;
  const charge = createCharge({ save }); charge.answer(true); charge.answer(true); charge.answer(true);
  const flight = createFlight({ power: 6, rng: seeded(3) });
  const fx = createFx(seeded(1));
  for (const [w, h] of [[360, 320], [820, 500]]) {
    const { g, bad } = recorder();
    const mash = { t: 0.4, taps: 7, mult: 1.05, done: false };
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
  }
  assert.ok(flight.x > 0);
});

test('finished mash gauge, thrusting flight and extreme values do not break drawing', () => {
  const { g, bad } = recorder();
  const fx = createFx(seeded(2));
  const view = { phase: 'mash', save: defaultSave(), mash: { t: 9, taps: 999, mult: 1.25, done: true } };
  drawLaunch(g, 360, 300, view, fx, 0);
  const f = createFlight({ power: 500, mult: 3, thrusts: 4, animal: 'dragon', padLv: 10, rng: seeded(4) });
  for (let i = 0; i < 90; i++) { f.update(1 / 30); fxEvents(fx, f.drainEvents(), { flight: f }); fxUpdate(fx, 1 / 30, { phase: 'flight', flight: f }); drawLaunch(g, 360, 300, { phase: 'flight', save: defaultSave(), flight: f }, fx, i / 30); }
  assert.deepEqual(bad, []);
});

test('power-up effect: level per 2 correct, aura and burst draw cleanly', async () => {
  const { fxPowerUp, powerLevel } = await import('../js/games/launch/render.js');
  assert.equal(powerLevel({ correct: 0 }), 0); assert.equal(powerLevel({ correct: 3 }), 1); assert.equal(powerLevel({ correct: 20 }), 10);
  assert.equal(powerLevel(null), 0);
  const { g, bad } = recorder();
  const fx = createFx(seeded(7));
  const charge = createCharge({ save: defaultSave() });
  for (let i = 0; i < 4; i++) charge.answer(true);
  fxPowerUp(fx, powerLevel(charge));
  assert.ok(fx.parts.length > 10 && fx.pops.length === 1);
  const view = { phase: 'charge', save: defaultSave(), charge };
  for (let i = 0; i < 40; i++) { fxUpdate(fx, 1 / 30, view); drawLaunch(g, 360, 300, view, fx, i / 30); }
  assert.deepEqual(bad, []);
});
