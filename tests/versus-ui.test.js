import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import { createBoard } from '../js/ui/versus-board.js';
import { mountVersus, versusGames } from '../js/ui/versus-lobby.js';
import { fakeNet, flush } from './versus-fake.mjs';
import registry from './versus-registry.mjs';

test('board shows names as text, top 3 and my rank', () => {
  installDom();
  const root = new FakeEl();
  const b = createBoard(root);
  const rows = ['<img>', '둘', '셋', '나'].map((name, i) => ({ name, score: 10 - i, online: true, rank: i + 1, you: i === 3 }));
  b.update(rows, 65);
  assert.equal(root.find('vs-row').length, 4);
  assert.match(root.textContent, /<img>/);
  assert.match(root.textContent, /1:05/);
  b.destroy(); assert.equal(root.children.length, 0);
  uninstallDom();
});

test('titans is not offered', () => {
  assert.deepEqual(versusGames(registry).map((g) => g.id), ['jump', 'stairs']);
});

test('host creates a room, a guest joins, both start the game', async () => {
  installDom();
  globalThis.location = { origin: 'https://x.test', pathname: '/app/' };
  const net = fakeNet();
  const press = (root, label) => {
    const all = []; const walk = (n) => { if (n.tagName === 'BUTTON' && n.textContent === label) all.push(n); n.children.forEach(walk); }; walk(root);
    assert.ok(all.length, `button ${label}`); all[0].dispatch('click');
  };
  const mk = () => {
    const root = new FakeEl(), started = [];
    const ui = mountVersus(root, {
      registry, transport: net, startGame: (s) => started.push(s), stopGame() {}, exit() {}, every: () => 0, wait: (fn) => fn(),
      loadIndex: async () => [{ id: 'gugudan', title: '구구단' }], loadSet: async () => ({ items: [{ unit: '2' }, { unit: '3' }] }),
    });
    return { root, started, ui };
  };
  const host = mk();
  press(host.root, '방 만들기'); await flush();
  press(host.root, '방 열기'); await flush();
  const code = host.root.find('vs-code')[0].textContent;
  const guest = mk();
  press(guest.root, '입장하기');
  guest.root.find('vs-in-code')[0].value = code.toLowerCase();
  guest.root.find('vs-in-name')[0].value = '솔';
  press(guest.root, '들어가기'); await flush(); await flush();
  assert.match(host.root.textContent, /솔/);
  press(host.root, '시작'); await flush();
  assert.equal(host.started.length, 1); assert.equal(guest.started.length, 1);
  assert.equal(guest.started[0].gameId, 'jump');
  assert.deepEqual(guest.started[0].units, ['2', '3']);
  assert.ok(guest.started[0].match);
  host.ui.close(); await flush();
  assert.match(guest.root.textContent, /방장 연결이 끊겼어요/);
  guest.ui.close();
  uninstallDom(); delete globalThis.location;
});
