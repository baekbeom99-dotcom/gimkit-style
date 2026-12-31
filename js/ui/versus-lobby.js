// 대결 화면: 방 만들기 / 입장 / 대기실 / 결과. 점수 전달과 재시작은 core/versus가 맡는다.
import { loadIndex as loadIndexDefault, loadSet as loadSetDefault } from '../data/question-sets.js';
import { createHostSession, createGuestSession } from '../core/versus/session.js';
import { peerTransport } from '../core/versus/transport.js';
import { createMatch } from '../core/versus/match.js';
import { MUTATORS } from '../games/obby/tower.js';
import { createBoard, rowText } from './versus-board.js';

export const versusGames = (registry) => registry.filter((g) => g.id !== 'titans');

const ERRORS = {
  notfound: '방을 찾을 수 없어요. 코드를 확인해 주세요.',
  dup: '같은 닉네임이 이미 있어요.',
  name: '닉네임은 1~8자로 적어 주세요.',
  full: '방이 가득 찼어요.',
  lib: '대결 기능 파일을 불러오지 못했어요.',
};
const errorText = (reason) => ERRORS[reason] || '연결하지 못했어요. 인터넷을 확인하고 다시 해 주세요.';

const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (text, onClick, cls = 'vs-btn') => { const b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
const input = (cls, placeholder, max) => { const i = mk('input', `vs-input ${cls}`); i.placeholder = placeholder; i.maxLength = max; i.autocomplete = 'off'; return i; };

export function mountVersus(root, {
  registry, startGame, stopGame, exit, initialCode, transport = peerTransport,
  loadIndex = loadIndexDefault, loadSet = loadSetDefault, every, wait = (fn, ms) => setTimeout(fn, ms),
}) {
  const el = mk('div', 'vs-screen');
  root.appendChild(el);
  let session = null, match = null, board = null, wakeLock = null, closed = false, playing = false, host = false, joined = true, players = [], seenPlayers = '';
  const games = versusGames(registry);

  function show(title, ...nodes) {
    el.hidden = false;
    el.replaceChildren(mk('h2', 'vs-title', title), ...nodes.filter(Boolean));
  }
  function endMatch() {
    if (match) match.finish();
    match = null; playing = false;
    if (board) { board.destroy(); board = null; }
  }
  function reset() {
    endMatch();
    if (session) session.close();
    session = null; players = []; seenPlayers = '';
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  }
  function close() {
    if (closed) return;
    closed = true;
    reset();
    el.remove();
  }
  function leave() { const wasPlaying = playing; close(); if (wasPlaying) stopGame(); exit(); }

  function home() {
    reset();
    show('친구와 대결', button('방 만들기', setupRoom), button('입장하기', () => joinForm()), button('닫기', leave, 'vs-btn sub'));
  }
  const fail = (reason) => { const was = playing; reset(); if (was) stopGame(); show('알림', mk('p', 'vs-note', errorText(reason)), button('처음으로', home)); };

  // ---- 방장: 설정 ----
  async function setupRoom() {
    show('방 만들기', mk('p', 'vs-note', '불러오는 중...'));
    let index = [];
    try { index = await loadIndex(); } catch (e) { console.warn(e); }
    if (closed || !index.length) { if (!closed) fail('network'); return; }
    const st = { gameId: games[0].id, setId: index[0].id, units: [], picked: new Set(), sec: 180, mode: 'practice', kind: MUTATORS[0].kind, play: true, name: '방장' };
    const name = input('vs-in-name', '내 닉네임', 8);
    name.value = st.name;

    async function pickSet(id) {
      st.setId = id; st.units = []; st.picked = new Set(); draw();
      let set = null;
      try { set = await loadSet(id, {}); } catch (e) { console.warn(e); }
      if (closed || st.setId !== id || !set) return;
      st.units = set.units && set.units.length
        ? set.units.map((u) => ({ id: String(u.id), title: String(u.title ?? u.id) }))
        : [...new Set((set.items || []).map((i) => String(i.unit)))].map((u) => ({ id: u, title: u }));
      st.picked = new Set(st.units.map((u) => u.id));
      draw();
    }
    const chips = (label, items, isOn, onPick) => {
      const box = mk('div', 'vs-group');
      box.appendChild(mk('b', 'vs-label', label));
      for (const it of items) box.appendChild(button(it.text, () => { onPick(it.id); }, isOn(it.id) ? 'vs-chip on' : 'vs-chip'));
      return box;
    };
    function draw() {
      const set = (key) => (v) => { st[key] = v; draw(); };
      const obby = st.gameId === 'obby';
      show('방 만들기',
        chips('게임', games.map((g) => ({ id: g.id, text: g.title })), (id) => id === st.gameId, set('gameId')),
        chips('문제', index.map((s) => ({ id: s.id, text: s.title })), (id) => id === st.setId, pickSet),
        chips('단원', st.units.map((u) => ({ id: u.id, text: u.title })), (id) => st.picked.has(id), (id) => { if (!st.picked.delete(id)) st.picked.add(id); draw(); }),
        chips('시간', [2, 3, 5].map((m) => ({ id: m * 60, text: `${m}분` })), (id) => id === st.sec, set('sec')),
        obby && chips('모드', [{ id: 'practice', text: '연습' }, { id: 'hard', text: '못깨는' }], (id) => id === st.mode, set('mode')),
        obby && st.mode === 'hard' && chips('방해', MUTATORS.map((m) => ({ id: m.kind, text: `${m.emoji} ${m.label}` })), (id) => id === st.kind, set('kind')),
        chips('방장', [{ id: true, text: '나도 참가' }, { id: false, text: '진행만' }], (id) => id === st.play, set('play')),
        st.play && name,
        button('방 열기', () => open({ ...st, name: name.value })),
        button('뒤로', home, 'vs-btn sub'));
    }
    await pickSet(st.setId);
  }

  async function open(st) {
    const units = st.units.map((u) => u.id).filter((id) => st.picked.has(id));
    if (!units.length) return;
    show('방 만들기', mk('p', 'vs-note', '방을 여는 중...'));
    let s;
    try { s = await createHostSession({ transport, sec: st.sec, ...(every ? { every } : {}) }); } catch (e) { if (!closed) fail(e.message); return; }
    if (closed) { s.close(); return; }
    session = s; host = true; joined = st.play;
    const cfg = { gameId: st.gameId, setId: st.setId, units, mode: st.mode, kind: st.mode === 'hard' ? st.kind : undefined };
    listen(s);
    if (st.play && !s.hostJoin(st.name).ok) { fail('name'); return; }
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* 미지원 */ }
    lobby(cfg);
  }

  let lobbyCfg = null;
  function lobby(cfg = lobbyCfg) {
    lobbyCfg = cfg;
    const link = `${location.origin}${location.pathname}?room=${session.code}`;
    show('대기실',
      mk('div', 'vs-code', session.code),
      mk('p', 'vs-note', link),
      button('링크 복사', () => { try { navigator.clipboard.writeText(link).catch(() => {}); } catch (e) { /* 미지원 */ } }, 'vs-btn sub'),
      mk('p', 'vs-note', wakeLock ? '이 화면을 켠 채로 두세요.' : '화면이 꺼지지 않게 설정하고, 다른 앱으로 넘어가지 마세요.'),
      playerList(),
      button('시작', () => session.start(cfg)),
      button('방 닫기', home, 'vs-btn sub'));
  }
  const playerList = () => {
    const box = mk('div', 'vs-list');
    box.appendChild(mk('b', 'vs-label', `참가자 ${players.length}명`));
    for (const p of players) box.appendChild(mk('div', 'vs-player', p.online ? p.name : `${p.name} (끊김)`));
    return box;
  };

  // ---- 참가자 ----
  function joinForm(code = '') {
    reset();
    const c = input('vs-in-code', '방 코드 6자리', 6), n = input('vs-in-name', '닉네임 (8자까지)', 8);
    c.value = code;
    show('입장하기', c, n, button('들어가기', () => {
      const room = String(c.value || '').trim().toUpperCase(), nick = String(n.value || '').trim();
      if (room.length !== 6 || !nick) return;
      host = false; joined = true;
      session = createGuestSession({ transport, code: room, name: nick, ...(every ? { every } : {}) });
      listen(session);
      show('대기실', mk('p', 'vs-note', '연결하는 중...'), button('나가기', home, 'vs-btn sub'));
    }), button('뒤로', home, 'vs-btn sub'));
  }

  // ---- 진행 ----
  function listen(s) {
    const mine = (fn) => (m) => { if (!closed && session === s) fn(m); };
    s.on('lobby', mine((m) => {
      players = m.players;
      // 방장은 대기 중에도 1초마다 보내므로, 명단이 바뀔 때만 다시 그린다(누르던 버튼이 사라지지 않게)
      const key = JSON.stringify(players);
      if (playing || key === seenPlayers) return;
      seenPlayers = key;
      if (host) { if (s.state === 'lobby') lobby(); }
      else show('대기실', mk('p', 'vs-note', '방장이 시작하면 게임이 열려요.'), playerList(), button('나가기', home, 'vs-btn sub'));
    }));
    s.on('start', mine(begin));
    s.on('board', mine((m) => {
      if (board) board.update(m.rows, m.left);
      if (playing && !joined) show('진행 중', ...m.rows.map((r) => mk('div', 'vs-player', rowText(r))), button('방 닫기', home, 'vs-btn sub'));
    }));
    s.on('end', mine((m) => results(m.rows)));
    s.on('error', mine((m) => fail(m.reason)));
    s.on('hostgone', mine(() => {
      const was = playing;
      reset();
      const back = button('나가기', leave);
      if (was) { // 하던 게임은 혼자 계속
        show('방장 연결이 끊겼어요', mk('p', 'vs-note', '게임은 혼자 계속할 수 있어요.'), button('계속하기', close), back);
        playing = true;
      } else show('방장 연결이 끊겼어요', back);
    }));
  }

  function begin(cfg) {
    endMatch();
    playing = true;
    if (!joined) { el.hidden = false; show('진행 중', mk('p', 'vs-note', '곧 시작해요'), button('방 닫기', home, 'vs-btn sub')); return; }
    const sel = { gameId: cfg.gameId, setId: cfg.setId, units: cfg.units, versus: { mode: cfg.mode, kind: cfg.kind } };
    const mine = createMatch({ session, sel, startGame, wait, onQuit: close_ });
    sel.match = mine;
    match = mine;
    const go = () => {
      if (closed || match !== mine) return;
      el.hidden = true;
      board = createBoard(root);
      startGame(sel);
    };
    if (!cfg.countdown) { go(); return; }
    const count = (n) => {
      if (closed || match !== mine) return;
      if (n === 0) { go(); return; }
      show('준비!', mk('div', 'vs-code', String(n)));
      wait(() => count(n - 1), 1000);
    };
    count(3);
  }
  // 게임 안의 '나가기': 방에서도 나가고 첫 화면은 셸이 띄운다
  function close_() { close(); exit(); }

  function results(rows) {
    const was = playing;
    endMatch();
    seenPlayers = '';
    if (was && joined) stopGame();
    show('결과',
      ...rows.map((r) => mk('div', r.you ? 'vs-player me' : 'vs-player', rowText(r))),
      host ? button('한 판 더', () => session.start(lobbyCfg)) : mk('p', 'vs-note', '방장이 다시 시작하면 이어서 해요.'),
      button(host ? '방 닫기' : '나가기', home, 'vs-btn sub'));
  }

  if (initialCode) joinForm(String(initialCode).toUpperCase().slice(0, 6)); else home();
  return { close };
}
