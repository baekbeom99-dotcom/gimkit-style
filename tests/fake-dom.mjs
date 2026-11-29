// 아주 작은 DOM 대역(node 테스트용): quiz-panel / input 이 쓰는 만큼만 구현.
export class FakeEl {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this.listeners = {};
    this.disabled = false;
    this.hidden = false;
    this._text = '';
    const set = new Set();
    this._cls = set;
    this.classList = {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, f) => { const on = f === undefined ? !set.has(c) : !!f; if (on) set.add(c); else set.delete(c); return on; },
      contains: (c) => set.has(c),
    };
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this._cls.add(c)); }
  get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; }
  set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = String(v); }
  appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  replaceChildren(...cs) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = ''; cs.forEach((c) => this.appendChild(c)); }
  remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; } }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getBoundingClientRect() { return this.rect || { left: 0, top: 0, width: 360, height: 640 }; }
  setPointerCapture() {}
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  dispatch(t, ev = {}) {
    const e = { target: this, preventDefault() {}, stopPropagation() {}, ...ev };
    for (const fn of this.listeners[t] || []) fn(e);
    return e;
  }
  // '.class' 선택자만 지원
  closest(sel) {
    const c = sel.replace(/^\./, '');
    for (let n = this; n; n = n.parentNode) if (n._cls.has(c)) return n;
    return null;
  }
  find(cls, out = []) { if (this._cls.has(cls)) out.push(this); this.children.forEach((c) => c.find(cls, out)); return out; }
}

export function installDom() {
  const calls = [];
  const winListeners = {};
  globalThis.document = {
    createElement: (t) => new FakeEl(t),
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.window = {
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
    removeEventListener: (t, fn) => { winListeners[t] = (winListeners[t] || []).filter((f) => f !== fn); },
    speechSynthesis: { getVoices: () => [], cancel: () => calls.push('cancel'), speak: (u) => calls.push('speak:' + u.text), addEventListener() {} },
  };
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  return {
    tts: calls,
    keydown: (key) => (winListeners.keydown || []).forEach((f) => f({ key, repeat: false, preventDefault() {} })),
    keyup: (key) => (winListeners.keyup || []).forEach((f) => f({ key })),
  };
}
export function uninstallDom() { delete globalThis.document; delete globalThis.window; delete globalThis.SpeechSynthesisUtterance; }
