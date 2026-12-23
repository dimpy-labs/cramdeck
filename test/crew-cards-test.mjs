// Covering a crew's decks together and its tough cards (src/crew-cards.js), through the real Worker, and the study page's
// own code that says which cards were right and missed (src/cards.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './fakes.mjs';
import { addDeck, setExam } from '../src/crews.js';
import { cardsHtml } from '../src/cards.js';
import { report, cardKey } from '../src/crew-cards.js';

const card = (k, back = `d${k}`) => ({ front: `t${k}`, back }), cardsOf = (n, from = 0) => Array.from({ length: n }, (_, k) => card(k + from));
const HEX = 'abcdef0123';

// A crew of n (Rae made it), and a deck of ten.
async function crewOf(n, extra) {
  const w = await world(extra), db = w.env.INDEX, m = [];
  for (let k = 0; k < n; k++) {
    const uid = HEX[k].repeat(32), cookie = `__Host-o=${new URL((await w.fromDimpy('link', { uid, name: `Student${k}` })).url).searchParams.get('u')}`;
    m.push({ uid, cookie, get: (p) => w.req(p, { headers: { cookie } }), text: async (p) => (await w.req(p, { headers: { cookie } })).text(), post: (p, f) => w.post(p, f, cookie),
      send: (p, body, headers = {}) => w.req(`${p}/count`, { method: 'POST', headers: { cookie, 'sec-fetch-site': 'same-origin', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  }
  const path = (await m[0].post('/crews', { act: 'make', name: 'Bio' })).headers.get('location').split('?')[0], id = path.split('/').pop(), code = db.db.prepare('SELECT code FROM crews').get().code;
  const join = (who) => who.post('/crews', { act: 'join', code });
  for (const x of m.slice(1)) await join(x);
  const put = async (set, cards, uid = m[0].uid) => { await addDeck(db, id, uid, set, { title: set, cards }); return deckOf(set); };
  const deckOf = (set) => { const d = db.db.prepare('SELECT id, at FROM crew_decks WHERE set_id = ? AND crew = ?').get(set, id); return { id: d.id, at: d.at, path: `${path}/study.${d.id}` }; };
  const all = (q, ...a) => db.db.prepare(q).all(...a), n1 = (t) => all(`SELECT count(*) AS n FROM ${t}`)[0].n;
  return { w, db, m, path, id, put, deckOf, join, all, cover: () => n1('crew_cover'), misses: () => n1('crew_misses') };
}
const miss = async (d, cards, ...who) => { for (const x of who) assert.equal((await x.send(d.path, { n: 0, at: d.at, ok: [], miss: cards })).status, 204); };
const right = (d, cards, x) => x.send(d.path, { n: cards.length, at: d.at, ok: cards, miss: [] });
const TOUGH = /tough for this crew/;

test('cover: a card any member got right fills its square for everyone, once, with no account kept', async () => {
  const { m, put, path, all, cover } = await crewOf(2), d = await put('cells', cardsOf(60));
  assert.match(await m[1].text(path), /<small>0 of 60 covered<\/small><svg [^>]*aria-hidden="true"><path d="M0 2.5h278M0 9.5h138"\/><\/svg>/);
  assert.match(await m[1].text(d.path), new RegExp(`"crewAt":${d.at}`));
  await right(d, [0, 1, 39, 40, 5], m[0]); await right(d, [1, 5], m[1]); await right(d, [1], m[1]);
  assert.equal(cover(), 5);
  assert.deepEqual(Object.keys(all('SELECT * FROM crew_cover')[0]), ['crew', 'deck', 'card']);
  for (const x of m) assert.match(await x.text(path), /5 of 60 covered<\/small><svg [^>]*><path d="[^"]*"\/><path class="on" d="M0 2.5h12M35 2.5h5M273 2.5h5M0 9.5h5"\/>/);
  await right(d, Array.from({ length: 50 }, (_, k) => k), m[1]); await right(d, Array.from({ length: 10 }, (_, k) => k + 50), m[1]);
  assert.match(await m[0].text(path), /class="cover all"><small>all 60 covered/);
});

test('cover: a changed card is not covered, a moved one still is, and a late send from the old deck changes nothing', async () => {
  const { m, put, path, cover, misses } = await crewOf(2), d = await put('cells', cardsOf(4));
  await right(d, [0, 1, 2], m[0]); await miss(d, [2, 3], m[1]);
  const d2 = await put('cells', [card(1), card(0), card(2, 'new words'), card(3)]);
  assert.ok(d2.at > d.at && d2.id === d.id);
  assert.match(await m[0].text(path), /2 of 4 covered<\/small>.*class="on" d="M0 2.5h12"/);
  assert.deepEqual([cover(), misses()], [2, 1]);
  assert.equal((await right(d, [3], m[0])).status, 204); await miss(d, [0], m[0]);
  assert.deepEqual([cover(), misses()], [2, 1]);
  // Two updates in the same moment are still two versions.
  const a = await put('cells', cardsOf(4)), b = await put('cells', cardsOf(5)); assert.ok(b.at > a.at);
});

test('the version is checked again as it writes: a deck updated, or a member gone, between the read and the write', async () => {
  for (const between of [(c) => c.put('cells', [card(9), card(8)]), (c) => c.m[1].post(c.path, { act: 'leave' }), (c) => c.m[0].post(c.path, { act: 'remove_deck', deck: c.deckOf('cells').id }), (c) => c.m[0].post(c.path, { act: 'end', sure: 'yes' })]) {
    const c = await crewOf(2), d = await c.put('cells', cardsOf(4)), batch = c.db.batch;
    c.db.batch = async (l) => { c.db.batch = batch; await between(c); return batch(l); };
    await report(c.db, { crew: c.id, uid: c.m[1].uid, deck: d.id, at: d.at, ok: [0], miss: [1] });
    assert.deepEqual([c.cover(), c.misses()], [0, 0], String(between));
  }
});

test('a right answer from an old deck, landing as the deck changes, takes no miss away', async () => {
  const c = await crewOf(2), d = await c.put('cells', cardsOf(4)), batch = c.db.batch;
  await miss(d, [1], c.m[1]);
  c.db.batch = async (l) => { c.db.batch = batch; await c.put('cells', cardsOf(5)); return batch(l); };
  await report(c.db, { crew: c.id, uid: c.m[1].uid, deck: d.id, at: d.at, ok: [1], miss: [] });
  assert.deepEqual([c.cover(), c.misses()], [0, 1]);
});

test('only a member can report, from this site, on their crew\'s own deck; nonsense is dropped', async () => {
  const { w, m, put, path, cover, misses, db } = await crewOf(3), d = await put('cells', cardsOf(4));
  await m[2].post(path, { act: 'leave' });
  const body = { n: 1, at: d.at, ok: [0], miss: [1] };
  assert.equal((await m[2].send(d.path, body)).status, 204);
  assert.equal((await m[1].send(d.path, body, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await w.req(`${d.path}/count`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) })).status, 403);
  assert.equal((await m[1].get(`${path}/tough/count`)).status, 405);
  assert.equal((await m[1].send(`${path}/tough`, { decks: [{ deck: d.id, ...body }] }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await m[2].send(`${path}/tough`, { decks: [{ deck: d.id, ...body }] })).status, 204);
  assert.equal((await m[2].get(`${path}/tough`)).status, 404);
  const other = (await m[2].post('/crews', { act: 'make', name: 'Chem' })).headers.get('location').split('?')[0];
  await m[2].send(`${other}/study.${d.id}`, body);
  await m[1].post('/crews', { act: 'join', code: db.db.prepare("SELECT code FROM crews WHERE name = 'Chem'").get().code });
  await m[1].send(`${other}/study.${d.id}`, body); // in both crews, but the deck is not that one's
  for (const bad of [{ ...body, at: String(d.at) }, { ...body, at: d.at - 1 }, { ...body, at: null }, { at: d.at, ok: 'x', miss: { 0: 1 } }, { at: d.at, ok: [-1, 1.5, '0', null, 4, 1e9, [0]], miss: [99] }, 'x', '[]', 'null', `{"at":${d.at},"ok":[0${',0'.repeat(5000)}]}`]) assert.equal((await m[1].send(d.path, bad)).status, 204);
  for (const bad of [{ decks: 'x' }, { decks: [null, 1, { deck: 'x' }, { deck: d.id }] }, {}, 'x']) assert.equal((await m[1].send(`${path}/tough`, bad)).status, 204);
  assert.deepEqual([cover(), misses()], [0, 0]);
  await m[1].send(d.path, body); await m[1].send(d.path, body);
  assert.deepEqual([cover(), misses()], [1, 1]);
  assert.equal(db.db.prepare('SELECT uid FROM crew_misses').get().uid, m[1].uid);
});

test('a miss goes when the same member gets the card right, and only theirs; right then missed is both', async () => {
  const { m, put, all, cover } = await crewOf(3), d = await put('cells', cardsOf(4)), who = () => all('SELECT uid FROM crew_misses').map((r) => r.uid).sort();
  await miss(d, [1], m[0], m[1]);
  await right(d, [1], m[2]); assert.equal(who().length, 2);
  await right(d, [1], m[0]); assert.deepEqual(who(), [m[1].uid]);
  await m[0].send(d.path, { n: 0, at: d.at, ok: [2], miss: [2] });
  assert.deepEqual([who().length, cover()], [2, 2]);
});

test('tough: only with five members and a card three of them missed; the button and the page agree', async () => {
  const { m, put, path, join, deckOf } = await crewOf(5), d = await put('cells', cardsOf(4));
  const there = async () => { const h = await m[4].text(path), r = await m[4].get(`${path}/tough`); assert.equal(TOUGH.test(h), r.status === 200); if (r.status !== 200) assert.equal(r.headers.get('location'), path); return r.status === 200; };
  await miss(d, [1, 2], m[0], m[1]); await miss(d, [1], m[1]); // the same member again is still one
  assert.equal(await there(), false);
  await miss(d, [1], m[2]); assert.equal(await there(), true);
  const h = await m[4].text(`${path}/tough`);
  assert.deepEqual([[...h.matchAll(/"front":"(t\d)"/g)].map((x) => x[1]), JSON.parse(h.match(/"crewSrc":(\[\[.*?\]\])/)[1])], [['t1'], [[d.id, d.at, 1]]]);
  assert.doesNotMatch(h, /Student[0-3]|crewAt"/);
  for (const x of m.slice(0, 4)) assert.ok(!h.includes(x.uid));
  assert.doesNotMatch((await m[4].text(path)).match(/<div class="acts">[^]*?<\/div>/)[0], /\d members|\d (people|missed)/);
  await m[3].post(path, { act: 'leave' }); assert.equal(await there(), false); // four members
  await join(m[3]); assert.equal(await there(), true);
  await m[2].post(path, { act: 'leave' }); await join(m[2]); assert.equal(await there(), false); // their miss left with them
  await miss(d, [1], m[2]); assert.equal(await there(), true);
  await right(d, [1], m[0]); assert.equal(await there(), false);
  await miss(d, [1], m[0]); assert.equal(await there(), true);
  await put('cells', [card(0), card(1, 'fixed'), card(2)]); assert.equal(await there(), false);
  assert.equal(deckOf('cells').id, d.id);
});

test('tough: thirty at most, the most missed first in, set out deck by deck, and answers go to each card\'s own deck', async () => {
  const { m, put, path, all, misses } = await crewOf(5), a = await put('cells', cardsOf(25)), b = await put('atoms', cardsOf(25, 100));
  const list = (n) => Array.from({ length: n }, (_, k) => k);
  await miss(a, list(25), m[0], m[1], m[2]); await miss(b, list(25), m[0], m[1], m[2], m[3]);
  const src = JSON.parse((await m[0].text(`${path}/tough`)).match(/"crewSrc":(\[\[.*?\]\])/)[1]);
  assert.equal(src.length, 30);
  assert.equal(src.filter(([d]) => d === b.id).length, 25);
  assert.ok(src.every(([d], k) => !k || d === src[k - 1][0] || !src.slice(0, k - 1).some(([x]) => x === d)));
  await m[0].post(path, { act: 'goal', goal: '100' });
  const before = misses();
  assert.equal((await m[0].send(`${path}/tough`, { decks: [{ deck: a.id, at: a.at, n: 2, ok: [0, 1], miss: [] }, { deck: b.id, at: b.at, n: 1, ok: [3], miss: [4] }] })).status, 204);
  assert.equal(misses(), before - 3);
  assert.deepEqual(all('SELECT deck, count(*) AS n FROM crew_cover GROUP BY deck ORDER BY n DESC').map((r) => ({ ...r })), [{ deck: a.id, n: 2 }, { deck: b.id, n: 1 }]);
  assert.equal(all('SELECT done FROM crew_goals')[0].done, 3);
  assert.deepEqual(all('SELECT deck, n FROM crew_counts ORDER BY n DESC').map((r) => ({ ...r })), [{ deck: a.id, n: 2 }, { deck: b.id, n: 1 }]);
  // A send names ten decks at most.
  const more = []; for (let k = 0; k < 11; k++) more.push(await put(`s${k}`, cardsOf(1)));
  await m[1].send(`${path}/tough`, { decks: more.map((x) => ({ deck: x.id, at: x.at, n: 1, ok: [0], miss: [] })) });
  assert.equal(all('SELECT done FROM crew_goals')[0].done, 13);
});

test('misses go after 30 days and once the exam date has passed; cover stays', async () => {
  const { m, put, path, db, id, cover, misses } = await crewOf(5), d = await put('cells', cardsOf(4)), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await right(d, [0], m[0]); await miss(d, [1], m[0], m[1], m[2]);
  db.db.prepare('UPDATE crew_misses SET day = ?').run(day(-30)); await m[0].get(path); assert.equal(misses(), 3);
  db.db.prepare('UPDATE crew_misses SET day = ? WHERE uid = ?').run(day(-31), m[0].uid); assert.doesNotMatch(await m[1].text(path), TOUGH); assert.equal(misses(), 2);
  await miss(d, [1], m[0]); await setExam(db, id, m[0].uid, day(0)); assert.match(await m[1].text(path), TOUGH);
  await setExam(db, id, m[0].uid, day(-1)); assert.equal((await m[1].get(`${path}/tough`)).status, 303); assert.equal(misses(), 0);
  await miss(d, [1], m[0]); assert.deepEqual([misses(), cover()], [0, 1]);
});

test('rows go with the deck, the set, the member, the account and the crew', async () => {
  const c = await crewOf(5), { m, put, path, cover, misses, w, db, id } = c;
  let d = await put('cells', cardsOf(4)), e = await put('bio', cardsOf(3), m[1].uid);
  const both = async (x) => { await right(x, [0], m[2]); await miss(x, [1, 2], m[2], m[3]); };
  await both(d); await both(e); assert.deepEqual([cover(), misses()], [2, 8]);
  await m[2].post(path, { act: 'remove_deck', deck: d.id }); assert.deepEqual([cover(), misses()], [2, 8]); // neither theirs nor the maker
  await m[0].post(path, { act: 'remove_deck', deck: d.id }); assert.deepEqual([cover(), misses()], [1, 4]);
  await m[3].post(path, { act: 'leave' }); assert.deepEqual([cover(), misses()], [1, 2]);
  await m[1].post(path, { act: 'leave' }); assert.deepEqual([cover(), misses()], [0, 0]); // their deck went with them
  // A set deleted by its owner takes the crew's copy and its rows.
  await m[0].post('/study', { u: m[0].cookie.slice(9), act: 'cards_new', v: '', title: 'Mine', cards: JSON.stringify(cardsOf(4)) });
  const set = (await m[0].text(path)).match(/<option value="([0-9a-f]{24})">Mine</)[1];
  await m[0].post(path, { act: 'add_deck', set }); await both(c.deckOf(set)); assert.equal(misses(), 2 + 0); // m[3] is out
  await m[0].post('/study', { u: m[0].cookie.slice(9), act: 'delete', v: `cards:${set}` }); assert.deepEqual([cover(), misses()], [0, 0]);
  d = await put('cells', cardsOf(4)); await both(d); assert.equal(misses(), 2);
  await w.fromDimpy('wipe', { uid: m[2].uid }); assert.deepEqual([cover(), misses()], [1, 0]);
  await miss(d, [1], m[4]);
  await m[0].post(path, { act: 'end', sure: 'yes' }); assert.deepEqual([cover(), misses(), db.db.prepare('SELECT count(*) AS n FROM crews WHERE id = ?').get(id).n], [0, 0, 0]);
});

test('when only the card part fails the goal still counts, and 202 asks for the cards again', async () => {
  const { m, put, path, db, all } = await crewOf(1), d = await put('cells', cardsOf(4));
  await m[0].post(path, { act: 'goal', goal: '10' });
  db.db.exec('ALTER TABLE crew_cover RENAME TO off');
  assert.equal((await right(d, [0, 1], m[0])).status, 202);
  assert.equal(all('SELECT done FROM crew_goals')[0].done, 2);
});

test('sixty decks of 300 cards: a light page, quickly', async () => {
  const { m, put, path, db, id, all } = await crewOf(1);
  for (let k = 0; k < 60; k++) await put(`set${k}`, Array.from({ length: 300 }, (_, i) => ({ front: `term ${k} ${i}`, back: 'a definition of an ordinary length, about a line and a half of text on a phone '.repeat(2) + i })));
  const ins = db.db.prepare('INSERT INTO crew_cover (crew, deck, card) VALUES (?, ?, ?)');
  db.db.exec('BEGIN'); for (const d of all('SELECT id, cards FROM crew_decks')) JSON.parse(d.cards).forEach((c, i) => { if (i % 2) ins.run(id, d.id, cardKey(c)); }); db.db.exec('COMMIT');
  await m[0].get(path); const t = performance.now(), h = await m[0].text(path), ms = performance.now() - t;
  assert.equal(h.match(/150 of 300 covered/g).length, 60);
  console.log(`crew page: ${Math.round(ms)} ms, ${Math.round(h.length / 1024)} KB`);
  assert.ok(h.length < 250000, String(h.length)); assert.ok(ms < 1500, String(ms));
});

// The page's own code. cut takes a piece of the study page's script.
const js = (() => { const h = cardsHtml({ title: 't', cards: cardsOf(4), crewAt: 7 }, 'n'); return h.slice(h.indexOf('<script nonce="n">') + 18, h.lastIndexOf('</script>')); })();
const cut = (a, b) => { const x = js.indexOf(a), y = js.indexOf(b, x); assert.ok(x > 0 && y > x, a); return js.slice(x, y); };
const tick = () => new Promise(setImmediate);
// answers: what each send gets back: a status, 'down', or a promise of one.
function client(D, answers = []) {
  const store = {}, sent = [], timers = [], on = {}, document = { hidden: false, addEventListener: (k, f) => { on[k] = f; } };
  const page = new Function('D', 'K', 'localStorage', 'fetch', 'setTimeout', 'clearTimeout', 'location', 'document', 'env', `
    const LOGN=12,S={},DAY=864e5,N=D.cards.length,DONE=()=>{},pace=DONE,rvUi=DONE,toast=DONE,rvShow=DONE,say=DONE,save=()=>{if(env.full)throw new Error('full');localStorage.setItem(K,JSON.stringify(S))},capDays=()=>0,capIvl=(x)=>x,ivSay=DONE,GN=[],$=()=>({textContent:''}),ask=DONE;
    const review=(c,g,t)=>({s:g,last:t}),sched=review;let U=[],cur=0,shown=true,lockT=0,cnt=[0,0,0,0,0],doneN=0,parked=false,rv=true,left=0,mMiss=new Set(),Lv={},q=[],i=0;let rated={};const show=DONE;
    ${cut('const keep=', 'const due=')}
    ${cut('function spaced(', '\n')}
    ${cut('let ccN={}', '// The exam date: the student')}
    ${cut('function rate(', '// Undo (the top bar').replace('now=Date.now()', 'now=++env.t')}
    ${cut('function undo(', '// The end of a review')}
    ${cut('function step(', 'function verdict(')}
    ${cut('function matched(', 'function tap(')}
    return{spaced,step,matched,crewSend,crewCount,rate:(n,g)=>{cur=n;shown=true;lockT=0;rate(g)},undo,clearU:()=>{U=[]},learn:(l)=>{q=l;i=0;Lv={};rated={};l.forEach((n)=>{Lv[n]=0})},round:(k)=>{left=k;mMiss=new Set()},take:()=>{left--},queued:()=>coQ.length}`)(D, 'k',
    { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    async (u, o) => { sent.push([u, JSON.parse(o.body)]); const a = await (answers.shift() ?? 204); if (a === 'down') throw new Error('offline'); return { status: a }; },
    (f, ms) => { timers.push(ms); return timers.length; }, () => {}, { pathname: D.crewSrc ? '/crews/x/tough' : '/crews/x/study.y' }, document, client.env = { t: 5, full: false });
  const flush = async () => { page.crewSend(); await tick(); await tick(); };
  return { ...page, sent, timers, store, flush, env: client.env, hide: async (h = true) => { document.hidden = h; on.visibilitychange?.(); await tick(); await tick(); }, last: () => { const b = sent.at(-1)?.[1]; return b && [b.n, b.ok, b.miss]; } };
}
const D = (extra = {}) => ({ cards: cardsOf(8), crewAt: 7, ...extra });

test('page: a deck outside a crew sends nothing at all, whatever happens on it', async () => {
  const p = client({ cards: cardsOf(8) });
  p.spaced(0, true); p.spaced(1, false); p.rate(2, 1); p.rate(3, 3); p.undo(); p.learn([4]); p.step(false); p.round(6); p.matched(5, 'back', 5, 'front'); p.matched(6, 'back', 7, 'front');
  await p.flush(); await p.hide();
  assert.deepEqual([p.sent, p.timers, Object.keys(p.store)], [[], [], ['k']]);
  for (const x of [{}, { save: true }, { link: 'abc' }, { keep: true, guest: true, exit: '/community/x' }]) assert.doesNotMatch(cardsHtml({ title: 't', cards: cardsOf(3), ...x }, 'n'), /"crew(At|Src)":|"count":/);
});

test('page: flashcards and test say each card once, right or missed, with or without a goal', async () => {
  const p = client(D());
  p.spaced(0, true); p.spaced(1, false); p.spaced(2, true); p.spaced(1, false);
  assert.deepEqual(p.timers, [1e4]);
  await p.flush(); await p.flush();
  assert.deepEqual(p.sent, [['/crews/x/study.y/count', { n: 0, at: 7, ok: [0, 2], miss: [1] }]]);
  p.spaced(1, true); await p.flush(); assert.deepEqual(p.last(), [0, [1], []]);
  p.spaced(3, true); p.spaced(3, false); p.spaced(4, false); p.spaced(4, true); await p.flush(); assert.deepEqual(p.last(), [0, [3, 4], [3]]);
  const g = client(D({ count: 1 }));
  g.spaced(0, true); g.spaced(1, false); assert.deepEqual(g.timers, [1e4, 3000]); // a goal's count goes after 3 seconds, as it did
 
  await g.flush(); assert.deepEqual(g.last(), [1, [0], [1]]);
  g.spaced(0, true); await g.flush(); assert.deepEqual(g.last(), [0, [0], []]); // the goal counts it once a day
});

test('page: learn is right when a card is mastered, not at the pick, and a miss is said once', async () => {
  const p = client(D({ count: 1 }));
  p.learn([0]); p.step(true); await p.flush(); assert.equal(p.sent.length, 0);
  p.learn([2]); p.step(false); p.step(false);
  await p.flush(); assert.deepEqual(p.last(), [0, [], [2]]);
  const m = client(D({ count: 1 })); m.learn([3, 3]); m.step(true); m.step(true); await m.flush();
  assert.deepEqual(m.sent.map((x) => x[1]), [{ n: 1, at: 7, ok: [3], miss: [] }]);
});

test('page: a review grade waits while it can be undone, hard is neither, and an undone one is never sent', async () => {
  const p = client(D({ count: 1 }));
  p.rate(0, 1); p.rate(1, 2); p.rate(2, 3); p.rate(3, 4);
  await p.flush(); assert.deepEqual(p.sent.map((x) => x[1]), [{ n: 2 }]); // the goal does not wait, as before
  p.undo(); p.undo(); p.rate(2, 1); // 3 taken back, 2 graded again
  p.clearU(); await p.flush(); assert.deepEqual(p.last(), [0, [], [0, 2]]);
  await p.flush(); assert.equal(p.sent.length, 2);
  // Eleven grades: the oldest can no longer be undone, so it goes.
  const q = client(D()); for (let k = 0; k < 11; k++) q.rate(k % 8, 3); await q.flush(); assert.deepEqual(q.last(), [0, [0], []]);
  await q.hide(); assert.deepEqual(q.last()[1].sort(), [0, 1, 2, 3, 4, 5, 6, 7]); assert.equal(q.queued(), 0);
  // A grade taken back while its send was failing stays taken back.
  let land; const r = client(D(), [new Promise((x) => { land = x; })]); r.rate(5, 1); await r.hide(); r.undo(); land('down'); await tick(); await tick(); r.clearU(); await r.flush(); assert.equal(r.sent.length, 1);
});

test('page: match says a first-try pair is right, a wrong pair is a miss of the card tapped first, and no more', async () => {
  const d = D({ count: 1 }); d.cards[6] = card(6, 'd5'); // two cards with the same back
  const p = client(d), pair = (n) => { p.matched(n, 'back', n, 'front'); p.take(); };
  p.round(6); pair(0); p.matched(1, 'back', 2, 'front'); pair(1); pair(2);
  p.matched(3, 'back', 4, 'back'); // two terms: a slip, not an answer
  p.matched(5, 'back', 6, 'front'); // the words it was looking for
  pair(3); pair(4); pair(5); // the last pair is not a choice
  await p.flush(); assert.deepEqual([p.last(), p.sent.length], [[0, [0, 2, 3, 4], [1]], 1]);
  p.round(2); p.matched(4, 'front', 3, 'back'); await p.flush(); assert.deepEqual(p.last(), [0, [], [4]]);
});

test('page: failed sends go again with the next one, one at a time and in order', async () => {
  for (const bad of ['down', 429, 503, 202]) {
    const p = client(D({ count: 1 }), [bad]);
    p.spaced(0, false); p.spaced(1, true); await p.flush(); p.spaced(0, true); await p.flush();
    assert.deepEqual(p.last(), [bad === 202 ? 1 : 2, [1, 0], []], String(bad));
  }
  let land; const p = client(D({ count: 1 }), [new Promise((r) => { land = r; })]);
  p.spaced(0, false); await p.flush(); p.spaced(0, true); await p.flush();
  assert.deepEqual(p.sent.map((x) => x[1]), [{ n: 0, at: 7, ok: [], miss: [0] }, { n: 1 }]); // the goal does not wait for it
  await p.hide(); assert.equal(p.sent.length, 2);
  land(204); await tick(); await tick(); assert.deepEqual(p.last(), [0, [0], []]);
  // A miss whose send failed goes before the right answer given while it was on its way.
  const o = client(D(), [new Promise((r) => { land = r; })]);
  o.spaced(0, false); await o.flush(); o.spaced(0, true); land('down'); await tick(); await tick(); await o.flush();
  assert.deepEqual(o.last(), [0, [0], []]);
});

test('page: a browser with no room still says a miss, and never stops studying', async () => {
  const p = client(D()); p.env.full = true;
  assert.throws(() => p.spaced(0, false)); await p.flush(); assert.deepEqual(p.last(), [0, [], [0]]);
});

test('page: a round of tough cards counts each card under its own deck, ten decks a send', async () => {
  const src = [['a', 1, 4], ['a', 1, 6], ['b', 2, 0]], p = client(D({ crewAt: undefined, count: 1, crewSrc: src }));
  p.store['dimpy-cards-b-crew'] = JSON.stringify({ day: new Date().toISOString().slice(0, 10), n: [0] }); // counted on its own page today
  p.spaced(0, true); p.spaced(1, false); p.spaced(2, true); await p.flush();
  assert.deepEqual(p.sent, [['/crews/x/tough/count', { decks: [{ deck: 'a', at: 1, n: 1, ok: [4], miss: [6] }, { deck: 'b', at: 2, n: 0, ok: [0], miss: [] }] }]]);
  const many = client({ cards: cardsOf(12), count: 1, crewSrc: cardsOf(12).map((_, k) => [`d${k}`, k, 0]) });
  for (let k = 0; k < 12; k++) many.spaced(k, true);
  await many.flush(); await many.flush();
  assert.deepEqual(many.sent.map((x) => x[1].decks.length), [10, 2]);
  assert.ok(many.sent.every((x) => x[1].decks.every((g) => g.n === 1 && g.ok.length === 1)));
  assert.doesNotThrow(() => new Function(cardsHtml({ title: 't', cards: cardsOf(3), crewSrc: src }, 'n').match(/<script nonce="n">([^]*)<\/script>/)[1]));
});

test('the crew page styles its own button row, never the page header that shares its class name', async () => {
  const { crewHtml } = await import('../src/crewshtml.js');
  const h = crewHtml({ crew: { id: 'x', name: 'Bio', owner: 1, exam: '' }, members: [], decks: [], goal: null }, { me: 1, slots: { acts: '<a>go</a>' } });
  assert.match(h, /<header class="top">[^]*class="acts"/);
  assert.match(h, /\.pane>\.acts\{/);
  assert.doesNotMatch(h, /[\n}]\.acts\{[^}]*margin:0 0/);
});

test('one send counts 50 card numbers at most, over all its decks, and a repeated miss writes nothing', async () => {
  const c = await crewOf(2), a = await c.put('cells', cardsOf(60)), b = await c.put('atoms', cardsOf(60, 100)), all = Array.from({ length: 60 }, (_, k) => k);
  await c.m[1].send(`${c.path}/tough`, { decks: [{ deck: a.id, at: a.at, n: 0, ok: all.slice(0, 30), miss: [] }, { deck: b.id, at: b.at, n: 0, ok: [], miss: all }] });
  assert.deepEqual([c.cover(), c.misses()], [30, 20]);
  await miss(b, all.slice(0, 20), c.m[1]);
  const n = () => c.db.db.prepare('SELECT total_changes() AS n').get().n, was = n();
  await report(c.db, { crew: c.id, uid: c.m[1].uid, deck: b.id, at: b.at, ok: [], miss: all.slice(0, 20) });
  assert.equal(n(), was);
});
