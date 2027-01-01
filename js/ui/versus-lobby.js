// 대결 화면: 방 만들기 / 입장 / 대기실 / 결과. 점수 전달과 재시작은 core/versus가 맡는다.
import { loadIndex as loadIndexDefault, loadSet as loadSetDefault } from '../data/question-sets.js';
import { createHostSession, createGuestSession } from '../core/versus/session.js';
import { peerTransport } from '../core/versus/transport.js';
import { createMatch } from '../core/versus/match.js';
import { MUTATORS } from '../games/obby/tower.js';
import { createBoard, rowText } from './versus-board.js';
import { createIcon } from './pixel-icons.js';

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
const field = (label, ctrl) => { const w = mk('div', 'vs-field'); w.append(mk('span', 'vs-flabel', label), ctrl); return w; };
const foot = (...btns) => { const f = mk('div', 'vs-foot'); f.append(...btns.filter(Boolean)); return f; };

export function mountVersus(root, {
  registry, startGame, stopGame, exit, initialCode, transport = peerTransport,
  loadIndex = loadIndexDefault, loadSet = loadSetDefault, every, wait = (fn, ms) => setTimeout(fn, ms),
}) {
  const el = mk('div', 'vs-screen px-screen');
  root.appendChild(el);
  let session = null, match = null, board = null, wakeLock = null, closed = false, playing = false, host = false, joined = true, players = [], seenPlayers = '';
  const games = versusGames(registry);

  function show(title, ...nodes) {
    el.hidden = false;
    let iconName = 'versus';
    let onClose = leave;
    let bodyNodes = nodes;
    if (nodes[0] && typeof nodes[0] === 'object' && nodes[0]._opt) {
      const opt = nodes[0];
      iconName = opt.icon || iconName;
      onClose = opt.onClose === undefined ? leave : opt.onClose;
      bodyNodes = nodes.slice(1);
    }
    const head = mk('header', 'vs-head');
    const ttlWrap = mk('div', 'vs-head-ttl');
    ttlWrap.append(createIcon(iconName), mk('h2', 'vs-title', title));
    head.appendChild(ttlWrap);
    if (onClose) {
      const x = mk('button', 'vs-x');
      x.type = 'button';
      x.setAttribute('aria-label', '닫기');
      x.appendChild(createIcon('close'));
      x.addEventListener('click', onClose);
      head.appendChild(x);
    }
    const body = mk('div', 'vs-body');
    body.append(...bodyNodes.filter(Boolean));
    el.replaceChildren(head, body);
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
    const cards = mk('div', 'vs-home-cards');

    const hostCard = mk('section', 'vs-card');
    const hostTop = mk('div', 'vs-card-top');
    const hostIco = mk('span', 'vs-card-ico host');
    hostIco.appendChild(createIcon('crown'));
    const hostTxt = mk('div', 'vs-card-txt');
    hostTxt.append(mk('strong', 'vs-card-h', '내가 방장 되기'), mk('p', 'vs-card-p', '게임·문제·시간을 골라 친구를 초대해요'));
    hostTop.append(hostIco, hostTxt);
    hostCard.append(hostTop, button('방 만들기', setupRoom, 'vs-btn'));

    const joinCard = mk('section', 'vs-card');
    const joinTop = mk('div', 'vs-card-top');
    const joinIco = mk('span', 'vs-card-ico join');
    joinIco.appendChild(createIcon('door'));
    const joinTxt = mk('div', 'vs-card-txt');
    joinTxt.append(mk('strong', 'vs-card-h', '친구 방 들어가기'), mk('p', 'vs-card-p', '초대받은 6자리 방 코드로 바로 입장해요'));
    joinTop.append(joinIco, joinTxt);
    joinCard.append(joinTop, button('입장하기', () => joinForm(), 'vs-btn sky'));

    cards.append(hostCard, joinCard);
    show('친구와 대결', { _opt: true, icon: 'versus', onClose: leave },
      cards,
      foot(button('닫기', leave, 'vs-btn sub')));
  }
  const fail = (reason) => {
    const was = playing; reset(); if (was) stopGame();
    const card = mk('div', 'vs-sec vs-center');
    card.appendChild(mk('p', 'vs-note', errorText(reason)));
    show('알림', { _opt: true, icon: 'bolt', onClose: home }, card, foot(button('처음으로', home)));
  };

  // ---- 방장: 설정 ----
  async function setupRoom() {
    show('방 만들기', { _opt: true, icon: 'crown', onClose: home }, mk('div', 'vs-sec vs-center', '불러오는 중...'));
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
    const chips = (label, items, isOn, onPick, opts = {}) => {
      const box = mk('div', 'vs-group');
      const head = mk('div', 'vs-ghead');
      head.appendChild(mk('b', 'vs-label', label));
      if (opts.extra) head.appendChild(opts.extra);
      box.appendChild(head);
      const wrap = mk('div', opts.scroll ? 'vs-chips scroll' : 'vs-chips');
      for (const it of items) wrap.appendChild(button(it.text, () => { onPick(it.id); }, isOn(it.id) ? 'vs-chip on' : 'vs-chip'));
      box.appendChild(wrap);
      return box;
    };
    function draw() {
      const set = (key) => (v) => { st[key] = v; draw(); };
      const obby = st.gameId === 'obby';

      const secGame = mk('section', 'vs-sec');
      secGame.appendChild(chips('게임', games.map((g) => ({ id: g.id, text: g.title })), (id) => id === st.gameId, set('gameId')));

      const secQuiz = mk('section', 'vs-sec');
      secQuiz.appendChild(chips('문제', index.map((s) => ({ id: s.id, text: s.title })), (id) => id === st.setId, pickSet));
      const allOn = st.units.length > 0 && st.picked.size === st.units.length;
      const unitCtrl = mk('div', 'vs-gmeta');
      unitCtrl.appendChild(mk('span', 'vs-gcount', `${st.picked.size}/${st.units.length}`));
      if (st.units.length > 1) {
        unitCtrl.appendChild(button(allOn ? '전체 해제' : '전체 선택', () => {
          if (allOn) st.picked.clear(); else st.units.forEach((u) => st.picked.add(u.id));
          draw();
        }, 'vs-mini'));
      }
      secQuiz.appendChild(chips('단원', st.units.map((u) => ({ id: u.id, text: u.title })), (id) => st.picked.has(id), (id) => { if (!st.picked.delete(id)) st.picked.add(id); draw(); }, { extra: unitCtrl, scroll: st.units.length > 8 }));

      const secRule = mk('section', 'vs-sec');
      secRule.appendChild(chips('시간', [2, 3, 5].map((m) => ({ id: m * 60, text: `${m}분` })), (id) => id === st.sec, set('sec')));
      if (obby) {
        secRule.appendChild(chips('모드', [{ id: 'practice', text: '연습' }, { id: 'hard', text: '못깨는' }], (id) => id === st.mode, set('mode')));
        if (st.mode === 'hard') secRule.appendChild(chips('방해', MUTATORS.map((m) => ({ id: m.kind, text: `${m.emoji} ${m.label}` })), (id) => id === st.kind, set('kind')));
      }
      secRule.appendChild(chips('방장', [{ id: true, text: '나도 참가' }, { id: false, text: '진행만' }], (id) => id === st.play, set('play')));
      if (st.play) secRule.appendChild(field('내 닉네임 (최대 8자)', name));

      const openBtn = button('방 열기', () => open({ ...st, name: name.value }));
      openBtn.disabled = st.picked.size < 1;

      show('방 만들기', { _opt: true, icon: 'crown', onClose: home },
        secGame,
        secQuiz,
        secRule,
        foot(button('뒤로', home, 'vs-btn sub'), openBtn));
    }
    await pickSet(st.setId);
  }

  async function open(st) {
    const units = st.units.map((u) => u.id).filter((id) => st.picked.has(id));
    if (!units.length) return;
    show('방 만들기', { _opt: true, icon: 'crown', onClose: home }, mk('div', 'vs-sec vs-center', '방을 여는 중...'));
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
    const codeCard = mk('section', 'vs-sec vs-code-card');
    codeCard.append(
      mk('span', 'vs-code-lab', '친구에게 이 코드를 알려주세요'),
      mk('div', 'vs-code', session.code),
    );
    const copyBtn = button('링크 복사', () => {
      try { navigator.clipboard.writeText(link).catch(() => {}); } catch (e) { /* 미지원 */ }
      copyBtn.textContent = '복사됨!';
      wait(() => { if (!closed) copyBtn.textContent = '링크 복사'; }, 1400);
    }, 'vs-btn sky');
    codeCard.append(copyBtn, mk('p', 'vs-note vs-link', link));

    const tip = mk('p', 'vs-tip', wakeLock ? '이 화면을 켠 채로 두세요.' : '화면이 꺼지지 않게 두고, 다른 앱으로 넘어가지 마세요.');
    show('대기실', { _opt: true, icon: 'crown', onClose: home },
      codeCard,
      playerList(),
      tip,
      foot(button('방 닫기', home, 'vs-btn sub'), button('시작', () => session.start(cfg))));
  }
  const playerList = () => {
    const box = mk('section', 'vs-sec vs-list');
    box.appendChild(mk('b', 'vs-label', `참가자 ${players.length}명`));
    if (!players.length) box.appendChild(mk('p', 'vs-note', '친구가 들어오기를 기다리는 중...'));
    for (const p of players) {
      const row = mk('div', p.online ? 'vs-player' : 'vs-player off');
      row.append(mk('i', p.online ? 'vs-dot on' : 'vs-dot'), mk('span', '', p.online ? p.name : `${p.name} (끊김)`));
      box.appendChild(row);
    }
    return box;
  };

  // ---- 참가자 ----
  function joinForm(code = '') {
    reset();
    const c = input('vs-in-code', '방 코드 6자리', 6), n = input('vs-in-name', '닉네임 (8자까지)', 8);
    c.value = code;
    const formCard = mk('section', 'vs-sec vs-form');
    formCard.append(field('방 코드 (6자리)', c), field('내 닉네임 (최대 8자)', n));
    show('입장하기', { _opt: true, icon: 'door', onClose: home },
      formCard,
      foot(
        button('뒤로', home, 'vs-btn sub'),
        button('들어가기', () => {
          const room = String(c.value || '').trim().toUpperCase(), nick = String(n.value || '').trim();
          if (room.length !== 6 || !nick) return;
          host = false; joined = true;
          session = createGuestSession({ transport, code: room, name: nick, ...(every ? { every } : {}) });
          listen(session);
          show('대기실', { _opt: true, icon: 'door', onClose: home },
            mk('div', 'vs-sec vs-center', '연결하는 중...'),
            foot(button('나가기', home, 'vs-btn sub')));
        }, 'vs-btn sky'),
      ));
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
      else show('대기실', { _opt: true, icon: 'door', onClose: home },
        mk('p', 'vs-tip', '방장이 시작하면 게임이 열려요.'),
        playerList(),
        foot(button('나가기', home, 'vs-btn sub')));
    }));
    s.on('start', mine(begin));
    s.on('board', mine((m) => {
      if (board) board.update(m.rows, m.left);
      if (playing && !joined) {
        const list = mk('section', 'vs-sec vs-list');
        list.appendChild(mk('b', 'vs-label', '실시간 순위'));
        m.rows.forEach((r) => list.appendChild(mk('div', 'vs-player', rowText(r))));
        show('진행 중', { _opt: true, icon: 'trophy', onClose: home }, list, foot(button('방 닫기', home, 'vs-btn sub')));
      }
    }));
    s.on('end', mine((m) => results(m.rows)));
    s.on('error', mine((m) => fail(m.reason)));
    s.on('hostgone', mine(() => {
      const was = playing;
      reset();
      const back = button('나가기', leave, 'vs-btn sub');
      if (was) { // 하던 게임은 혼자 계속
        const card = mk('div', 'vs-sec vs-center');
        card.appendChild(mk('p', 'vs-note', '게임은 혼자 계속할 수 있어요.'));
        show('방장 연결이 끊겼어요', { _opt: true, icon: 'bolt', onClose: leave }, card, foot(back, button('계속하기', close)));
        playing = true;
      } else show('방장 연결이 끊겼어요', { _opt: true, icon: 'bolt', onClose: leave }, foot(back));
    }));
  }

  function begin(cfg) {
    endMatch();
    playing = true;
    if (!joined) {
      el.hidden = false;
      show('진행 중', { _opt: true, icon: 'trophy', onClose: home },
        mk('div', 'vs-sec vs-center', '곧 시작해요'),
        foot(button('방 닫기', home, 'vs-btn sub')));
      return;
    }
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
      const box = mk('div', 'vs-sec vs-count-card');
      box.appendChild(mk('div', 'vs-code', String(n)));
      show('준비!', { _opt: true, icon: 'bolt', onClose: null }, box);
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
    const list = mk('section', 'vs-sec vs-list');
    list.appendChild(mk('b', 'vs-label', '최종 순위'));
    rows.forEach((r, idx) => {
      const cls = ['vs-player', r.you ? 'me' : '', idx === 0 ? 'top1' : ''].filter(Boolean).join(' ');
      list.appendChild(mk('div', cls, rowText(r)));
    });
    show('결과', { _opt: true, icon: 'trophy', onClose: home },
      list,
      !host && mk('p', 'vs-tip', '방장이 다시 시작하면 이어서 해요.'),
      foot(
        button(host ? '방 닫기' : '나가기', home, 'vs-btn sub'),
        host ? button('한 판 더', () => session.start(lobbyCfg)) : null,
      ));
  }

  if (initialCode) joinForm(String(initialCode).toUpperCase().slice(0, 6)); else home();
  return { close };
}
