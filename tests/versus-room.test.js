import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom } from '../js/core/versus/room.js';
import { parseMessage } from '../js/core/versus/protocol.js';

test('room: join rules, best score, reconnect, timer, rank', () => {
  let t = 0; const r = createRoom({ sec: 120, now: () => t });
  assert.equal(r.join('a', '민').ok, true);
  assert.equal(r.join('b', '민').reason, 'dup');
  assert.equal(r.join('c', '  ').reason, 'name');
  assert.equal(r.join('c', '아홉글자가넘는닉네임').reason, 'name');
  r.start(); assert.equal(r.state, 'countdown');
  r.setScore('a', 5); assert.equal(r.board()[0].score, 0);
  t += 3000; r.tick(); assert.equal(r.state, 'play'); assert.equal(r.left, 120);
  r.setScore('a', 7); r.setScore('a', 3); r.setScore('a', -1); r.setScore('a', 1e99); r.setScore('a', 2.5);
  assert.equal(r.board()[0].score, 7);
  r.leave('a'); assert.equal(r.board()[0].online, false);
  assert.equal(r.join('d', '민').ok, true); assert.equal(r.board()[0].score, 7); assert.equal(r.board().length, 1);
  r.join('e', '솔'); r.setScore('e', 7); r.join('f', '별');
  assert.deepEqual(r.board().map((p) => p.rank), [1, 1, 3]);
  t += 200000; r.tick(); assert.equal(r.state, 'done'); assert.equal(r.left, 0);
  r.leave('e'); r.start(); assert.equal(r.board().length, 2); assert.ok(r.board().every((p) => p.score === 0));
});

test('room: full', () => {
  const r = createRoom({ max: 1, now: () => 0 });
  r.join('a', '하나');
  assert.equal(r.join('b', '둘').reason, 'full');
});

test('parseMessage rejects junk', () => {
  assert.equal(parseMessage('{"t":"score","v":"1e99"}'), null);
  assert.equal(parseMessage('{"t":"score","v":-3}'), null);
  assert.equal(parseMessage('{"t":"nope"}'), null);
  assert.equal(parseMessage('null'), null);
  assert.equal(parseMessage('{'), null);
  assert.equal(parseMessage({ t: 'ping' }), null);
  assert.equal(parseMessage(JSON.stringify({ t: 'join', name: 'x'.repeat(5000) })), null);
  assert.deepEqual(parseMessage('{"t":"score","v":12}'), { t: 'score', v: 12 });
});
