// 방장/참가자 세션. 이벤트: lobby{players} start{...} board{rows,left} end{rows} error{reason} hostgone{}
import { createRoom } from './room.js';
import { parseMessage } from './protocol.js';
import { makeCode } from './transport.js';

export const SILENT_MS = 15000;
const PING_MS = 2000, BOARD_MS = 1000, TICK_MS = 250, HOST_ID = 'host';

function emitter() {
  const fns = {};
  return {
    on(e, f) { (fns[e] ||= []).push(f); },
    emit(e, m) { for (const f of fns[e] || []) { try { f(m); } catch (err) { console.error(err); } } },
  };
}
const repeat = (every, fn) => { const id = every(fn, TICK_MS); return () => clearInterval(id); };

export async function createHostSession({ transport, rng = Math.random, sec = 180, now = () => Date.now(), every = setInterval }) {
  let code = makeCode(rng), server;
  try { server = await transport.host(code); } catch (e) {
    if (e.message !== 'unavailable-id') throw e;
    code = makeCode(rng); server = await transport.host(code);
  }
  const ev = emitter(), room = createRoom({ sec, now });
  const conns = new Map(); // conn.id -> { conn, joined, seen }
  let cfg = null, lastBoard = 0, ended = true, closed = false;

  const rowsFor = (id) => room.board().map(({ id: pid, ...r }) => (pid === id ? { ...r, you: true } : r));
  const toAll = (make) => {
    for (const c of conns.values()) if (c.joined) c.conn.send(JSON.stringify(make(c.conn.id)));
  };
  const emitAll = (t, extra = {}) => {
    toAll((id) => ({ t, rows: rowsFor(id), ...extra }));
    ev.emit(t, { rows: rowsFor(HOST_ID), ...extra });
  };
  const lobby = () => {
    const players = room.board().map((p) => ({ name: p.name, online: p.online }));
    toAll(() => ({ t: 'lobby', players }));
    ev.emit('lobby', { players });
  };
  const startMsg = () => ({ ...cfg, sec: room.state === 'play' ? room.left : sec, countdown: room.state === 'countdown' });

  function drop(id) {
    const c = conns.get(id);
    if (!c) return;
    conns.delete(id);
    room.leave(id);
    c.conn.close();
    if (!closed) lobby();
  }

  function receive(c, raw) {
    const m = parseMessage(raw);
    if (!m) return;
    c.seen = now();
    if (m.t === 'join' && !c.joined) {
      room.tick();
      const r = room.join(c.conn.id, m.name);
      if (!r.ok) { c.conn.send(JSON.stringify({ t: 'reject', reason: r.reason })); setTimeout(() => drop(c.conn.id), 200); return; }
      c.joined = true;
      lobby();
      if (cfg && (room.state === 'countdown' || room.state === 'play')) c.conn.send(JSON.stringify({ t: 'start', ...startMsg() }));
    } else if (m.t === 'score' && c.joined) room.setScore(c.conn.id, m.v);
  }

  server.onConn((conn) => {
    const c = { conn, joined: false, seen: now() };
    conns.set(conn.id, c);
    conn.onData((raw) => receive(c, raw));
    conn.onClose(() => drop(conn.id));
  });

  function tick() {
    if (closed) return;
    const t = now();
    for (const [id, c] of [...conns]) if (t - c.seen > SILENT_MS) drop(id);
    room.tick();
    if (room.state === 'done' && !ended) { ended = true; emitAll('end'); return; }
    if (t - lastBoard >= BOARD_MS) {
      lastBoard = t;
      if (room.state === 'play' || room.state === 'countdown') emitAll('board', { left: room.left });
      else if (room.state === 'lobby') lobby(); // 대기 중에도 살아 있음을 알림
      else toAll((id) => ({ t: 'end', rows: rowsFor(id) })); // 결과 화면에서도 살아 있음을 알림(참가자는 첫 번째만 반영)
    }
  }
  const stop = repeat(every, tick);

  return {
    code, on: ev.on, tick,
    get state() { return room.state; },
    hostJoin(name) { const r = room.join(HOST_ID, name); if (r.ok) lobby(); return r; },
    report(v) { room.setScore(HOST_ID, v); },
    start(next) {
      if (!room.start()) return false;
      cfg = next; ended = false; lastBoard = now();
      toAll(() => ({ t: 'start', ...startMsg() }));
      ev.emit('start', startMsg());
      return true;
    },
    close() { if (closed) return; closed = true; stop(); server.close(); },
  };
}

export function createGuestSession({ transport, code, name, now = () => Date.now(), every = setInterval }) {
  const ev = emitter();
  let conn = null, seen = now(), lastPing = 0, closed = false, ended = false, stop = () => {};

  function close() {
    if (closed) return;
    closed = true; stop();
    if (conn) conn.close();
  }
  const gone = () => { if (closed) return; close(); ev.emit('hostgone', {}); };

  function tick() {
    if (closed || !conn) return;
    const t = now();
    if (t - seen > SILENT_MS) { gone(); return; }
    if (t - lastPing >= PING_MS) { lastPing = t; conn.send('{"t":"ping"}'); }
  }

  transport.join(code).then((c) => {
    if (closed) { c.close(); return; }
    conn = c; seen = now();
    c.onData((raw) => {
      const m = parseMessage(raw);
      if (!m || closed) return;
      seen = now();
      const { t, ...body } = m;
      if (t === 'reject') { close(); ev.emit('error', { reason: body.reason }); return; }
      if (t === 'end') { if (ended) return; ended = true; }
      if (t === 'start') ended = false;
      if (t === 'lobby' || t === 'start' || t === 'board' || t === 'end') ev.emit(t, body);
    });
    c.onClose(gone);
    c.send(JSON.stringify({ t: 'join', name }));
    stop = repeat(every, tick);
  }).catch((e) => { if (!closed) { closed = true; ev.emit('error', { reason: e.message || 'network' }); } });

  return { on: ev.on, tick, close, report(v) { if (conn && !closed) conn.send(JSON.stringify({ t: 'score', v })); } };
}
