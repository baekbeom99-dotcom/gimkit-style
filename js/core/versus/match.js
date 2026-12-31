// 대결 한 판: 게임 점수를 모아 보내고, 게임이 끝나면 다시 시작한다.
export const RESTART_MS = 1200;
const POLL_MS = 1000;

export function createMatch({ session, sel, startGame, now = () => Date.now(), wait = (fn, ms) => setTimeout(fn, ms), onQuit }) {
  let best = 0, over = false, restarting = false, last = -Infinity;
  const take = (v) => { const n = Math.floor(Number(v)); if (n > best) best = n; };
  return {
    get best() { return best; },
    get over() { return over; },
    poll(game) {
      if (over || !game || typeof game.score !== 'function' || now() - last < POLL_MS) return;
      last = now();
      take(game.score());
      session.report(best);
    },
    // true = 대결이 처리함(셸은 결과 화면을 띄우지 않는다)
    onGameOver(score) {
      if (over) return false;
      take(score);
      session.report(best);
      if (!restarting) {
        restarting = true;
        wait(async () => { try { if (!over) await startGame(sel); } finally { restarting = false; } }, RESTART_MS);
      }
      return true;
    },
    finish() { over = true; },
    quit() { if (over) return; over = true; if (onQuit) onQuit(); },
  };
}
