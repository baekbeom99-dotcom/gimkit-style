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

test('round trip keeps data', () => {
  const s = defaultSave();
  s.coins = 123; s.best = 456; s.animals.owned.push('cat'); s.animals.selected = 'cat';
  s.pad.power = 3; s.items = { time: 2, jump: 1 }; s.equipped = ['time', 'jump'];
  const st = mem();
  assert.equal(writeSave(s, st), true);
  assert.deepEqual(loadSave(st), s);
});

test('sanitize clamps garbage', () => {
  const s = sanitizeSave({
    coins: -5, best: 'abc', animals: { owned: ['dragon', 'ghost'], selected: 'cat' },
    pad: { power: 99, time: -1 }, items: { time: 1000, nope: 3, jump: 'x' }, equipped: ['time', 'time', 'jump', 'rocket'],
  });
  assert.equal(s.coins, 0); assert.equal(s.best, 0);
  assert.deepEqual(s.animals.owned, ['penguin', 'dragon']);
  assert.equal(s.animals.selected, 'penguin');
  assert.equal(s.pad.power, 10); assert.equal(s.pad.time, 0);
  assert.deepEqual(s.items, { time: 99 });
  assert.deepEqual(s.equipped, ['time', 'jump']);
});
