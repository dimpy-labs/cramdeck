import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIndex } from './fakes.mjs';
import { pageLink, readPageLink, storeCards, getPage, putPage, listPages, dropPage, pasteText, cardsHtml, pageHeaders } from '../src/cards.js';

const env = (extra) => {
  const DB = fakeIndex();
  DB.db.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT)');
  return { DB, STATE_KEY: 'k'.repeat(64), PUBLIC_URL: 'https://cramdeck.example', USER_ID: 'u1', ...extra };
};

test('a page link is signed per student; anything changed is refused', async () => {
  const e = env();
  const url = await pageLink(e, 'u1', 'cards', 'a'.repeat(24));
  const tok = url.split('/cards/')[1];
  assert.deepEqual(await readPageLink(e, 'cards', tok), { uid: 'u1', id: 'a'.repeat(24) });
  assert.equal(await readPageLink(e, 'cards', tok.replace('u1.', 'u2.')), null);
  assert.equal(await readPageLink(e, 'cards', `${tok}x`), null);
});

test('a flashcard set Dimpy sends is stored, added to by name, and answered as data with its owner link', async () => {
  const e = env();
  const r = await storeCards(e, { title: 'Bio ch 3', cards: [{ front: 'mitochondria', back: 'makes ATP' }, { front: '', back: 'dropped' }] });
  assert.equal(r.ok, true);
  assert.match(r.id, /^[0-9a-f]{24}$/);
  assert.deepEqual({ title: r.title, n: r.n, added: r.added, update: r.update }, { title: 'Bio ch 3', n: 1, added: 1, update: false });
  assert.match(r.url, /^https:\/\/cramdeck\.example\/cards\/u1\.[0-9a-f]{24}\.[0-9a-f]{32}$/);
  const [p] = await listPages(e, 'cards');
  assert.equal(p.id, r.id);
  assert.deepEqual((await getPage(e, 'cards', p.id)).cards, [{ front: 'mitochondria', back: 'makes ATP' }]);
  const more = await storeCards(e, { update: 'bio', cards: [{ front: 'ribosome', back: 'makes proteins' }] });
  assert.deepEqual({ ok: more.ok, id: more.id, title: more.title, n: more.n, added: more.added, update: more.update }, { ok: true, id: r.id, title: 'Bio ch 3', n: 2, added: 1, update: true });
  assert.equal(more.url, r.url); // same set, same link
  assert.deepEqual(await storeCards(e, { update: 'bio', tainted: true, cards: [{ front: 'x', back: 'y' }] }), { ok: false, why: 'tainted' });
  assert.deepEqual(await storeCards(e, { update: 'chem', cards: [{ front: 'x', back: 'y' }] }), { ok: false, why: 'no_match', sets: ['Bio ch 3'] });
  assert.deepEqual(await storeCards(e, { cards: [] }), { ok: false, why: 'no_cards' });
  // With the owner's study link, the set's link carries their token, so it opens for them.
  assert.match((await storeCards({ ...e, STUDY_LINK: async () => 'https://cramdeck.example/study?u=tok.1' }, { update: 'bio', cards: [{ front: 'x', back: 'y' }] })).url, /\/cards\/u1\.[0-9a-f]{24}\.[0-9a-f]{32}\?o=tok\.1$/);
  e.DB.db.prepare('INSERT INTO state (key, value) VALUES (?, ?)').run(`prog:${p.id}`, '{}');
  await dropPage(e, 'cards', p.id);
  assert.equal(await getPage(e, 'cards', p.id), null);
  assert.equal(e.DB.db.prepare('SELECT count(*) AS n FROM state WHERE key = ?').get(`prog:${p.id}`).n, 0); // its progress goes with it
});

test('adding cards to a set keeps its exam date', async () => {
  const e = env();
  const r = await storeCards(e, { title: 'Bio ch 3', cards: [{ front: 'mitochondria', back: 'makes ATP' }] });
  await putPage(e, 'cards', { ...(await getPage(e, 'cards', r.id)), exam: '2026-12-10' }, r.id); // exam mode sets it
  await storeCards(e, { update: 'bio', cards: [{ front: 'ribosome', back: 'makes proteins' }] });
  const d = await getPage(e, 'cards', r.id);
  assert.equal(d.exam, '2026-12-10');
  assert.equal(d.cards.length, 2);
});

test('paste text is one card a line, front, Tab, back', () => {
  assert.equal(pasteText([{ front: 'a\tb', back: 'c\nd' }, { front: 'e', back: 'f' }]), 'a b\tc d\ne\tf');
});

test('nothing in a card can break out of the page or run script', () => {
  const html = cardsHtml({ title: '<img src=x onerror=alert(1)>', cards: [{ front: '</script><script>alert(1)</script>', back: 'ok' }] }, 'n0nce');
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal((html.match(/<script/g) || []).length, 1);
  assert.match(html, /<script nonce="n0nce">/);
  assert.match(pageHeaders('n0nce')['content-security-policy'], /script-src 'nonce-n0nce'/);
  assert.match(pageHeaders('n0nce')['content-security-policy'], /img-src 'self' data: /); // an uploaded profile picture in the header
});

test('the page schedules with FSRS-6: all Good gives 2, 11, 46, 163 days; a miss brings it back now and cuts its memory', async () => {
  const vm = await import('node:vm');
  const html = cardsHtml({ title: 't', cards: [{ front: 'a', back: 'b' }] }, 'n');
  const code = html.slice(html.indexOf('const __name='), html.indexOf('const due='));
  const ctx = { DAY: 864e5 };
  vm.runInNewContext(`${code};this.review=review`, ctx);
  let c = null, t = Date.parse('2026-12-01T12:00:00Z');
  const ivls = [];
  for (let k = 0; k < 4; k++) { c = ctx.review(c, 3, t); ivls.push(c.ivl); t = c.due; }
  assert.deepEqual(ivls, [2, 11, 46, 163]);
  const lapse = ctx.review(c, 1, t);
  assert.equal(lapse.ivl, 0);
  assert.equal(Math.round(lapse.s), 5); // its memory drops from 163 days to about 5
  assert.equal(ctx.review(lapse, 3, t + 864e5).ivl, 7);
});

test('typed answers: case, punctuation, parentheticals and small typos pass; numbers exact; a rival card\'s answer fails', async () => {
  const vm = await import('node:vm');
  const html = cardsHtml({ title: 't', cards: [{ front: 'a', back: 'b' }] }, 'n');
  const code = html.slice(html.indexOf('const norm='), html.indexOf('function knownCount'));
  const cards = [{ front: 'x', back: 'Mitochondria (the powerhouse)' }, { front: 'y', back: 'alkane' }, { front: 'z', back: 'alkene' }, { front: 'w', back: 'World War 2 ended in 1945' }, { front: 'v', back: 'ATP' }];
  const ctx = { order: cards.map((_, i) => i), answer: (n) => cards[n].back };
  vm.runInNewContext(`${code};this.grade=grade`, ctx);
  assert.equal(ctx.grade('mitochondria', 0), 2); // the parenthetical is optional
  assert.equal(ctx.grade('Mitochondria (the powerhouse)!', 0), 2);
  assert.equal(ctx.grade('mitocondria', 0), 1); // one typo in a long word
  assert.equal(ctx.grade('ribosome', 0), 0);
  assert.equal(ctx.grade('alkene', 1), 0); // closer to another card's answer
  assert.equal(ctx.grade('alkane', 1), 2);
  assert.equal(ctx.grade('world war 2 ended in 1944', 3), 0); // numbers must match
  assert.equal(ctx.grade('world war 2 endd in 1945', 3), 1);
  assert.equal(ctx.grade('atp', 4), 2);
  assert.equal(ctx.grade('adp', 4), 0); // no typos under 4 letters
});

test('imports: Anki text export with header lines and HTML, quoted CSV, plain CSV, and the usual separators', async () => {
  const { parseCards } = await import('../src/cards.js');
  const anki = '#separator:tab\n#html:true\n<b>mitochondria</b>\tmakes ATP<br>in cells\n';
  assert.deepEqual(parseCards(anki), [{ front: 'mitochondria', back: 'makes ATP in cells' }]);
  assert.deepEqual(parseCards('"osmosis","water moving, toward more solute"\nribosome,builds proteins'), [
    { front: 'osmosis', back: 'water moving, toward more solute' }, { front: 'ribosome', back: 'builds proteins' }]);
  assert.equal(parseCards(Array.from({ length: 400 }, (_, k) => `t${k} - d${k}`).join('\n')).length, 300);
});

test('the set page script parses (with math, teach-back and every mode in it)', () => {
  const html = cardsHtml({ title: 't', teach: true, exam: '2030-01-01', cards: [{ front: 'a', back: '$x^2$' }, { front: 'b', back: 'c' }, { front: 'd', back: 'e' }, { front: 'f', back: 'g' }] }, 'n');
  const js = html.slice(html.indexOf('<script nonce="n">') + 18, html.indexOf('</script>'));
  assert.doesNotThrow(() => new Function(js));
});

test('only a set Dimpy made says "made by dimpy"; one the student typed or copied says nothing', async () => {
  const e = env();
  const r = await storeCards(e, { title: 'Bio', cards: [{ front: 'a', back: 'b' }] });
  assert.match(cardsHtml(await getPage(e, 'cards', r.id), 'n'), /1 card · made by dimpy<\/span>/);
  await storeCards(e, { update: 'Bio', cards: [{ front: 'c', back: 'd' }] });
  assert.equal((await getPage(e, 'cards', r.id)).by, 'dimpy');
  const own = await putPage(e, 'cards', { title: 'Mine', cards: [{ front: 'a', back: 'b' }] });
  assert.doesNotMatch(cardsHtml(await getPage(e, 'cards', own), 'n'), /made by dimpy<\/span>/);
});

test('a pasted list: "## name" starts a chapter and a bare "##" ends it', async () => {
  const { parseCards, cleanCards } = await import('../src/cards.js');
  assert.deepEqual(parseCards('one - 1\n## Cells\ntwo - 2\nthree - 3\n##\nfour - 4'), [{ front: 'one', back: '1' }, { front: 'two', back: '2', chapter: 'Cells' }, { front: 'three', back: '3', chapter: 'Cells' }, { front: 'four', back: '4' }]);
  assert.deepEqual(cleanCards([{ front: 'a', back: 'b', chapter: `  ${'x'.repeat(80)} `, extra: 1 }]), [{ front: 'a', back: 'b', chapter: 'x'.repeat(60) }]);
});

test('learn types a card picked right in the very next round', () => {
  const html = cardsHtml({ title: 't', cards: Array.from({ length: 20 }, (_, i) => ({ front: `f${i}`, back: `b${i}` })) }, 'n');
  const from = html.indexOf('function nextRound');
  const code = html.slice(from, html.indexOf('\n//', from));
  const rounds = new Function(`const ROUND=7,Lv={},seen={},out=[];let roundNo=0,i=0,q=[];
    const crunch=()=>false,weakest=(x)=>x,shuffle=(x)=>x,show=()=>{};
    for(let n=0;n<20;n++)Lv[n]=0;
    ${code}
    for(let r=0;r<2;r++){nextRound();out.push(q.map((n)=>Lv[n]));q.forEach((n)=>{Lv[n]++;seen[n]=roundNo})}
    return out`)();
  assert.deepEqual(rounds, [Array(7).fill(0), Array(7).fill(1)]);
});

// The page's own learn code (what counts as sayIt, the say step, and how a card moves) run against stand-in elements.
function learnPage(cards, termFirst = true) {
  const html = cardsHtml({ title: 't', cards }, 'n'), cut = (a, b) => { const x = html.indexOf(a); return html.slice(x, html.indexOf(b, x)); };
  return new Function('cards', 'termFirst', `const els={},el=()=>({querySelector:()=>({after(){}}),firstChild:{},classList:{add(){}},setAttribute(){},removeAttribute(){},focus(){},hidden:false});
    const $=(x)=>els[x]||(els[x]=el()),N=cards.length,D={cards},order=cards.map((_,k)=>k),ratings=[],Lv={},rated={};let q=[],i=0,mode='learn',lockT=0;
    const ask=(n)=>termFirst?cards[n].front:cards[n].back,askH=(n)=>termFirst?cards[n].fh:cards[n].bh,answer=(n)=>termFirst?cards[n].back:cards[n].front;
    const sb=()=>{},crewCount=()=>{},put=()=>{},document={createElement:el},say=()=>{},spaced=(n,ok)=>ratings.push([n,ok]);
    ${cut('const norm=', '// The typed answer over')}
    ${cut('let told=false', 'function show()')}
    const show=()=>{told=false};
    ${cut('function step(', 'function verdict(')}
    return {sayIt,saying,step,Lv,ratings,start(list,lv){q=list.slice();i=0;list.forEach((n)=>{Lv[n]=lv});show()},tell(){lockT=0;tell()},done(ok){lockT=0;sayDone(ok)},early(ok){sayDone(ok)},at:()=>i,line:()=>q}`)(cards, termFirst);
}
const plainCards = (n) => Array.from({ length: n }, (_, k) => ({ front: `word${k}`, back: `meaning ${k}` }));

test('learn: a formula, a question or a sentence is said, not typed; a word, a phrase or two prices is typed', () => {
  const long = 'the pressure that pushes water across a membrane';
  const says = (front, extra = {}) => learnPage([{ front, back: 'b', ...extra }]).sayIt(0);
  assert.equal(says('x squared', { fh: '<span></span>' }), true);
  assert.equal(says('$x^2$'), true); // left as typed: could not be drawn, or not drawn yet
  assert.equal(says('\\(x^2\\)'), true);
  assert.equal(says('What is a lambda?'), true);
  assert.equal(says(long), true);
  assert.equal(says('mitochondria'), false);
  assert.equal(says('Parasympathetic nervous system'), false);
  assert.equal(says('ATP (adenosine triphosphate, the energy a cell spends)'), false); // the parenthetical is optional
  assert.equal(says('from $5 to $10'), false);
  // Answering with the term, the definition is what they would type.
  assert.equal(learnPage([{ front: 'osmosis', back: long }], false).sayIt(0), true);
  assert.equal(learnPage([{ front: long, back: 'osmosis' }], false).sayIt(0), false);
});

test('learn: one right pick never masters a formula card; know it after the answer does, and rates it good once', () => {
  const p = learnPage([{ front: '$x^2$', back: 'x squared', fh: '<i></i>' }, ...plainCards(5)]);
  p.start([0], 0);
  assert.equal(p.saying(), false); // picked first
  p.step(true);
  assert.deepEqual([p.Lv[0], p.ratings], [1, []]);
  p.start([0], 1);
  assert.equal(p.saying(), true);
  p.done(true);
  assert.equal(p.Lv[0], 1); // nothing counts before the answer is shown
  p.tell();
  p.early(true);
  assert.equal(p.Lv[0], 1); // the second half of a double tap
  p.done(true);
  assert.deepEqual([p.Lv[0], p.ratings, p.at()], [2, [[0, true]], 1]);
});

test('learn: still learning puts the card back a step, brings it back this round and rates again only once', () => {
  const p = learnPage([{ front: '$x^2$', back: 'x squared', fh: '<i></i>' }, ...plainCards(6)]);
  p.start([0, 1, 2, 3, 4, 5, 6], 1);
  p.tell();
  p.done(false);
  const back = p.line().lastIndexOf(0);
  assert.equal(p.Lv[0], 0);
  assert.ok(back >= 2 && back <= 5, String(back));
  for (const lv of [1, 1]) { p.start([0], lv); p.tell(); p.done(false); }
  p.start([0], 1); p.tell(); p.done(true);
  assert.deepEqual([p.Lv[0], p.ratings], [2, [[0, false]]]);
  // A set too small for choices has no pick step to fall back to.
  const two = learnPage([{ front: '$x^2$', back: 'a', fh: '<i></i>' }, { front: 'b', back: 'c' }]);
  two.start([0], 1); two.tell(); two.done(false);
  assert.deepEqual([two.Lv[0], two.ratings, two.saying()], [1, [[0, false]], true]);
});

test('sharing again reuses the live link of the same length until half its time is gone', async () => {
  const { addShare, listShares } = await import('../src/cards.js');
  const kv = new Map([['cards:x', JSON.stringify({ title: 'Bio', cards: [] })]]);
  const env = { DB: { prepare: () => ({ bind: (k, v) => ({ first: async () => (kv.has(k) ? { value: kv.get(k) } : null), run: async () => { kv.set(k, v); } }) }) } };
  const t = Date.now(), H = 3600000;
  const a = await addShare(env, 'x', 1, t);
  assert.equal((await addShare(env, 'x', 1, t + 11 * H)).sh, a.sh);
  assert.notEqual((await addShare(env, 'x', 1, t + 13 * H)).sh, a.sh);
  assert.equal((await listShares(env, t + 13 * H)).length, 2);
});
