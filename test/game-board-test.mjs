// Clear the board (src/game-board.js): the board's rules, and whole rounds played in a small stand-in page with a
// stand-in of what the shell gives a game (src/games.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_CSS, BOARD_JS } from '../src/game-board.js';

const load = (doc = {}, timers = {}) => new Function('document', 'scrollTo', 'setTimeout', 'clearTimeout', 'performance', `const GAMES={};${BOARD_JS}\nreturn GAMES.board;`)(doc, () => {}, timers.set, timers.clear, { now: () => timers.now });
const G = load().rules, full = (b) => b.filter(Boolean).length;

test('printed as is: one statement, no backslash, no closing tag, no dashes, only bo- names of its own', () => {
  assert.match(BOARD_JS, /^GAMES\.board=[^]*;$/);
  assert.doesNotMatch(BOARD_JS, /\\|<\/script|[\u2013\u2014]/);
  const shared = new Set(['bo', 'opts', 'row', 'verdict', 'typed']);
  for (const [, c] of BOARD_CSS.replace(/\d*\.\d+/g, '').matchAll(/\.([a-z][\w-]*)/g)) assert.ok(c.startsWith('bo-') || shared.has(c), c);
});

test('pieces have 1 to 5 tiles, are all different, and none is four joined tiles', () => {
  assert.deepEqual([...new Set(G.PIECES.map((p) => p.c.length))].sort(), [1, 2, 3, 4, 5]);
  assert.equal(new Set(G.PIECES.map((p) => JSON.stringify(p.c))).size, G.PIECES.length);
  assert.equal(new Set(G.PIECES.map((p) => p.name)).size, G.PIECES.length);
  for (const p of G.PIECES.filter((x) => x.c.length === 4)) {
    const seen = [p.c[0]];
    for (const [y, x] of seen) for (const c of p.c) if (Math.abs(c[0] - y) + Math.abs(c[1] - x) === 1 && !seen.includes(c)) seen.push(c);
    assert.ok(seen.length < 4, p.name);
  }
});

test('full rows and columns are found, together when one piece ends both', () => {
  const b = Array(36).fill(0);
  for (let i = 0; i < 6; i++) { b[12 + i] = 1; b[i * 6 + 3] = 2; }
  b[15] = 0;
  assert.equal(G.lines(b).length, 0);
  const one = G.PIECES.find((p) => p.name === 'one tile');
  assert.equal(G.lines(G.after(b, one, 2, 3)).length, 2);
  assert.equal(b[15], 0);
});

test('a tap puts the piece on the tapped cell when it fits there, and shows it not fitting when nothing does', () => {
  const b = Array(36).fill(0), pair = G.PIECES.find((p) => p.name === 'two side by side');
  for (let i = 0; i < 36; i++) for (const p of G.PIECES) {
    const [r, c] = G.snap(b, p, Math.floor(i / 6), i % 6);
    assert.ok(G.free(b, p, r, c));
    if (G.spots(b, p).some(([y, x]) => G.at(p, y, x).includes(i))) assert.ok(G.at(p, r, c).includes(i), `${p.name} at ${i}`);
  }
  b[1] = 1; b[0] = 1;
  const [r, c] = G.snap(b, pair, 0, 0);
  assert.equal(G.free(b, pair, r, c), false);
  assert.ok(r >= 0 && c >= 0 && c <= 4);
  assert.deepEqual(G.pull(b, pair, 0, 1), [0, 2]);
  assert.deepEqual(G.pull(b, pair, 9, 9), [5, 4]);
});

test('no space for a piece clears the fewest tiles that make one', () => {
  const b = Array(36).fill(1), plus = G.PIECES.find((p) => p.c.length === 5);
  G.at(plus, 1, 1).slice(1).forEach((i) => { b[i] = 0; });
  assert.equal(G.spots(b, plus).length, 0);
  const n = G.room(b, plus);
  assert.equal(full(b) - full(n), 1);
  assert.equal(G.spots(n, plus).length, 1);
});

test('lines clear often in 12 pieces, even when they are dropped anywhere', () => {
  let few = 0, sum = 0;
  for (let k = 0; k < 200; k++) {
    let b = G.fresh(), won = 0;
    assert.equal(full(b), 16);
    assert.equal(G.lines(b).length, 0);
    for (let t = 0; t < 12; t++) {
      const p = G.deal(b);
      if (!G.spots(b, p).length) b = G.room(b, p);
      const s = G.spots(b, p), [r, c] = s[Math.floor(Math.random() * s.length)];
      b = G.after(b, p, r, c);
      const l = G.lines(b); won += l.length; l.flat().forEach((i) => { b[i] = 0; });
    }
    sum += won; if (won < 2) few++;
  }
  assert.ok(sum / 200 > 3.5, `average ${sum / 200}`);
  assert.ok(few < 10, `${few} of 200 rounds under 2 lines`);
});

// A page with only what the game touches.
function page(cards, isTyped) {
  let active = null; const keys = new Set(), said = [], log = [], ends = [];
  const el = (tag) => {
    const e = { tag, className: '', children: [], attrs: {}, dataset: {}, style: {}, isConnected: true, disabled: false, value: '', _t: '',
      append(...x) { for (const c of x) { if (typeof c === 'string') e._t += c; else { c.remove(); c.parentNode = e; e.children.push(c); } } },
      remove() { const p = e.parentNode; if (p) p.children.splice(p.children.indexOf(e), 1); e.parentNode = null; },
      replaceChildren(...x) { [...e.children].forEach((c) => c.remove()); e._t = ''; e.append(...x); },
      setAttribute(k, v) { e.attrs[k] = v; }, focus() { active = e; }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 600, bottom: 600, width: 600, height: 600 }),
      contains: (x) => { for (; x; x = x.parentNode) if (x === e) return true; return false; },
      closest: () => (['button', 'input'].includes(e.tag) ? e : e.parentNode ? e.parentNode.closest() : null),
      all: () => e.children.flatMap((c) => [c, ...c.all()]), has: (c) => e.className.split(' ').includes(c), querySelector: (s) => e.all().find((x) => x.has(s.slice(1))) || null,
      click() { if (!e.disabled) e.onclick?.({ target: e, detail: 0 }); },
      get firstChild() { return e.children[0]; }, get nextSibling() { return e.parentNode.children[e.parentNode.children.indexOf(e) + 1]; },
      get textContent() { return e._t + e.children.map((c) => c.textContent).join(''); }, set textContent(v) { e.replaceChildren(); e._t = v; } };
    return e;
  };
  const timers = { now: 1000, list: new Map(), id: 0, set(f, ms) { timers.list.set(++timers.id, { f, at: timers.now + ms }); return timers.id; }, clear(id) { timers.list.delete(id); } };
  const pass = (ms) => { timers.now += ms; for (const [id, t] of [...timers.list]) if (t.at <= timers.now && timers.list.delete(id)) t.f(); };
  const doc = { createElement: el, addEventListener: (_, f) => keys.add(f), removeEventListener: (_, f) => keys.delete(f), querySelector: () => null };
  const game = load(doc, timers), root = el('div');
  const g = { still: true, round: () => cards.map((_, n) => n), ask: (n) => cards[n][0], answer: (n) => cards[n][1], askH: () => '', answerH: () => '', put: (e, t) => e.append(t), typed: () => isTyped,
    choices: (n) => [n, (n + 1) % cards.length, (n + 2) % cards.length], grade: (t, n) => (t === cards[n][1] ? 2 : t === `${cards[n][1]}s` ? 1 : 0),
    right: (n, how) => log.push([n, how]), miss: (n) => log.push([n, 'miss']), say: (t) => said.push(t), end: (r) => ends.push(r) };
  const key = (k, extra) => { for (const f of [...keys]) f({ key: k, target: active, preventDefault() {}, ...extra }); };
  const by = (s) => root.querySelector(s), text = (t) => root.all().find((x) => x.tag === 'button' && x.textContent === t);
  const now = () => cards.findIndex(([q]) => q === by('.bo-q').textContent);
  const answer = (t) => { if (isTyped) { const f = by('.typed'); f.children[0].value = t; f.onsubmit({ preventDefault() {} }); } else by('.opts').children.find((b) => cards[b.dataset.n][1] === t).click(); };
  // A new piece waits where it fits, so enter puts it down.
  const land = () => { pass(300); key('Enter'); pass(800); };
  return { game, g, root, timers, pass, keys, key, said, log, ends, by, text, now, answer, land, get active() { return active; } };
}
const twelve = Array.from({ length: 12 }, (_, i) => [`question ${i}`, `answer ${i}`]);

for (const isTyped of [true, false]) test(`a whole ${isTyped ? 'typed' : 'tapped'} round: a miss earns nothing and comes back 2 to 5 cards later`, () => {
  const p = page(twelve, isTyped), order = [];
  p.game.start(p.root, p.g);
  for (let k = 0; k < 40 && !p.ends.length; k++) {
    const n = p.now(); order.push(n);
    assert.ok(p.by('.bo-b').inert);
    if (n === 2 && order.filter((x) => x === 2).length === 1) {
      const filled = () => p.by('.bo-b').children.map((c) => c.className).join();
      const was = filled();
      p.answer(isTyped ? 'nope' : 'answer 3');
      assert.equal(p.said.at(-1), 'not quite. the answer: answer 2');
      assert.match(p.by('.bo-a').textContent, /answer 2/);
      assert.equal(p.active.textContent, 'continue');
      p.pass(400); p.active.click();
      assert.equal(filled(), was);
      continue;
    }
    p.answer(twelve[n][1]);
    assert.ok(p.root.has('bo-place'));
    assert.equal(p.active, p.by('.bo-b'));
    assert.match(p.said.at(-1), /^right\. (made some room\. )?your piece: .+\. row \d, column \d, fits/);
    p.land();
  }
  const back = order.lastIndexOf(2) - order.indexOf(2);
  assert.ok(back >= 2 && back <= 5, `came back ${back} later`);
  assert.equal(order.length, 13);
  assert.equal(p.ends.length, 1);
  const { first, total, missed, lines, note } = p.ends[0];
  assert.deepEqual([first, total, missed], [11, 12, [2]]);
  assert.equal(note, `you cleared ${lines} line${lines === 1 ? '' : 's'}.`);
  assert.equal(p.log.filter(([, h]) => h === (isTyped ? 'typed' : 'tapped')).length, 12);
  assert.equal(p.log.filter(([, h]) => h === 'miss').length, 1);
});

test('arrows move the piece and say where it is; enter where it does not fit places nothing', () => {
  const p = page(twelve, true);
  p.game.start(p.root, p.g); p.answer('answer 0s');
  assert.match(p.said.at(-1), /^close enough\. it is answer 0\. /);
  p.pass(300);
  let stuck = false;
  const bad = () => p.by('.bo-b').children.some((c) => c.has('bo-n'));
  for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) for (let i = 0; i < 6; i++) {
    p.key(k);
    assert.match(p.said.at(-1), /^row [1-6], column [1-6], (fits(, clears \d lines?)?|does not fit)$/);
    assert.equal(p.said.at(-1).includes('does not fit'), bad());
    if (bad() && !stuck) { stuck = true; p.key('Enter'); assert.ok(p.root.has('bo-place')); assert.match(p.said.at(-1), /^does not fit/); }
  }
  p.key('Enter', { repeat: true });
  assert.ok(p.root.has('bo-place'));
});

test('an empty answer waits, i do not know shows the answer, and stop ends every timer and key, twice over', () => {
  const p = page(twelve, true);
  p.game.stop();
  p.game.start(p.root, p.g); p.answer('  ');
  assert.deepEqual(p.log, []);
  p.text("i don't know").click();
  assert.equal(p.said.at(-1), 'the answer: answer 0');
  p.pass(400); p.active.click();
  for (let k = 0; k < 6; k++) { p.answer(twelve[p.now()][1]); p.pass(300); p.key('Enter'); if (p.timers.list.size) break; p.pass(800); }
  p.game.stop(); p.game.stop();
  assert.equal(p.timers.list.size, 0);
  assert.equal(p.keys.size, 0);
  const said = p.said.length; p.pass(5000); p.key('Enter');
  assert.equal(p.said.length, said);
  p.game.start(p.root, p.g);
  assert.equal(p.keys.size, 1);
});
