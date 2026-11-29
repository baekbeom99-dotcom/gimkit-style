# 동물 발사(launch) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (사용자가 "계획 세우고 구현 시작"을 요청해 이 세션에서 직접 구현). 체크박스로 진행을 추적한다.

**Goal:** 충전 중 문제를 많이 맞힐수록 멀리 날아가고, 코인으로 동물·발사대·아이템을 키우는 게임 `launch`를 추가한다.

**Architecture:** 순수 로직(`logic.js`: 데이터·경제·충전·룰렛·비행 물리)과 저장(`save.js`), 캔버스 렌더(`render.js`), 연결·DOM(`index.js`)을 타이탄 러시와 같은 분리로 만든다. 레이아웃은 `split`(위: 캔버스, 아래: dock).

**Tech Stack:** 바닐라 JS ES 모듈, Canvas 2D, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-29-launch-game-design.md`

## Global Constraints
- 빌드/외부 라이브러리 없음, 터치 우선, 세로 화면 대응.
- 진행은 localStorage 한 키 `gimkit-energy:launch:v1`(JSON, `v:1`), 모든 접근 try/catch.
- 기존 `npm test` 전부 통과 유지.
- 게임 점수(`ctx.endGame(score)`)는 이번 세션 최고 비행 거리(정수 m).

## Review Focus
- localStorage 불가/깨진 JSON → 기본값으로 정상 동작 (save 테스트).
- 정답 0개로 발사 → 최소 파워로 날아가고 코인 ≥ 1 (logic 테스트).
- 코인 부족 구매 → 거부되고 상태 불변 (logic 테스트).
- 같은 시드 → 같은 비행 결과, 어떤 입력에도 비행이 유한 시간 안에 끝남 (logic 테스트).
- 비행 중 destroy/타이머 정리, 아이템 이중 사용 방지 (game 테스트).

## 파일
- Create `js/games/launch/{logic,save,render,index}.js`
- Modify `js/games/registry.js`, `js/ui/pixel-icons.js`(ART.launch), `css/app.css`(`.la-*`)
- Create `tests/launch-{logic,save,render,game}.test.js`

### Task 1: 저장 (`save.js`)
- Produces: `defaultSave(): Save`, `sanitizeSave(raw): Save`, `loadSave(storage?): Save`, `writeSave(save, storage?): boolean`. `Save = {v:1, coins, best, animals:{owned:string[], selected}, pad:{power, time}, items:{[id]:count}, equipped:string[]}`.
- [ ] 테스트: 깨진 JSON/음수/문자열/없는 동물 id → 기본값으로 정리, 저장소 throw → 기본값·`writeSave`=false, 왕복 동일.
- [ ] 구현.

### Task 2: 데이터·경제·충전·룰렛 (`logic.js` 상반부)
- Produces: `ANIMALS`, `ITEMS`, `PAD_MAX`, `animalCost`, `upgradeCost(kind, lv)`, `buyAnimal/buyUpgrade/buyItem(save, id) -> boolean`, `equip(save,id)`, `chargeSeconds(save)`, `createCharge({save, rng}) -> {update(dt), answer(correct), timeLeft, power, combo, shield, done, finish()->{power}}`, `spinRoulette(rng) -> {mult, index}`, `ROULETTE`, `coinsFor(distance, animal)`.
- [ ] 테스트: 구매 성공/부족/중복, 충전 시간 업그레이드, 정답=파워↑·콤보 보너스·오답=감소(하한 0)·방어막 1회 무효, 룰렛 가중 분포(시드 고정), 코인 ≥1.
- [ ] 구현.

### Task 3: 비행 물리 (`logic.js` 하반부)
- Produces: `createFlight({power, mult, animal, padLv, rng, items}) -> {update(dt), useItem(id)->boolean, x, y, vx, vy, t, wind, objects, landed, distance, drainEvents()}`; 이벤트 `ring|hit|box|bounce|land|item`.
- [ ] 테스트: 파워 증가 → 거리 단조 증가(시드 고정 평균), 항상 유한 시간 내 착지, 같은 시드 동일 결과, 아이템 각 1회만, 링 통과 속도↑·장애물 속도↓.
- [ ] 구현(고정 스텝 1/60, 지면 y=0, 바운스 감쇠, 속도<2 착지).

### Task 4: 렌더 (`render.js`)
- Produces: `createFx(rng)`, `fxUpdate(fx, dt, view)`, `drawLaunch(g, w, h, view, fx, time)`. view: `{phase:'shop'|'charge'|'roulette'|'flight'|'landed', save, charge, flight, roulette, result}`.
- [ ] 테스트: 모든 phase에서 throw 없이 그려짐(Proxy ctx), NaN 좌표 없음.
- [ ] 구현: 하늘 그라데이션, 스크롤 구름/지면 눈금(10m마다 표지판), 발사대+동물(이모지), 링/장애물/럭키박스, 룰렛 바, 이펙트.

### Task 5: 게임 연결 (`index.js`) + 등록 + 아이콘 + CSS
- Produces: 기본 export `{id:'launch', title:'동물 발사', icon:'🚀', controls:'none', fullscreen:false, layout:'split', hideHearts:true, create(ctx)}`.
- [ ] 테스트(fake ctx): 상점→충전→룰렛→비행→착지 상태 전이, 정답이 파워 증가, 시간 종료 시 자동 발사, 착지 후 코인 저장, 끝내기→`endGame(세션 최고 거리)`, destroy 후 타이머/DOM 정리.
- [ ] 구현: 상점 dock(탭: 동물/강화/아이템, 가로 스크롤 카드, 큰 시작 버튼), 충전 dock(타이머·파워·콤보 + 퀴즈 패널), 비행 dock(아이템 버튼), 착지 dock(결과, 다시/끝내기).
- [ ] registry 등록, `pixel-icons.js`에 `launch` 아트, CSS.

### Task 6: 검증
- [ ] `npm test` 전체 통과.
- [ ] 개발 서버(8790)에서 브라우저로 상점→충전→비행 확인, 세로 폭 360/태블릿 폭 확인.
- [ ] 봇 시뮬레이션으로 정답 수와 거리, 첫 업그레이드까지 걸리는 판 수 확인.
