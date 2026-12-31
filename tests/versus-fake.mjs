// 메모리 transport: 메시지는 microtask로 전달(실제 연결처럼 비동기).
export function fakeNet() {
  const rooms = new Map(); let n = 0;
  const end = () => ({ data: [], closes: [], open: true });
  function pair() {
    const a = end(), b = end(), id = `p${++n}`;
    const side = (me, other) => ({
      id,
      send(s) { queueMicrotask(() => { if (other.open) other.data.forEach((f) => f(s)); }); },
      onData(f) { me.data.push(f); },
      onClose(f) { me.closes.push(f); },
      close() { queueMicrotask(() => { if (!me.open) return; me.open = false; if (other.open) { other.open = false; other.closes.forEach((f) => f()); } }); },
    });
    return [side(a, b), side(b, a)];
  }
  return {
    async host(code) {
      const fns = [], conns = [];
      rooms.set(code, { accept(c) { conns.push(c); fns.forEach((f) => f(c)); } });
      return { onConn(f) { fns.push(f); }, close() { rooms.delete(code); conns.forEach((c) => c.close()); } };
    },
    async join(code) {
      const room = rooms.get(code);
      if (!room) throw new Error('notfound');
      const [g, h] = pair();
      room.accept(h);
      return g;
    },
  };
}
export const flush = () => new Promise((r) => setTimeout(r, 0));
