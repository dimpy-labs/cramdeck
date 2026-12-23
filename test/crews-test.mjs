// Cramdeck crews (Ethan, 2026-11-19: "communities you can build with like study groups and classes", "Crews ... do
// it"), through the real Worker, members' own objects and the shared index on SQLite: make, join by link and by code,
// members only, add a deck (Cramdeck asks Dimpy to tell each other member; Dimpy has the limits), save a copy that
// paces to the crew's exam, study a deck, no weekly board, remove, leave, end, and a deleted account leaves
// every crew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B } from './fakes.mjs';
import { addDeck, MAX_DECKS } from '../src/crews.js';

const C = 'c'.repeat(32), D = 'd'.repeat(32);

test('a full crew can update a shared deck but cannot add another', async () => {
  const w = await world();
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const crew = (await w.post('/crews', { act: 'make', name: 'Bio' }, `__Host-o=${u}`)).headers.get('location').split('/').pop();
  const db = w.env.INDEX;
  const set = { title: 'Old', cards: [{ front: 'a', back: 'b' }] };
  for (let n = 0; n < MAX_DECKS; n++) assert.equal((await addDeck(db, crew, A, String(n), set)).added, true);
  assert.deepEqual(await addDeck(db, crew, A, '0', { ...set, title: 'Updated' }), { title: 'Updated', added: false });
  assert.equal(db.db.prepare('SELECT title FROM crew_decks WHERE set_id = ?').get('0').title, 'Updated');
  assert.deepEqual(await addDeck(db, crew, A, 'new', set), { why: 'decks' });
});

test('crews: make, join, members only, decks, exam, remove, leave, end', async () => {
  const { req, post: form, fromDimpy, dimpy, env } = await world();
  const INDEX = env.INDEX;
  const notes = () => dimpy.calls.filter((c) => c.op === 'crew_note');
  const account = async (uid, name) => {
    const u = new URL((await fromDimpy('link', { uid, name })).url).searchParams.get('u');
    const cookie = `__Host-o=${u}`;
    return { uid, u, cookie, get: (p) => req(p, { headers: { cookie } }), post: (p, fields) => form(p, fields, cookie) };
  };
  const [rae, sam, lee, kim] = [await account(A, 'Rae'), await account(B, 'Sam'), await account(C, 'Lee'), await account(D, 'Kim')];

  assert.equal((await req('/crews')).headers.get('location'), '/dimpyonboarding');
  assert.match(await (await rae.get('/crews')).text(), /no crews yet[^]*<a class="make" href="\/crews\/new">[^]*make a crew[^]*join a crew/);
  assert.match(await (await rae.get('/crews/new')).text(), /<form method="post" action="\/crews"><input type="hidden" name="act" value="make">[^]*name="name"[^]*name="exam"[^]*make the crew/);
  assert.equal((await req('/crews/new')).headers.get('location'), '/dimpyonboarding');
  assert.match((await rae.post('/crews', { act: 'make', name: 'fuck this class' })).headers.get('location'), /\/crews\/new\?why=name$/);
  const made = await rae.post('/crews', { act: 'make', name: 'Bio 101, fall', exam: '2026-12-01' });
  const id = made.headers.get('location').match(/^\/crews\/([0-9a-f]{12})$/)[1];
  let page = await (await rae.get(`/crews/${id}`)).text();
  const code = page.match(/<span class="go code">([A-Z]{6})<\/span>/)[1];
  assert.match(page, new RegExp(`value="https://cramdeck.example/crews/join/${code}"`));
  assert.doesNotMatch(page, new RegExp(A)); // no account id on the page
  assert.equal(INDEX.db.prepare('SELECT exam FROM crews').get().exam, '2026-12-01'); // the date from the creation page

  // Joining: the link shows the crew and a join button (a link alone never joins, even signed in); signed out, a log-in.
  assert.match(await (await req(`/crews/join/${code}`)).text(), /join Bio 101, fall/);
  const ask = await sam.get(`/crews/join/${code}`);
  assert.equal(ask.status, 200);
  assert.match(await ask.text(), new RegExp(`your name and picture show to everyone in this crew[^]*name="act" value="join"><input type="hidden" name="code" value="${code}">`));
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_members WHERE uid = ?').get(B).n, 0);
  assert.equal((await sam.post('/crews', { act: 'join', code })).headers.get('location'), `/crews/${id}`);
  assert.equal((await sam.get(`/crews/join/${code}`)).headers.get('location'), `/crews/${id}`); // a member goes straight in
  assert.equal((await lee.post('/crews', { act: 'join', code: code.toLowerCase() })).headers.get('location'), `/crews/${id}`);
  assert.match((await lee.post('/crews', { act: 'join', code: 'ZZZZZZ' })).headers.get('location'), /why=code/);
  assert.equal((await kim.get(`/crews/${id}`)).status, 404); // not a member
  assert.equal((await kim.post(`/crews/${id}`, { act: 'exam', exam: '2026-12-10' })).status, 404);
  assert.equal((await form(`/crews/${id}`, { act: 'leave' }, sam.cookie.replace('o=', 'o=x'))).headers.get('location'), '/dimpyonboarding');

  // Rae adds a set: Cramdeck asks Dimpy to tell each other member, once per new deck, never Rae herself.
  await rae.post('/study', { u: rae.u, act: 'cards_new', v: '', title: 'Cells', cards: JSON.stringify([{ front: 'mitochondria', back: 'the powerhouse of the cell' }, { front: 'ribosome', back: 'builds proteins' }]) });
  page = await (await rae.get(`/crews/${id}`)).text();
  const setId = page.match(/<option value="([0-9a-f]{24})">Cells<\/option>/)[1];
  await rae.post(`/crews/${id}`, { act: 'add_deck', set: setId });
  const note = { op: 'crew_note', id, who: 'Rae', title: 'Cells', crew: 'Bio 101, fall' };
  assert.deepEqual(notes().sort((x, y) => x.uid.localeCompare(y.uid)), [{ ...note, uid: B }, { ...note, uid: C }]);
  await rae.post(`/crews/${id}`, { act: 'add_deck', set: setId }); // adding again updates it, and tells nobody
  assert.equal(notes().length, 2);
  page = await (await sam.get(`/crews/${id}`)).text();
  const deckId = page.match(/href="\/crews\/[0-9a-f]{12}\/study\.([0-9a-f]{12})"/)[1];
  assert.match(page, /<b>Cells<\/b><small>2 cards · added by Rae<\/small>/);
  assert.doesNotMatch(page, /take out/); // Sam didn't add it and didn't make the crew
  assert.match(await (await sam.get(`/crews/${id}/study.${deckId}`)).text(), /"front":"ribosome"/);

  // Only the maker sets the exam; Sam's saved copy paces to it.
  const future = new Date(Date.now() + 14 * 86400000);
  const futureIso = future.toISOString().slice(0, 10);
  const futureLabel = future.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
  await sam.post(`/crews/${id}`, { act: 'exam', exam: '2027-01-15' });
  assert.equal(INDEX.db.prepare('SELECT exam FROM crews').get().exam, '2026-12-01'); // only the maker changes it
  await rae.post(`/crews/${id}`, { act: 'exam', exam: futureIso });
  assert.equal((await sam.post(`/crews/${id}`, { act: 'save', deck: deckId })).headers.get('location'), '/study');
  const samHome = await (await sam.get('/study')).text();
  assert.match(samHome, new RegExp(`>Cells</a>[^]*exam ${futureLabel}`));

  // No weekly board (Ethan, 2026-11-24: "get rid of this"): nothing about it on the page, and its form does nothing.
  page = await (await rae.get(`/crews/${id}`)).text();
  assert.doesNotMatch(page, /this week|on the board/);
  assert.equal((await sam.post(`/crews/${id}`, { act: 'board', on: '1' })).status, 303);

  // The maker removes Lee (by place in the list); Lee's decks go with him.
  await lee.post('/study', { u: lee.u, act: 'cards_new', v: '', title: 'Lee notes', cards: JSON.stringify([{ front: 'a', back: 'b' }]) });
  const leeSet = (await (await lee.get(`/crews/${id}`)).text()).match(/<option value="([0-9a-f]{24})">Lee notes<\/option>/)[1];
  await lee.post(`/crews/${id}`, { act: 'add_deck', set: leeSet });
  assert.deepEqual(notes().slice(2).map((n) => [n.uid, n.who, n.title]).sort(), [[A, 'Lee', 'Lee notes'], [B, 'Lee', 'Lee notes']]);
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_decks').get().n, 2);
  await sam.post(`/crews/${id}`, { act: 'remove', n: '2' }); // not the maker: nothing happens
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_members').get().n, 3);
  await rae.post(`/crews/${id}`, { act: 'remove', n: '2' });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_members').get().n, 2);
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_decks').get().n, 1);
  assert.equal((await lee.get(`/crews/${id}`)).status, 404);

  // Sam leaves; deleting the set takes it out; the maker's account deletion (from Dimpy) ends the crew.
  assert.equal((await sam.post(`/crews/${id}`, { act: 'leave' })).headers.get('location'), '/crews');
  await rae.post('/study', { u: rae.u, act: 'delete', v: `cards:${setId}` });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_decks').get().n, 0);
  await sam.post('/crews', { act: 'join', code });
  assert.deepEqual(await fromDimpy('wipe', { uid: A }), { deleted: true });
  assert.equal(INDEX.db.prepare('SELECT (SELECT count(*) FROM crews) + (SELECT count(*) FROM crew_members) AS n').get().n, 0);
});

test('a new crew deck is sent to Dimpy for Dimpy members only, never for a Google member', async () => {
  const { post: form, fromDimpy, dimpy, env } = await world();
  const u = new URL((await fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const rae = (p, f) => form(p, f, `__Host-o=${u}`);
  await fromDimpy('link', { uid: B, name: 'Sam' });
  await env.ACCOUNT.get(C).fetch(new Request('https://account/', { method: 'POST', headers: { 'x-uid': C }, body: JSON.stringify({ op: 'google', name: 'Lee' }) }));
  const id = (await rae('/crews', { act: 'make', name: 'Bio 101' })).headers.get('location').split('/').pop();
  for (const [uid, name] of [[B, 'Sam'], [C, 'Lee']]) env.INDEX.db.prepare('INSERT INTO crew_members (crew, uid, name, at) VALUES (?, ?, ?, 0)').run(id, uid, name);
  await rae('/study', { u, act: 'cards_new', v: '', title: 'Cells', cards: JSON.stringify([{ front: 'a', back: 'b' }]) });
  const set = JSON.parse(await env.ACCOUNT.get(A).ctx.storage.sql.exec("SELECT value FROM state WHERE key = 'cardss'").toArray()[0].value)[0].id;
  await rae(`/crews/${id}`, { act: 'add_deck', set });
  assert.deepEqual(dimpy.calls.filter((c) => c.op === 'crew_note').map((c) => c.uid), [B]);
});

// The crew's shared goal (Ethan, 2026-12-22, his pick from the games list): one total, no per-person numbers.
async function goalCrew(names = ['Rae', 'Sam', 'Lee'], extra = {}) {
  const w = await world(extra), db = w.env.INDEX, uids = [A, B, C, D];
  const who = {};
  for (const [k, name] of names.entries()) {
    const cookie = `__Host-o=${new URL((await w.fromDimpy('link', { uid: uids[k], name })).url).searchParams.get('u')}`;
    who[name] = { uid: uids[k], get: async (p) => w.req(p, { headers: { cookie } }), post: (p, f) => w.post(p, f, cookie),
      count: (p, n, headers = {}) => w.req(`${p}/count`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers }, body: JSON.stringify({ n }) }) };
  }
  const path = (await who.Rae.post('/crews', { act: 'make', name: 'Bio' })).headers.get('location'), id = path.split('/').pop();
  const code = db.db.prepare('SELECT code FROM crews').get().code;
  const deck = async (set, n, uid = A) => { await addDeck(db, id, uid, set, { title: set, cards: Array.from({ length: n }, (_, k) => ({ front: `t${k}`, back: `d${k}` })) }); return `${path}/study.${db.db.prepare('SELECT id FROM crew_decks WHERE set_id = ?').get(set).id}`; };
  const done = () => db.db.prepare('SELECT done FROM crew_goals WHERE crew = ?').get(id)?.done;
  const rows = () => db.db.prepare('SELECT count(*) AS n FROM crew_counts').get().n;
  return { w, db, who, path, id, code, deck, done, rows, join: (m) => m.post('/crews', { act: 'join', code }) };
}

test('crew goal: only the maker sets, changes and ends it; everyone sees one total and no per-person number', async () => {
  const { who: { Rae, Sam }, path, deck, done, rows, join } = await goalCrew();
  await join(Sam);
  const d = await deck('cells', 10);
  const text = async (m, p = path) => (await m.get(p)).text();
  assert.match(await text(Rae), /set a crew goal/);
  assert.doesNotMatch(await text(Sam), /crew goal/);
  assert.doesNotMatch(await text(Sam, d), /"count":1/); // no goal: the study page sends nothing
  await Sam.count(d, 3);
  assert.equal(rows(), 0);
  await Sam.post(path, { act: 'goal', goal: '20' });
  assert.equal(done(), undefined);
  for (const bad of ['0', '-5', '1.5', '100001', 'x', '']) assert.match((await Rae.post(path, { act: 'goal', goal: bad })).headers.get('location'), /why=goal$/);
  assert.match(await text(Rae, `${path}?why=goal`), /pick a number of cards from 1 to 100,000/);
  await Rae.post(path, { act: 'goal', goal: '12' });
  assert.match(await text(Sam, d), /"count":1/);
  assert.equal((await Sam.count(d, 4)).status, 204);
  await Rae.count(d, 5);
  for (const m of [Rae, Sam]) {
    const h = await text(m);
    assert.match(h, /<b>crew goal<\/b><p>9 of 12 right answers<\/p><span class="gbar" aria-hidden="true"><i style="width:75%">/);
    assert.match(await text(m, '/crews'), /9 of 12 right answers/);
    assert.doesNotMatch(h, /[^0-9](4|5) cards?[^0-9a-z]/); // nobody's own share
  }
  assert.doesNotMatch(await text(Sam), /change goal/);
  await Rae.post(path, { act: 'exam', exam: '2999-12-19' });
  assert.match(await text(Sam), /9 of 12 right answers by dec 19</);
  await Rae.post(path, { act: 'exam', exam: '2020-12-19' });
  assert.match(await text(Sam), /9 of 12 right answers</); // a date that has passed is no deadline
  await Sam.count(d, 5);
  assert.match(await text(Sam), /<b>goal reached<\/b><p>12 of 12 right answers<\/p><span class="gbar won"/);
  assert.match(await text(Sam, '/crews'), /goal reached · 12 of 12 right answers/);
  assert.doesNotMatch(await text(Sam, d), /"count":1/); // reached: nothing more is sent
  await Rae.post(path, { act: 'goal', goal: '2000' }); // a change keeps the total
  assert.match(await text(Sam), /14 of 2,000 right answers/);
  await Sam.post(path, { act: 'goal_end', sure: 'yes' });
  assert.equal(done(), 14);
  await Rae.post(path, { act: 'goal_end' }); // not confirmed
  assert.equal(done(), 14);
  await Rae.post(path, { act: 'goal_end', sure: 'yes' });
  assert.deepEqual([done(), rows()], [undefined, 0]);
  await Rae.post(path, { act: 'goal', goal: '50' });
  assert.equal(done(), 0);
});

test('crew goal: the total holds against someone running it up', async () => {
  const { w, who: { Rae, Sam, Lee, Kim }, path, id, deck, done, rows, join, db } = await goalCrew(['Rae', 'Sam', 'Lee', 'Kim']);
  await join(Sam); await join(Lee);
  const d = await deck('cells', 10), d2 = await deck('atoms', 5);
  await Rae.post(path, { act: 'goal', goal: '1000' });
  // Not a member, another crew's deck, another site, signed out, and numbers that make no sense: nothing.
  assert.equal((await Kim.count(d, 3)).status, 204);
  const other = (await Kim.post('/crews', { act: 'make', name: 'Chem' })).headers.get('location');
  await Kim.count(`${other}/study.${d.split('.').pop()}`, 3);
  await Sam.count(`${path}/study.${'f'.repeat(12)}`, 3);
  assert.equal((await Sam.count(d, 3, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await w.req(`${d}/count`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: '{"n":3}' })).status, 403);
  assert.equal((await Sam.get(`${d}/count`)).status, 405);
  for (const n of [0, -4, 1.5, '3', null, 51, 1e9]) assert.equal((await Sam.count(d, n)).status, 204);
  assert.deepEqual([done(), rows()], [0, 0]);
  // Never more than the deck has cards, per member, per day.
  for (let k = 0; k < 4; k++) await Sam.count(d, 7);
  assert.equal(done(), 10);
  await Sam.count(d2, 50);
  assert.equal(done(), 15);
  await Lee.count(d, 6);
  assert.equal(done(), 21);
  // Taking a deck out and adding it again (a new id) gives no new room.
  await Rae.post(path, { act: 'remove_deck', deck: d2.split('.').pop() });
  await Sam.count(await deck('atoms', 5), 5);
  assert.equal(done(), 21);
  // Leaving takes today's cards back off, so joining again counts them once, not twice.
  await Sam.post(path, { act: 'leave' });
  assert.deepEqual([done(), rows()], [6, 1]);
  await join(Sam); await Sam.count(d, 10);
  assert.equal(done(), 16);
  // The next day there is room again, and yesterday's rows are gone. Opening the crew alone clears them too.
  db.db.exec("UPDATE crew_counts SET day = '2020-01-01'");
  await Sam.count(d, 10);
  assert.deepEqual([done(), rows()], [26, 1]);
  db.db.exec("UPDATE crew_counts SET day = '2020-01-01'");
  await Lee.get(path);
  assert.deepEqual([done(), rows()], [26, 0]);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM crew_goals WHERE crew <> ?').bind(id).first()).n, 0);
});

test('crew goal: daily counts go when a member is removed, an account is deleted or the crew ends', async () => {
  const { w, who: { Rae, Sam, Lee }, path, deck, done, rows, join, db } = await goalCrew();
  await join(Sam); await join(Lee);
  const d = await deck('cells', 10);
  await Rae.post(path, { act: 'goal', goal: '18' });
  await Rae.count(d, 1); await Sam.count(d, 4); await Lee.count(d, 6);
  await Rae.post(path, { act: 'remove', n: '1' });
  assert.deepEqual([done(), rows()], [7, 2]);
  await w.fromDimpy('wipe', { uid: C });
  assert.deepEqual([done(), rows()], [1, 1]);
  await join(Sam); await Sam.count(d, 10); await Rae.count(d, 9);
  assert.equal(done(), 20);
  await Sam.post(path, { act: 'leave' }); // a reached goal stays reached
  assert.deepEqual([done(), rows()], [20, 1]);
  await Rae.post(path, { act: 'end', sure: 'yes' });
  assert.equal(db.db.prepare('SELECT (SELECT count(*) FROM crew_goals) + (SELECT count(*) FROM crew_counts) AS n').get().n, 0);
});

test('crew goal: sends are limited by account, not by address', async () => {
  const keys = [];
  const { who: { Rae }, path, deck, done } = await goalCrew(['Rae'], { SIGNIN_LIMIT: { limit: async ({ key }) => { keys.push(key); return { success: keys.length < 2 }; } } });
  const d = await deck('cells', 10);
  await Rae.post(path, { act: 'goal', goal: '18' });
  assert.equal((await Rae.count(d, 1)).status, 204);
  assert.equal((await Rae.count(d, 1)).status, 429);
  assert.deepEqual([keys, done()], [[`crew:${A}`, `crew:${A}`], 1]);
});

test('crew goal: the study page counts a card once a day, sends in batches, and keeps a failed send for the next', async () => {
  const { cardsHtml } = await import('../src/cards.js');
  const html = cardsHtml({ title: 't', cards: [{ front: 'a', back: 'b' }], who: A, count: 1 }, 'n');
  const code = html.slice(html.indexOf('let ccN=0'), html.indexOf("if(D.count)document.addEventListener('visibilitychange'"));
  const run = (D, answers) => {
    const store = {}, sent = [], timers = [];
    const f = new Function('D', 'K', 'localStorage', 'fetch', 'setTimeout', 'clearTimeout', 'location', `${code};return{crewCount,crewSend}`)(D, 'k',
      { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
      async (u, o) => { sent.push([u, JSON.parse(o.body).n]); const a = answers.shift() ?? 204; if (a === 'down') throw new Error('offline'); return { status: a }; },
      (fn) => timers.push(fn), () => {}, { pathname: '/crews/x/study.y' });
    return { ...f, sent, timers, store };
  };
  const p = run({ count: 1 }, ['down', 503, 204]);
  p.crewCount(0); p.crewCount(1); p.crewCount(1);
  assert.equal(p.timers.length, 1);
  p.timers[0](); await new Promise(setImmediate);
  p.crewCount(2); p.crewSend(); await new Promise(setImmediate);
  p.crewSend(); await new Promise(setImmediate); p.crewSend();
  assert.deepEqual(p.sent, [['/crews/x/study.y/count', 2], ['/crews/x/study.y/count', 3], ['/crews/x/study.y/count', 3]]);
  p.store['k-crew'] = JSON.stringify({ day: '2020-01-01', n: [0, 1, 2] }); // a new day: they count again
  p.crewCount(0); p.crewSend();
  assert.equal(p.sent.at(-1)[1], 1);
  const off = run({}, []);
  off.crewCount(0); off.crewSend();
  assert.deepEqual([off.sent, off.store], [[], {}]);
});
