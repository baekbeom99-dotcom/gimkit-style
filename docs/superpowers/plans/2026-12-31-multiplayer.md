# 다자간 실시간 대결 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 태블릿 브라우저가 방장이 되어 타이탄 러시를 뺀 6개 게임으로 실시간 점수 대결을 한다.

**Architecture:** 방장 브라우저의 `room.js`(순수 로직)가 참가자·시간·순위를 관리하고, `transport.js`가 PeerJS(WebRTC)를 감싼다. 셸(`main.js`)은 대결 중 1초마다 게임의 `score()`를 읽어 보내고, 게임이 끝나면 결과 화면 대신 다시 시작한다.

**Tech Stack:** 바닐라 JS ES 모듈, 빌드 없음, `node --test`, PeerJS·QR 생성 라이브러리(`js/vendor/`에 저장).

**Spec:** `docs/superpowers/specs/2026-12-31-multiplayer-design.md`

## Global Constraints
- 정적 사이트(GitHub Pages) 그대로. 서버 코드·빌드 단계 없음.
- 닉네임 1~8자, `textContent`로만 출력, 저장하지 않음.
- 최대 30명, 제한 시간 2·3·5분(기본 3분).
- 대결 중 애니멀X는 저장을 읽지도 쓰지도 않음.
- 타이탄 러시는 대상에서 제외.
- 라이브러리 내려받기 전에 파일 이름·출처·크기를 알리고 허락받음. 커밋·푸시는 사용자가 말할 때만(각 Task의 커밋 단계도 같음).

## Review Focus
1. 게임이 시작 직후 바로 끝남: 재시작이 겹치지 않고 1번만 일어나야 함 (Task 4).
2. 태블릿이 잠깐 백그라운드로 감: 남은 시간은 방장 시계 기준으로 계속 줄어야 함 (Task 1).
3. 같은 닉네임 두 명 동시 접속: 두 번째는 거절해야 함 (Task 1).
4. 엉뚱하거나 큰 메시지(`score: "1e99"`, 음수): 무시해야 함 (Task 1).
5. 방장이 나감: 참가자가 멈춘 화면에 갇히지 않고 안내를 봐야 함 (Task 2).

---

### Task 0: 연결 시험 (가장 큰 위험 먼저)
**Files:** Create `js/vendor/peerjs.min.js`, `preview-versus.html`; Modify `THIRD-PARTY-NOTICES.md`

- [ ] 허락을 받고 PeerJS 배포 파일을 버전 고정으로 내려받고 라이선스를 적는다.
- [ ] `preview-versus.html`: 버튼 `방 만들기`(코드 표시) / 코드 입력 `접속`, 연결되면 1초마다 숫자를 주고받아 표시.
- [ ] 아이패드↔갤럭시를 양방향으로, 같은 Wi-Fi와 휴대폰 데이터망에서 시험해 결과를 설계 문서에 기록. HTTPS 주소가 필요하므로 배포 여부를 사용자에게 묻는다.
- [ ] 같은 Wi-Fi에서도 실패하면 여기서 멈추고 Cloudflare 방식을 다시 상의한다.

### Task 1: 방 로직과 메시지 검증
**Files:** Create `js/core/versus/room.js`, `js/core/versus/protocol.js`; Test `tests/versus-room.test.js`

**Interfaces (Produces):**
- `parseMessage(raw): {t, ...} | null` — `join{name}`, `score{v}`, `lobby{players}`, `start{gameId,setId,units,sec,mode,kind}`, `board{rows,left}`, `end{rows}`, `reject{reason}`
- `createRoom({sec=180, max=30, now}): room`
  - `room.join(id, name) -> {ok, reason?}` (`'name'|'full'|'dup'`)
  - `room.leave(id)`, `room.setScore(id, v)`, `room.start()`, `room.tick()`
  - `room.state: 'lobby'|'countdown'|'play'|'done'`, `room.left: number`(초), `room.board(): [{id,name,score,online,rank}]`

- [ ] 실패하는 테스트 작성:
```js
let t = 0; const r = createRoom({ sec: 120, now: () => t });
assert.equal(r.join('a', '민').ok, true);
assert.equal(r.join('b', '민').reason, 'dup');
assert.equal(r.join('c', '  ').reason, 'name');
r.start(); t += 3000; r.tick(); assert.equal(r.state, 'play');
r.setScore('a', 7); r.setScore('a', 3); assert.equal(r.board()[0].score, 7); // 최고 점수 유지
r.setScore('a', -1); r.setScore('a', 1e99); assert.equal(r.board()[0].score, 7);
r.leave('a'); assert.equal(r.board()[0].online, false);
assert.equal(r.join('d', '민').ok, true); assert.equal(r.board()[0].score, 7); // 재접속 승계
t += 200000; r.tick(); assert.equal(r.state, 'done');
assert.equal(parseMessage('{"t":"score","v":"1e99"}'), null);
assert.equal(parseMessage('x'.repeat(5000)), null);
```
- [ ] `node --test tests/versus-room.test.js` → FAIL 확인
- [ ] 구현. 점수는 0~1,000,000 정수만, 메시지는 4096자 이하만. 동점은 같은 순위.
- [ ] 같은 명령 → PASS

### Task 2: 연결 계층
**Files:** Create `js/core/versus/transport.js`, `js/core/versus/session.js`; Test `tests/versus-session.test.js`

**Interfaces:**
- Consumes: Task 1의 `createRoom`, `parseMessage`
- Produces:
  - `peerTransport.host(code): Promise<{onConn(fn), close()}>`, `peerTransport.join(code): Promise<conn>`; `conn = {id, send(obj), onData(fn), onClose(fn), close()}`
  - `makeCode(rng): string` — 6자리, 혼동 글자(0 O 1 I) 제외
  - `createHostSession({transport, rng, sec}) / createGuestSession({transport, code, name})` → `{on(event, fn), report(score), start(cfg), close()}`; events `lobby|start|board|end|error|hostgone`

- [ ] 가짜 transport(메모리 연결)로 실패 테스트: 참가 → 방장 `lobby`에 2명, `start` 전달, `report(5)` 후 `board` 반영, 방장 `close()` 시 참가자에게 `hostgone`, 없는 코드는 `error`.
- [ ] 구현(`board`는 1초 간격). PeerJS는 `load-matter.js`처럼 지연 로딩, ID는 `sabujak-<code>`.
- [ ] 테스트 PASS

### Task 3: 게임별 점수와 대결 모드
**Files:** Modify `js/games/{jump,stairs,tower2d,stack3d,obby,launch}/index.js`; Test `tests/versus-score.test.js`

**Interfaces:**
- Consumes: `ctx.versus?: {mode?: 'practice'|'hard', kind?: string}` (대결이 아니면 `undefined`)
- Produces: 게임 인스턴스 `score(): number` (0 이상 정수)

| 게임 | score() | 대결 모드 차이 |
|---|---|---|
| jump | `heightM()` | 없음 |
| stairs | `st.score` | 없음 |
| tower2d | `floor(maxH / PX_PER_M)` | 없음 |
| stack3d | `floors()` | 없음 |
| obby | `att ? metersAt(att.runMaxY) : 0` | `ctx.choose` 없이 `setup(mode, kind)` |
| launch | `sessionBest` 정수 | `defaultSave()`로 시작, `writeSave` 호출 안 함 |

- [ ] 실패 테스트: 6개 게임 모두 시작 직후 `score() === 0`; stack3d·stairs는 진행 후 증가; obby 대결 시 `choose` 호출 0회; launch 대결 시 `localStorage.setItem` 호출 0회이고 저장값이 있어도 기본 동물로 시작.
- [ ] 구현 → `npm test` 전체 PASS

### Task 4: 셸 연동
**Files:** Create `js/core/versus/match.js`; Modify `js/main.js`; Test `tests/versus-match.test.js`

**Interfaces:**
- Consumes: Task 2 session, Task 3 `score()`
- Produces: `createMatch({session, startGame, stopGame, now}) -> {onGameOver(score), poll(game), finish(), best}`
  - `startGame(sel)`에 `sel.versus = {mode, kind}` 를 넘김

- [ ] 실패 테스트: `onGameOver(4)` 두 번 연속 호출해도 재시작은 1회, `best` 유지; `finish()` 뒤 `onGameOver`는 재시작하지 않음; `poll`은 1초에 1번만 `report`.
- [ ] 구현. 대결 중 `endGame`(review 포함)은 `onGameOver`로 보내고 `recordScore`·결과 화면을 건너뜀. 나가기는 방에서도 나감.
- [ ] `npm test` PASS

### Task 5: 대기실과 순위 화면
**Files:** Create `js/ui/versus-lobby.js`, `js/ui/versus-board.js`, `js/vendor/qrcode.js`; Modify `js/ui/select-screen.js`, `css/app.css`, `THIRD-PARTY-NOTICES.md`; Test `tests/versus-ui.test.js`

**Interfaces:**
- Consumes: Task 2 session, Task 4 `createMatch`
- Produces: `mountLobby(root, {registry, onMatch})`, `createBoard(root) -> {update(rows, left, myId), destroy()}`

- [ ] 첫 화면 `대결하기` → 방 만들기(게임 6종·문제 범위·시간·obby 모드·`나도 참가`) / 입장하기. `?room=CODE` 링크는 입장 화면으로 바로 감.
- [ ] 플레이 중 배지: 내 순위, 상위 3명, 남은 시간. 게임 버튼을 가리지 않게 `pointer-events:none`.
- [ ] 실패 테스트: 닉네임 `<img>` 가 태그가 아닌 글자로 표시됨, 게임 목록에 `titans` 없음, `update` 후 상위 3줄.
- [ ] 방장은 Wake Lock 요청, 미지원 시 안내.
- [ ] 구현 → `npm test` PASS, 폰·태블릿 크기 화면 확인

### Task 6: 실기 확인
- [ ] 아이패드·갤럭시 각각 방장, 6개 게임 각 1판.
- [ ] 예정 인원으로 1회, 중간에 한 대를 끊었다가 재접속.
- [ ] 결과를 설계 문서에 기록.
