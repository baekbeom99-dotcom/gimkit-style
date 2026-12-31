// 방장 쪽 방 상태: 참가자, 대기 → 카운트다운 → 진행 → 결과, 순위. DOM·네트워크 없음.
import { validScore } from './protocol.js';

export const COUNTDOWN_MS = 3000;
export const NAME_MAX = 8;

export function createRoom({ sec = 180, max = 30, now = () => Date.now() } = {}) {
  const players = []; // { id, name, score, online }
  let state = 'lobby', playAt = 0, endAt = 0;
  const byId = (id) => players.find((p) => p.id === id);

  function tick() {
    if (state === 'countdown' && now() >= playAt) state = 'play';
    if (state === 'play' && now() >= endAt) state = 'done';
  }

  return {
    get state() { return state; },
    get left() {
      if (state === 'done') return 0;
      if (state !== 'play') return sec;
      return Math.max(0, Math.ceil((endAt - now()) / 1000));
    },
    join(id, rawName) {
      const name = String(rawName ?? '').trim();
      const len = Array.from(name).length;
      if (!len || len > NAME_MAX) return { ok: false, reason: 'name' };
      const same = players.find((p) => p.name === name);
      if (same) {
        if (same.online) return { ok: false, reason: 'dup' };
        same.id = id; same.online = true; // 재접속: 점수 승계
        return { ok: true };
      }
      if (players.length >= max) return { ok: false, reason: 'full' };
      players.push({ id, name, score: 0, online: true });
      return { ok: true };
    },
    leave(id) {
      const p = byId(id);
      if (!p) return;
      if (state === 'lobby') players.splice(players.indexOf(p), 1);
      else p.online = false;
    },
    setScore(id, v) {
      tick();
      const p = byId(id);
      if (state === 'play' && p && validScore(v) && v > p.score) p.score = v;
    },
    start() {
      if (state !== 'lobby' && state !== 'done') return false;
      for (let i = players.length - 1; i >= 0; i--) if (!players[i].online) players.splice(i, 1);
      for (const p of players) p.score = 0;
      state = 'countdown'; playAt = now() + COUNTDOWN_MS; endAt = playAt + sec * 1000;
      return true;
    },
    tick,
    board() {
      const rows = [...players].sort((a, b) => b.score - a.score);
      let rank = 0;
      return rows.map((p, i) => {
        if (i === 0 || p.score < rows[i - 1].score) rank = i + 1;
        return { id: p.id, name: p.name, score: p.score, online: p.online, rank };
      });
    },
  };
}
