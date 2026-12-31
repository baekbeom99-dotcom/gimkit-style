// PeerJS(WebRTC) 감싸기. 서버 방식으로 바꿀 때는 이 파일만 교체한다.
// transport: host(code) -> {onConn, close}, join(code) -> conn; conn = {id, send(str), onData, onClose, close}
const PREFIX = 'sabujak-';
const CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const makeCode = (rng = Math.random) => Array.from({ length: 6 }, () => CHARS[Math.floor(rng() * CHARS.length)]).join('');

let pending = null;
function loadPeer() {
  if (globalThis.Peer) return Promise.resolve(globalThis.Peer);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    if (typeof document === 'undefined') { reject(new Error('lib')); return; }
    const s = document.createElement('script');
    s.src = new URL('../../vendor/peerjs.min.js', import.meta.url).href;
    s.onload = () => (globalThis.Peer ? resolve(globalThis.Peer) : reject(new Error('lib')));
    s.onerror = () => { s.remove(); reject(new Error('lib')); };
    document.head.appendChild(s);
  }).catch((e) => { pending = null; throw e; });
  return pending;
}

function wrap(c, onDispose) {
  return {
    id: c.peer + ':' + c.connectionId,
    send(s) { try { if (c.open) c.send(s); } catch (e) { console.warn(e); } },
    onData(f) { c.on('data', f); },
    onClose(f) { c.on('close', f); c.on('error', f); },
    close() { try { c.close(); } catch (e) { /* ignore */ } if (onDispose) onDispose(); },
  };
}

function open(peer) {
  return new Promise((resolve, reject) => {
    peer.once('open', resolve);
    peer.once('error', (e) => { peer.destroy(); reject(new Error(e.type || 'network')); });
  });
}

export const peerTransport = {
  async host(code) {
    const Peer = await loadPeer();
    const peer = new Peer(PREFIX + code);
    await open(peer);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* destroyed */ } });
    peer.on('error', (e) => console.warn(e));
    return {
      onConn(f) { peer.on('connection', (c) => c.on('open', () => f(wrap(c)))); },
      close() { peer.destroy(); },
    };
  },
  async join(code) {
    const Peer = await loadPeer();
    const peer = new Peer();
    await open(peer);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail('timeout'), 12000);
      const fail = (why) => { clearTimeout(timer); peer.destroy(); reject(new Error(why)); };
      const c = peer.connect(PREFIX + code, { reliable: true });
      peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? 'notfound' : e.type || 'network'));
      c.on('open', () => { clearTimeout(timer); resolve(wrap(c, () => setTimeout(() => peer.destroy(), 500))); });
    });
  },
};
