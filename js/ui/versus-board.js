// 대결 중 순위 배지(게임 조작을 가리지 않음).
const mk = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; };
export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const rowText = (r) => `${r.rank}. ${r.name} ${r.score}${r.online ? '' : ' (끊김)'}`;

export function createBoard(root) {
  const el = mk('div', 'vs-board');
  root.appendChild(el);
  return {
    update(rows, left) {
      const me = rows.find((r) => r.you);
      const shown = rows.slice(0, 3);
      if (me && !shown.includes(me)) shown.push(me);
      el.replaceChildren(mk('b', 'vs-time', `⏱ ${clock(left)}`), ...shown.map((r) => mk('div', r.you ? 'vs-row me' : 'vs-row', rowText(r))));
    },
    destroy() { el.remove(); },
  };
}
