import test from 'node:test';
import assert from 'node:assert/strict';
import { createHostSession, createGuestSession } from '../js/core/versus/session.js';
import { makeCode } from '../js/core/versus/transport.js';
import { fakeNet, flush } from './versus-fake.mjs';

const none = () => 0;
const collect = (s) => { const log = {}; for (const e of ['lobby', 'start', 'board', 'end', 'error', 'hostgone']) s.on(e, (m) => { (log[e] ||= []).push(m); }); return log; };
const cfg = { gameId: 'stairs', setId: 'gugudan', units: ['2'] };

async function setup() {
  let t = 0;
  const clock = () => t;
  const net = fakeNet();
  const host = await createHostSession({ transport: net, sec: 120, now: clock, every: none });
  const h = collect(host);
  const guest = createGuestSession({ transport: net, code: host.code, name: '솔', now: clock, every: none });
  const g = collect(guest);
  await flush();
  return { net, host, guest, h, g, clock, pass: async (ms) => { // 실제처럼 5초 이하 간격으로 ping/tick
    for (let left = ms; left > 0; left -= 1000) { t += Math.min(1000, left); guest.tick(); await flush(); host.tick(); await flush(); }
  } };
}

test('code: 6 chars without confusing letters', () => {
  for (let i = 0; i < 50; i++) assert.match(makeCode(Math.random), /^[2-9A-HJ-NP-Z]{6}$/);
});

test('join, start, score, board, end, host gone', async () => {
  const { host, guest, h, g, pass } = await setup();
  host.hostJoin('방장'); await flush();
  assert.equal(h.lobby.at(-1).players.length, 2);
  assert.equal(g.lobby.at(-1).players.length, 2);
  host.start(cfg); await flush();
  assert.equal(g.start[0].gameId, 'stairs'); assert.equal(g.start[0].sec, 120); assert.equal(h.start.length, 1);
  await pass(3000);
  guest.report(5); host.report(2); await flush();
  await pass(1000);
  assert.deepEqual(g.board.at(-1).rows.map((r) => [r.name, r.score]), [['솔', 5], ['방장', 2]]);
  assert.equal(g.board.at(-1).rows[0].you, true);
  await pass(200000);
  assert.equal(g.end.length, 1); assert.equal(h.end.length, 1);
  await pass(1000);
  assert.equal(g.end.length, 1);
  host.close(); await flush();
  assert.equal(g.hostgone.length, 1);
});

test('late joiner gets start with remaining seconds', async () => {
  const { net, host, clock, pass } = await setup();
  host.start(cfg); await pass(3000); await pass(20000);
  const late = createGuestSession({ transport: net, code: host.code, name: '늦', now: clock, every: none });
  const g = collect(late); await flush();
  assert.equal(g.start[0].sec, 100);
});

test('unknown code and rejected name give error, not hostgone', async () => {
  const { net, host, clock } = await setup();
  const a = createGuestSession({ transport: net, code: 'ZZZZZZ', name: '솔', now: clock, every: none });
  const la = collect(a);
  const b = createGuestSession({ transport: net, code: host.code, name: '솔', now: clock, every: none });
  const lb = collect(b);
  await flush(); await flush();
  assert.equal(la.error[0].reason, 'notfound');
  assert.equal(lb.error[0].reason, 'dup');
  assert.equal(lb.hostgone, undefined);
});

test('silent host and silent guest are detected by timeout', async () => {
  const { host, guest, h, g, clock } = await setup();
  let t = 0;
  host.start(cfg);
  // 방장만 시간이 흐르고 참가자의 ping이 없으면 오프라인
  const net2 = fakeNet();
  const host2 = await createHostSession({ transport: net2, sec: 60, now: () => t, every: none });
  const guest2 = createGuestSession({ transport: net2, code: host2.code, name: '별', now: () => t, every: none });
  const g2 = collect(guest2), h2 = collect(host2);
  await flush();
  host2.start(cfg); t = 20000; host2.tick(); await flush();
  assert.equal(h2.board.at(-1).rows[0].online, false);
  t = 60000; guest2.tick(); await flush();
  assert.equal(g2.hostgone.length, 1);
});
