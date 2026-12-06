import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeEl, installDom, uninstallDom } from './fake-dom.mjs';
import { mountQuizPanel, equationText, drawQuestion } from '../js/ui/quiz-panel.js';

// 문제를 차례로 내는 가짜 세션. 정답은 항상 0번, 'word' 종류는 영단어 문제.
function fakeSession(kinds = ['equation', 'word', 'equation']) {
  let n = 0;
  const log = [];
  return {
    log, streak: 0,
    next() {
      const kind = kinds[n % kinds.length]; n++;
      return { q: kind === 'word' ? 'apple' : `${n} + 1`, choices: ['A', 'B', 'C', 'D'], correctIndex: 0, removedIndex: null, kind, speak: kind === 'word' ? 'en-US' : null, figure: null, prompt: kind === 'word' ? '뜻을 골라요' : null };
    },
    answer(i) { log.push(i); return i === 0 ? { correct: true, gain: 2, streak: 1, correctIndex: 0, lockMs: 0 } : { correct: false, gain: 0, streak: 0, correctIndex: 0, lockMs: 1000 }; },
  };
}
const click = (box, i) => { const b = box.find('ui-choice')[i]; return b.parentNode.dispatch('click', { target: b }); };

test('renders equation with " = ?" and 4 choices; word question speaks + replay', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const env = installDom();
  const box = new FakeEl();
  const s = fakeSession(['equation', 'word']);
  const p = mountQuizPanel(box, { session: s, compact: true });
  assert.equal(box.find('ui-qp')[0].classList.contains('compact'), true);
  assert.equal(box.find('ui-qp-q')[0].textContent, '1 + 1 = ?');
  assert.equal(box.find('ui-choice').length, 4);
  assert.equal(equationText('3 × 4 = ?'), '3 × 4 = ?');
  p.next();
  assert.equal(box.find('ui-q-word')[0].textContent, 'apple');
  assert.ok(env.tts.includes('speak:apple'), 'auto speak');
  box.find('ui-speak')[0].dispatch('click');
  assert.equal(env.tts.filter((x) => x === 'speak:apple').length, 2, 'replay');
  p.destroy();
  assert.equal(env.tts.at(-1), 'cancel', 'tts cancelled on destroy');
  assert.equal(box.children.length, 0);
  uninstallDom();
});

test('first tap locks; correct advances after 400ms; wrong shows answer and advances after >=1200ms', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  installDom();
  const box = new FakeEl();
  const s = fakeSession();
  const got = [];
  const p = mountQuizPanel(box, { session: s, onAnswer: (r, q) => got.push([r.correct, q.q]) });
  click(box, 0); click(box, 1); click(box, 2); // 잠김: 한 번만 센다
  assert.deepEqual(s.log, [0]);
  assert.deepEqual(got, [[true, '1 + 1']]);
  assert.ok(box.find('ui-choice')[0].classList.contains('right'));
  assert.ok(box.find('ui-choice').every((b) => b.disabled));
  t.mock.timers.tick(399);
  assert.equal(box.find('ui-qp-q')[0].textContent, '1 + 1 = ?');
  t.mock.timers.tick(1);
  assert.equal(box.find('ui-q-word')[0].textContent, 'apple'); // 다음 문제(단어)
  assert.ok(box.find('ui-choice').every((b) => !b.disabled));
  click(box, 2); // 오답
  const cs = box.find('ui-choice');
  assert.ok(cs[2].classList.contains('wrong') && cs[0].classList.contains('right') && cs[1].classList.contains('dim'));
  t.mock.timers.tick(1199);
  assert.equal(box.find('ui-q-word').length, 1, 'still the same question');
  t.mock.timers.tick(1);
  assert.equal(box.find('ui-q-word').length, 0, 'advanced');
  assert.equal(box.find('ui-qp-q')[0].textContent, '3 + 1 = ?');
  p.destroy();
  uninstallDom();
});

test('lockOnWrong:false advances faster; setEnabled(false) ignores taps; destroy stops timers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  installDom();
  const box = new FakeEl();
  const s = fakeSession(['equation']);
  const p = mountQuizPanel(box, { session: s, lockOnWrong: false });
  p.setEnabled(false);
  click(box, 0);
  assert.equal(s.log.length, 0);
  assert.ok(box.find('ui-qp')[0].classList.contains('off'));
  p.setEnabled(true);
  click(box, 1);
  t.mock.timers.tick(600);
  assert.equal(box.find('ui-qp-q')[0].textContent, '2 + 1 = ?');
  click(box, 0);
  p.destroy();
  t.mock.timers.tick(5000);
  assert.equal(s.log.length, 2);
  p.next(); // 파괴 뒤에는 무시
  assert.equal(box.children.length, 0);
  uninstallDom();
});

test('next() called from onAnswer is respected (no double advance)', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  installDom();
  const box = new FakeEl();
  const s = fakeSession(['equation']);
  let nexts = 0;
  const orig = s.next.bind(s);
  s.next = () => { nexts++; return orig(); };
  const p = mountQuizPanel(box, { session: s, onAnswer: () => p.next() });
  click(box, 0);
  assert.equal(nexts, 2);
  t.mock.timers.tick(5000);
  assert.equal(nexts, 2);
  p.destroy();
  uninstallDom();
});

test('speakText reads full English sentence and Mint English JSON sets are valid', () => {
  installDom();
  const qEl = new FakeEl();
  const spoken = [];
  drawQuestion(
    qEl,
    { q: 'She sees a ___.', kind: 'word', speak: 'en-US', speakText: 'She sees a rainbow.', prompt: '그녀는 무지개를 본다.' },
    { onSpeak: (t, l) => spoken.push([t, l]) },
  );
  assert.deepEqual(spoken, [['She sees a rainbow.', 'en-US']]);
  qEl.find('ui-speak')[0].dispatch('click', {});
  assert.equal(spoken.length, 2);
  uninstallDom();

  const idx = JSON.parse(readFileSync(new URL('../data/questions/index.json', import.meta.url), 'utf8'));
  const mintEntries = idx.filter((e) => e.subject === '민트영어');
  assert.equal(mintEntries.length, 2);
  const wSet = JSON.parse(readFileSync(new URL('../data/questions/mint-fun1-words.json', import.meta.url), 'utf8'));
  const sSet = JSON.parse(readFileSync(new URL('../data/questions/mint-fun1-sentences.json', import.meta.url), 'utf8'));
  assert.equal(wSet.tts, 'en-US');
  assert.equal(sSet.tts, 'en-US');
  assert.equal(wSet.units.length, 20);
  assert.equal(sSet.units.length, 20);
  assert.ok(wSet.items.length >= 300);
  assert.ok(sSet.items.length >= 180);
  assert.ok(sSet.items.every((it) => it.q.includes('___') && it.speakText && it.prompt && it.distractors.length === 3));
});
