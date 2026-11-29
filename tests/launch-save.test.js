import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSave, sanitizeSave, loadSave, writeSave, SAVE_KEY } from '../js/games/launch/save.js';

const mem = (init) => { const m = new Map(init ? [[SAVE_KEY, init]] : []); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m }; };

test('empty / broken storage gives defaults', () => {
  assert.deepEqual(loadSave(mem()), defaultSave());
  assert.deepEqual(loadSave(mem('{not json')), defaultSave());
  assert.deepEqual(loadSave(mem('null')), defaultSave());
  assert.deepEqual(loadSave({ getItem() { throw new Error('denied'); } }), defaultSave());
});

test('writeSave never throws and reports failure', () => {
  assert.equal(writeSave(defaultSave(), { setItem() { throw new Error('full'); } }), false);
});

test('round trip keeps data including selected cape', () => {
  const s = defaultSave();
  s.coins = 123; s.best = 456; s.animals.owned.push('cat'); s.animals.selected = 'cat';
  s.capes.owned.push('silk'); s.capes.selected = 'silk';
  s.capeOffset.cat = { dx: 0.04, dy: -0.06 };
  s.pad.power = 3; s.pad.time = 2;
  const st = mem();
  assert.equal(writeSave(s, st), true);
  assert.deepEqual(loadSave(st), s);
});

test('sanitize clamps garbage and ignores legacy items cleanly', () => {
  const s = sanitizeSave({
    coins: -5, best: 'abc', animals: { owned: ['dragon', 'ghost'], selected: 'cat' },
    capes: { owned: ['silk', 'fake', 'silk'], selected: 'phoenix' },
    capeOffset: { penguin: { dx: 9, dy: -9 }, ghost: { dx: 0.1, dy: 0.1 } },
    pad: { power: 99, time: -1 }, items: { time: 5 }, equipped: ['time'],
  });
  assert.equal(s.coins, 0); assert.equal(s.best, 0);
  assert.deepEqual(s.animals.owned, ['penguin', 'dragon']);
  assert.equal(s.animals.selected, 'penguin');
  assert.deepEqual(s.capes.owned, ['silk']);
  assert.equal(s.capes.selected, null);
  assert.deepEqual(s.capeOffset, { penguin: { dx: 0.35, dy: -0.35 } });
  assert.equal(s.pad.power, 10); assert.equal(s.pad.time, 0);
});
