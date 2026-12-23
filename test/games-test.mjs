// The games shell (src/games.js): the round it deals, what g gives a game, the review rule and the end of a round, run
// in a stand-in page with the set page's own norm, dist, grade and wrong-answer code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardsHtml } from '../src/cards.js';
import { studyHomeHtml } from '../src/studyhome.js';
import { GAMES_JS } from '../src/games.js';

const many = (n) => Array.from({ length: n }, (_, i) => ({ front: `term ${'abcdefghijklmnopqrst'[i]}`, back: `meaning ${'abcdefghijklmnopqrst'[i]}` }));
const page = (cards, extra) => { const html = cardsHtml({ title: 't', cards, ...extra }, 'n'); return { html, js: html.slice(html.indexOf('<script nonce="n">') + 18, html.indexOf('</script>', html.indexOf('<script nonce="n">'))) }; };

// A page with only what the shell touches. S: each card's review state. Two test games replace the real ones.
function shell(cards, S = {}, opts = {}) {
  const { js } = page(cards);
  const part = (from, to) => { const a = js.indexOf(from); assert.ok(a > 0, from); return js.slice(a, js.indexOf(to, a)); };
  const el = (id) => { const e = { id, style: {}, dataset: {}, children: [], hidden: false, className: '', textContent: '', _html: '', attrs: {},
    classList: { add() {}, remove() {}, toggle() {} }, setAttribute(k, v) { e.attrs[k] = v; }, focus() {}, append(...x) { e.children.push(...x); }, querySelector: () => el('in'), querySelectorAll: () => [],
    set innerHTML(v) { e._html = v; e.children = []; }, get innerHTML() { return e._html; } }; return e; };
  const els = {}, $ = (id) => (els[id] ||= el(id));
  for (const m of ['flip', 'learn', 'play', 'test']) $('modes').children.push(Object.assign(el(m), { dataset: { m } }));
  for (const m of ['match', 'fall', 'board']) $('games').children.push(Object.assign(el(m), { dataset: { m } }));
  const rated = [], said = [], store = new Map(), on = {};
  const run = new Function('$', 'D', 'S', 'rated', 'said', 'localStorage', 'document', 'addEventListener', 'opts', `
    const N=D.cards.length,K='k',NL='\\n';let mode='fall',termFirst=!opts.flip,onlyStar=false,order=D.cards.map((_,i)=>i);
    ${part('const ask=(n)=>', '\n')}
    ${part('const norm=', '// The typed answer over')}
    const askH=(n)=>termFirst?D.cards[n].fh:D.cards[n].bh,answerH=(n)=>termFirst?D.cards[n].bh:D.cards[n].fh;
    const shuffle=(a)=>a,pool=()=>order.slice(),crunch=()=>false,isNew=(n)=>!(S[n]&&S[n].s),dueNow=(n)=>!isNew(n)&&S[n].due<=Date.now();
    const crewCount=()=>{},spaced=(n,ok)=>{if(opts.full)throw new Error('full');rated.push([n,ok])},say=(t)=>said.push(t),toast=(t)=>said.push(t),put=()=>{},sub=()=>{},cheer=()=>{},ladder=()=>{},overview=()=>{},missedList=(l)=>{$('missedList').list=l},scrollTo=()=>{},calm={matches:true},lastMode=()=>'flip',setMode=()=>{},build=()=>{gameStop();gameScreen()};
    ${part('function wrongs', '\nfunction choices')}
    ${GAMES_JS}
    const log=[];for(const m in GAMES)GAMES[m]={name:m,line:'x',close:()=>({ok:false}),start(root,g){log.push(g)},stop(){log.push('stop')}};
    return{gamePlay,gameStop,gameScreen,gameRound,gameTyped,gameChoices,mark:markMode,playable,log}`);
  const r = run($, { cards }, S, rated, said, { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, { createElement: el }, (k, f) => { on[k] = f; }, opts);
  return { ...r, $, rated, said, store, on, play: () => { r.gamePlay('fall'); return r.log.at(-1); } };
}

test('the mode bar has four buttons, play opens the three games, and each has an address', () => {
  const { html, js } = page(many(4));
  assert.deepEqual([...html.match(/id="modes"[^]*?<\/div>/)[0].matchAll(/data-m="(\w+)"/g)].map((m) => m[1]), ['flip', 'learn', 'play', 'test']);
  assert.deepEqual([...html.match(/id="games"[^]*?<\/div>/)[0].matchAll(/data-m="(\w+)">([^<]+)/g)].map((m) => [m[1], m[2]]), [['match', 'match'], ['fall', 'falling cards'], ['board', 'clear the board']]);
  assert.match(js, /UMODE=\{flashcards:'flip',learn:'learn',match:'match',fall:'fall',board:'board',test:'test'\}/);
  assert.doesNotThrow(() => new Function(js));
  // In a strict block the same function name twice is an error: a game's helper must not replace one of the page's own.
  assert.doesNotThrow(() => new Function(`'use strict';{${js}\n}`));
  // The names in the bar and the names the games give themselves are the same.
  const names = new Function(`${js.match(/const NAMES=\{[^}]*\}/)[0]};return NAMES`)(), GAMES = new Function(`${GAMES_JS.split('// The modes behind play')[0]};return GAMES`)();
  for (const m in GAMES) assert.equal(GAMES[m].name, names[m]);
  assert.deepEqual(Object.keys(GAMES), ['fall', 'board']);
});

test('the script parses on every kind of study page', () => {
  for (const extra of [{}, { own: { u: 'tok', id: 'a'.repeat(24), back: '/study' } }, { save: true }, { keep: true, guest: true }, { device: 'a'.repeat(24) }, { link: 'abc' }]) assert.doesNotThrow(() => new Function(page(many(4), extra).js), JSON.stringify(extra));
});

test('a set under 3 cards has no games', () => {
  const s = shell(many(2));
  assert.equal(s.$('playBtn').hidden, true);
  assert.equal(s.playable('fall'), false);
  assert.equal(s.playable('learn'), true);
  assert.equal(shell(many(3)).$('playBtn').hidden, false);
});

test('a round is up to 12 cards: due first, then new, then the rest, and what was done waits next time', () => {
  const now = Date.now(), S = { 5: { s: 3, due: now + 9e8 }, 7: { s: 1, due: now - 10 }, 9: { s: 1, due: now - 99 } };
  const s = shell(many(14), S), g = s.play();
  assert.deepEqual(g.round(), [9, 7, 0, 1, 2, 3, 4, 6, 8, 10, 11, 12]);
  for (const n of g.round().slice(0, 11)) g.right(n, 'tapped');
  g.miss(12);
  assert.deepEqual(s.gameRound().slice(0, 3), [12, 13, 5]);
});

test('typed only for a short plain answer; choices always offer a wrong one and never a second right one', () => {
  const s = shell([{ front: 'a', back: 'ATP' }, { front: 'b', back: 'x'.repeat(31) }, { front: 'c', back: 'which one?' }, { front: 'd', back: '$x^2$' }, { front: 'e', back: 'x', bh: '<b>x</b>' }, { front: 'f', back: '+' }, { front: 'A', back: 'energy' }]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(s.gameTyped), [true, false, false, false, false, false]);
  const g = s.play();
  assert.deepEqual([0, 3, 4].map(g.math), [false, true, true]);
  assert.deepEqual(g.others(0), ['x'.repeat(31), 'which one?', '$x^2$', 'x', '+', 'energy']);
  assert.deepEqual(shell([{ front: 'a', back: 'The cell' }, { front: 'b', back: 'cell' }, { front: 'c', back: 'atom' }]).play().others(0), ['atom']);
  for (let n = 0; n < 7; n++) { const c = s.gameChoices(n); assert.ok(c.includes(n) && c.length > 1 && c.length < 5 && new Set(c).size === c.length); }
  assert.ok(!s.gameChoices(0).includes(6)); // the same question
  // Every answer sits inside another: still two to pick from. All the same: nothing to pick, so not dealt.
  assert.equal(shell([{ front: 'a', back: '+' }, { front: 'b', back: '-' }, { front: 'c', back: '+' }]).gameChoices(0).length, 2);
  assert.deepEqual(shell(['a', 'b', 'c'].map((front) => ({ front, back: '+' }))).gameRound(), []);
});

test('a miss rates again once, a typed right answer rates good unless missed, a tapped one rates nothing', () => {
  const s = shell(many(6)), g = s.play();
  g.miss(0); g.miss(0); g.right(0, 'typed'); g.right(1, 'typed'); g.right(1, 'typed'); g.right(2, 'tapped');
  assert.deepEqual(s.rated, [[0, false], [1, true]]);
  assert.equal(g.grade('meaning a', 0), 2);
  assert.equal(g.grade('nope', 0), 0);
  s.gameStop(); s.gameStop();
  assert.equal(s.log.filter((x) => x === 'stop').length, 1);
  g.right(3, 'typed'); g.miss(4); g.end({ first: 1, total: 1, missed: [] });
  assert.equal(s.rated.length, 2);
  assert.equal(s.store.size, 0);
  // A browser with no room says so and the game goes on.
  const full = shell(many(6), {}, { full: true });
  assert.doesNotThrow(() => full.play().miss(0));
  assert.deepEqual(full.said, ["couldn't save that grade."]);
});

test('the end screen keeps the best result, lists the misses and plays again', () => {
  const s = shell(many(6)), end = (first, total, missed) => s.play().end({ first, total, missed });
  end(4, 6, [1, 2]);
  assert.deepEqual([s.$('dh').textContent, s.$('dp').textContent, s.$('more').textContent, s.$('missedList').list], ['4 of 6 on the first try', 'new best on this set.', 'play again', [1, 2]]);
  end(3, 3, []);
  assert.equal(s.$('dp').textContent, 'your best is 4 of 6.');
  assert.equal(s.store.get('k-best-fall'), '4/6');
  end(5, 6, [1]);
  assert.equal(s.store.get('k-best-fall'), '5/6');
  s.$('more').onclick();
  assert.equal(typeof s.log.at(-1).round, 'function');
  s.on.pagehide();
  assert.equal(s.log.at(-1), 'stop');
});

test('the sets page opens a game that was used last', () => {
  const home = (mode) => studyHomeHtml({ name: 'Rae', sets: [{ id: 'a'.repeat(24), title: 'Bio', n: 4, url: 'https://x.example/set/aaaaaaaa', cards: [], mode }], today: '2026-12-22', now: Date.now() }, 'tok', 'n');
  assert.match(home('fall'), /\?m=fall"/);
  assert.match(home('board'), /\?m=board"/);
  assert.match(home('match'), /\?m=match"/);
});
