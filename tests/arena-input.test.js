import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import { createInput, arenaSide } from '../js/core/input.js';

test('arenaSide: left half = left, right half (and exact middle) = right', () => {
  assert.equal(arenaSide(10, 0, 360), 'left');
  assert.equal(arenaSide(179.9, 0, 360), 'left');
  assert.equal(arenaSide(180, 0, 360), 'right');
  assert.equal(arenaSide(350, 0, 360), 'right');
  assert.equal(arenaSide(410, 40, 400), 'right'); // 무대가 왼쪽에서 40px 떨어져 있을 때
  assert.equal(arenaSide(230, 40, 400), 'left');
});

test('arena layout: whole stage is one zone; multi-touch taps each emit once, no dedup', () => {
  const env = installDom();
  const root = new FakeEl();
  const input = createInput(root);
  input.setLayout('arena');
  assert.equal(root.className, 'layout-arena');
  assert.equal(root.children.length, 1);
  const zone = root.children[0];
  zone.rect = { left: 0, top: 0, width: 360, height: 400 };
  const ev = [];
  input.on('left', () => ev.push('L'));
  input.on('right', () => ev.push('R'));
  input.on('tap', (a) => ev.push('t' + a.side));
  // 두 엄지가 번갈아 연타(손가락이 동시에 눌려 있어도 각자 센다)
  zone.dispatch('pointerdown', { pointerId: 1, clientX: 50 });
  zone.dispatch('pointerdown', { pointerId: 2, clientX: 300 });
  zone.dispatch('pointerdown', { pointerId: 3, clientX: 60 });
  zone.dispatch('pointerdown', { pointerId: 3, clientX: 60 }); // 같은 위치 연속 터치도 그대로 센다
  assert.deepEqual(ev, ['L', 'tleft', 'R', 'tright', 'L', 'tleft', 'L', 'tleft']);
  assert.equal(input.held.left && input.held.right, true);
  zone.dispatch('pointerup', { pointerId: 1 });
  assert.equal(input.held.left, true); // 3번 손가락이 아직 누르는 중
  zone.dispatch('pointerup', { pointerId: 3 });
  zone.dispatch('pointerup', { pointerId: 2 });
  assert.equal(input.held.left || input.held.right, false);
  // 키보드
  ev.length = 0;
  env.keydown('ArrowLeft'); env.keyup('ArrowLeft');
  env.keydown('d'); env.keyup('d');
  env.keydown(' '); env.keyup(' ');
  assert.deepEqual(ev, ['L', 'tleft', 'R', 'tright', 'tcenter']);
  input.destroy();
  uninstallDom();
});

test('other layouts do not emit tap; arena zone is dropped on layout change', () => {
  const env = installDom();
  const root = new FakeEl();
  const input = createInput(root);
  const ev = [];
  input.on('tap', () => ev.push('t'));
  input.setLayout('stairs');
  env.keydown('ArrowLeft'); env.keyup('ArrowLeft');
  assert.deepEqual(ev, []);
  input.setLayout('arena');
  input.setLayout('none');
  assert.equal(root.children.length, 0);
  input.destroy();
  uninstallDom();
});
