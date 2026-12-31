// 대결 메시지(문자열 JSON)의 형식 검증. 상대 기기에서 온 값은 믿지 않는다.
export const MAX_MSG = 4096;
export const MAX_SCORE = 1000000;
export const validScore = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_SCORE;

const CHECK = {
  join: (m) => typeof m.name === 'string',
  score: (m) => validScore(m.v),
  ping: () => true,
  lobby: (m) => Array.isArray(m.players),
  start: (m) => typeof m.gameId === 'string' && typeof m.setId === 'string' && Array.isArray(m.units) && Number.isFinite(m.sec),
  board: (m) => Array.isArray(m.rows) && Number.isFinite(m.left),
  end: (m) => Array.isArray(m.rows),
  reject: (m) => typeof m.reason === 'string',
};

export function parseMessage(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_MSG) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m.t !== 'string' || !Object.hasOwn(CHECK, m.t) || !CHECK[m.t](m)) return null;
  return m;
}
