// Cramdeck crews (Ethan, 2026-11-19: "communities you can build with like study groups and classes", "Crews ... do
// it"), through the real Worker, members' own objects and the shared index on SQLite: make, join by link and by code,
// members only, add a deck (Cramdeck asks Dimpy to tell each other member; Dimpy has the limits), save a copy that
// paces to the crew's exam, study a deck, no weekly board, remove, leave, end, and a deleted account leaves
// every crew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world, A, B } from './fakes.mjs';
import { addDeck, MAX_DECKS, monday, getGoal, setGoal, countCards, myCrews, leave, joinCrew } from '../src/crews.js';

const C = 'c'.repeat(32), D = 'd'.repeat(32);

// What the maker's page sends to remove someone: the moment they joined.
const joinedAt = (page, name) => page.match(new RegExp(`<b>remove ${name}\\?</b>[^]*?name="at" value="(\\d+)"`))[1];

test('a full crew can update a shared deck but cannot add another', async () => {
  const w = await world();
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const crew = (await w.post('/crews', { act: 'make', name: 'Bio' }, `__Host-o=${u}`)).headers.get('location').split('?')[0].split('/').pop();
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
  const id = made.headers.get('location').match(/^\/crews\/([0-9a-f]{12})(?:\?tab=invite)$/)[1];
  let page = await (await rae.get(`/crews/${id}`)).text();
  const code = page.match(/<span class="code">([A-Z]{6})<\/span>/)[1];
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
  assert.equal((await sam.post(`/crews/${id}`, { act: 'save', deck: deckId })).headers.get('location'), '/study?why=saved');
  const samHome = await (await sam.get('/study')).text();
  assert.match(samHome, new RegExp(`>Cells</a>[^]*exam ${futureLabel}`));

  // No weekly board (Ethan, 2026-11-24: "get rid of this"): nothing about it on the page, and its form does nothing.
  page = await (await rae.get(`/crews/${id}`)).text();
  assert.doesNotMatch(page, /this week|on the board/);
  assert.equal((await sam.post(`/crews/${id}`, { act: 'board', on: '1' })).status, 303);

  // The maker removes Lee (by the moment Lee joined); Lee's decks go with him.
  await lee.post('/study', { u: lee.u, act: 'cards_new', v: '', title: 'Lee notes', cards: JSON.stringify([{ front: 'a', back: 'b' }]) });
  const leeSet = (await (await lee.get(`/crews/${id}`)).text()).match(/<option value="([0-9a-f]{24})">Lee notes<\/option>/)[1];
  await lee.post(`/crews/${id}`, { act: 'add_deck', set: leeSet });
  assert.deepEqual(notes().slice(2).map((n) => [n.uid, n.who, n.title]).sort(), [[A, 'Lee', 'Lee notes'], [B, 'Lee', 'Lee notes']]);
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_decks').get().n, 2);
  const at = joinedAt(await (await rae.get(`/crews/${id}`)).text(), 'Lee');
  await sam.post(`/crews/${id}`, { act: 'remove', at }); // not the maker: nothing happens
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM crew_members').get().n, 3);
  assert.equal((await rae.post(`/crews/${id}`, { act: 'remove', at })).headers.get('location'), `/crews/${id}?tab=members`);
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
  const id = (await rae('/crews', { act: 'make', name: 'Bio 101' })).headers.get('location').split('?')[0].split('/').pop();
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
  const path = (await who.Rae.post('/crews', { act: 'make', name: 'Bio' })).headers.get('location').split('?')[0], id = path.split('/').pop();
  const code = db.db.prepare('SELECT code FROM crews').get().code;
  const deck = async (set, n, uid = A) => { await addDeck(db, id, uid, set, { title: set, cards: Array.from({ length: n }, (_, k) => ({ front: `t${k}`, back: `d${k}` })) }); return `${path}/study.${db.db.prepare('SELECT id FROM crew_decks WHERE set_id = ?').get(set).id}`; };
  const done = () => db.db.prepare('SELECT done FROM crew_goals WHERE crew = ?').get(id)?.done;
  const rows = () => db.db.prepare('SELECT count(*) AS n FROM crew_counts').get().n;
  return { w, db, who, path, id, code, deck, done, rows, join: (m) => m.post('/crews', { act: 'join', code }) };
}

test('removing someone from a page left open never removes someone else', async () => {
  const { path, join, w, who: { Rae, Sam, Lee, Kim } } = await goalCrew(['Rae', 'Sam', 'Lee', 'Kim']);
  await join(Sam); await join(Lee); await join(Kim);
  const text = async (m) => (await m.get(path)).text(), names = () => w.env.INDEX.db.prepare('SELECT name FROM crew_members ORDER BY at').all().map((m) => m.name), at = joinedAt(await text(Rae), 'Lee');
  await Sam.post(path, { act: 'leave' });
  await Rae.post(path, { act: 'remove', at }); assert.deepEqual(names(), ['Rae', 'Kim']);
  await Rae.post(path, { act: 'remove', at }); // pressed twice
  await Rae.post(path, { act: 'remove', at: '' }); assert.deepEqual(names(), ['Rae', 'Kim']);
});

test('the crew page: the invite script is allowed to run, the tab in the address opens, and a member with no sets can make one', async () => {
  const { path, join, who: { Rae, Sam } } = await goalCrew(['Rae', 'Sam']), text = async (m) => (await m.get(path)).text();
  await join(Sam);
  const r = await Rae.get(`${path}?tab=members`), h = await r.text(), n = h.match(/<script nonce="(\w+)">/)[1];
  assert.match(r.headers.get('content-security-policy'), new RegExp(`script-src 'nonce-${n}'`)); assert.doesNotThrow(() => new Function(h.match(/<script nonce="\w+">([^]*?)<\/script>/)[1]));
  assert.match(h, /id="ct-members" checked/); assert.match(await text(Rae), /id="ct-decks" checked/); assert.match(await (await Rae.get(`${path}?tab="><b>`)).text(), /id="ct-decks" checked/);
  assert.match(await text(Sam), /no decks yet\.<[^]*href="\/study\/new">make a set to add</);
});

test('a full crew says so on its invite, before anyone signs up for it', async () => {
  const { w, db, id, code, who: { Sam } } = await goalCrew();
  for (let k = 1; k < 50; k++) await db.prepare('INSERT INTO crew_members (crew, uid, name, at) VALUES (?, ?, ?, ?)').bind(id, `x${k}`, `X${k}`, k).run();
  for (const r of [await w.req(`/crews/join/${code}`), await Sam.get(`/crews/join/${code}`)]) { const h = await r.text(); assert.match(h, /that crew is full \(50 members\)/); assert.doesNotMatch(h, /class="btn dark"/); }
});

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
  const other = (await Kim.post('/crews', { act: 'make', name: 'Chem' })).headers.get('location').split('?')[0];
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
  await Rae.post(path, { act: 'remove', at: joinedAt(await (await Rae.get(path)).text(), 'Sam') });
  assert.deepEqual([done(), rows()], [7, 2]);
  await w.fromDimpy('wipe', { uid: C });
  assert.deepEqual([done(), rows()], [1, 1]);
  await join(Sam); await Sam.count(d, 10); await Rae.count(d, 9);
  assert.equal(done(), 20);
  await Sam.post(path, { act: 'leave' }); // a reached goal stays reached, at its target
  assert.deepEqual([done(), rows()], [18, 1]);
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
  const code = html.slice(html.indexOf('let ccN={}'), html.indexOf("if(D.count||D.crewAt||D.crewSrc)document.addEventListener('visibilitychange'"));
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

// A new invite link (Ethan, 2026-12-22, from the list in research/crews-2026-12-22): the maker's, and the old one stops at once.
const codeOf = (db) => db.db.prepare('SELECT code FROM crews').get().code;
test('new link: only the maker, the old link and code stop at once, and the page opens on the invite tab', async () => {
  const { w, db, path, code, who: { Rae, Sam, Lee }, join } = await goalCrew();
  await join(Sam);
  const text = async (m) => (await m.get(path)).text();
  assert.match(await text(Rae), new RegExp(`make a new link\\?</b><p>the old link and code stop working\\.</p>[^]*name="act" value="new_link"><input type="hidden" name="old" value="${code}">`));
  assert.match(await text(Rae), /remove Sam\?<\/b><p>the decks they added go too\. they can come back with the old link until you make a new one\.</);
  assert.doesNotMatch(await text(Sam), /new_link|new link/);
  await Sam.post(path, { act: 'new_link', old: code });
  assert.equal((await Lee.post(path, { act: 'new_link', old: code })).status, 404); // not in the crew
  const cookie = `__Host-o=${new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u')}`;
  assert.equal((await w.req(path, { method: 'POST', headers: { cookie, 'sec-fetch-site': 'cross-site', 'content-type': 'application/x-www-form-urlencoded' }, body: `act=new_link&old=${code}` })).status, 403);
  for (const old of ['', 'nope', 'ZZZZZZ', code.toLowerCase()]) await Rae.post(path, { act: 'new_link', old });
  assert.equal(codeOf(db), code);
  assert.equal((await Rae.post(path, { act: 'new_link', old: code })).headers.get('location'), `${path}?tab=invite`);
  const next = codeOf(db);
  assert.match(next, /^[A-HJ-NP-Z]{6}$/); assert.notEqual(next, code);
  assert.match(await text(Sam), new RegExp(`crews/join/${next}"[^]*<span class="code">${next}<`));
  for (const r of [await w.req(`/crews/join/${code}`), await Lee.get(`/crews/join/${code}`)]) assert.match(await r.text(), /This invite link has ended/);
  assert.match((await join(Lee)).headers.get('location'), /why=code/);
  // Removed, they are out until they get the new one.
  await Rae.post(path, { act: 'remove', at: joinedAt(await text(Rae), 'Sam') });
  assert.match((await join(Sam)).headers.get('location'), /why=code/);
  assert.equal((await Lee.post('/crews', { act: 'join', code: next })).headers.get('location'), path);
});

test('new link: a double press or an old page changes it once, and a join on its way with the old code is refused', async () => {
  const { db, path, code, who: { Rae } } = await goalCrew();
  await Promise.all([1, 2, 3].map(() => Rae.post(path, { act: 'new_link', old: code })));
  const next = codeOf(db);
  await Rae.post(path, { act: 'new_link', old: code });
  assert.equal(codeOf(db), next);
  // The code changes after the join looked it up and before it goes in.
  const slow = { ...db, prepare: (q) => { if (q.startsWith('INSERT OR IGNORE INTO crew_members')) db.db.exec("UPDATE crews SET code = 'QQQQQQ'"); return db.prepare(q); } };
  assert.deepEqual(await joinCrew(slow, { uid: B, name: 'Sam', pic: null }, next), { why: 'code' });
  assert.equal(db.db.prepare('SELECT count(*) AS n FROM crew_members').get().n, 1);
});

test('new link: presses are limited by account', async () => {
  let ok = true; const keys = [];
  const { db, path, code, who: { Rae } } = await goalCrew(['Rae'], { SIGNIN_LIMIT: { limit: async ({ key }) => { keys.push(key); return { success: ok }; } } });
  ok = false; keys.length = 0;
  const to = (await Rae.post(path, { act: 'new_link', old: code })).headers.get('location');
  assert.deepEqual([to, keys, codeOf(db)], [`${path}?why=slow&tab=invite`, [`crew:${A}`], code]);
  assert.match(await (await Rae.get(to)).text(), /too many tries\. wait a minute/);
});

// The weekly goal (Ethan, 2026-12-22, same list). at() sets the clock to a UTC moment.
const clock = (t, now) => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) }); return (iso) => t.mock.timers.setTime(Date.parse(iso)); };
const goalRow = (db) => { const g = db.db.prepare('SELECT target, done, weekly, week, weeks FROM crew_goals').get(); return g && [g.target, g.done, g.weekly, g.week, g.weeks]; };
const last = (d) => d.split('.').pop();

test('the Monday of a week, across months, years and a leap day', () => {
  for (const [day, mon] of [['2026-12-21', '2026-12-21'], ['2026-12-27', '2026-12-21'], ['2026-12-28', '2026-12-28'], ['2027-01-01', '2026-12-28'], ['2027-01-03', '2026-12-28'], ['2027-01-04', '2027-01-04'],
    ['2028-02-29', '2028-02-28'], ['2028-03-05', '2028-02-28'], ['2028-01-01', '2027-12-27']]) assert.equal(monday(day), mon, day);
});

test('weekly goal: the form, the words, and a new week over a year end', async (t) => {
  const at = clock(t, '2026-12-28T09:00:00Z');
  const { db, path, deck, id, join, who: { Rae, Sam } } = await goalCrew(['Rae', 'Sam']);
  await join(Sam);
  const d = await deck('cells', 40), text = async (m, p = path) => (await m.get(p)).text();
  assert.match(await text(Rae), /<input type="checkbox" name="weekly" value="1">start again every monday</);
  await Rae.post(path, { act: 'exam', exam: '2027-05-01' });
  await Rae.post(path, { act: 'goal', goal: '10', weekly: '1' });
  assert.deepEqual(goalRow(db), [10, 0, 1, '2026-12-28', 0]);
  assert.match(await text(Rae), /name="weekly" value="1" checked>/);
  await Sam.count(d, 4);
  let h = await text(Sam);
  assert.match(h, /<b>crew goal<\/b><p>this week: 4 of 10 right answers<\/p>/); // no exam date on a weekly goal
  assert.doesNotMatch(h, /reached|name="weekly"/);
  at('2027-01-03T23:59:59Z'); // Sunday, still the same week
  await Sam.count(d, 7);
  h = await text(Sam);
  assert.match(h, /<b>goal reached<\/b><p>this week: 10 of 10 right answers<\/p><span class="gbar won"/);
  assert.match(await text(Sam, d), /"count":1/); // reached, and the page goes on counting
  assert.deepEqual(goalRow(db), [10, 11, 1, '2026-12-28', 0]);
  at('2027-01-04T00:00:00Z');
  h = await text(Sam);
  assert.match(h, /<b>crew goal<\/b><p>this week: 0 of 10 right answers<\/p>[^]*<p class="wks">1 week reached<\/p>/);
  assert.match(await text(Rae), /the crew's total and weeks reached go with it\. this can't be undone/);
  // A missed week changes nothing, however many go by.
  await Sam.count(d, 3);
  at('2027-01-20T12:00:00Z');
  h = await text(Sam);
  assert.match(h, /this week: 0 of 10 right answers<\/p>[^]*1 week reached/);
  assert.doesNotMatch(h, /miss/);
  assert.deepEqual(goalRow(db), [10, 0, 1, '2027-01-18', 1]);
  // Reached, then nobody opens it for weeks: one more, not one for each.
  await Sam.count(d, 10);
  at('2027-03-31T12:00:00Z');
  assert.deepEqual({ ...(await getGoal(db, id)) }, { target: 10, done: 0, weekly: 1, weeks: 2 });
  assert.deepEqual(goalRow(db), [10, 0, 1, '2027-03-29', 2]);
  at('2027-01-25T12:00:00Z'); // back inside Sam's 30 day sign-in, for the words
  assert.match(await text(Sam), /2 weeks reached/);
});

test('weekly goal: the bars on /crews and the first count of a week start it again too', async (t) => {
  const at = clock(t, '2026-12-23T09:00:00Z');
  const { db, path, deck, id, join, who: { Rae, Sam } } = await goalCrew(['Rae', 'Sam']);
  await join(Sam);
  const d = last(await deck('cells', 20));
  await setGoal(db, id, A, '5', true);
  await countCards(db, id, A, d, 5);
  assert.match(await (await Sam.get('/crews')).text(), /goal reached · this week: 5 of 5 right answers/);
  at('2026-12-28T00:00:01Z');
  assert.match(await (await Sam.get('/crews')).text(), /this week: 0 of 5 right answers/);
  assert.deepEqual(goalRow(db), [5, 0, 1, '2026-12-28', 1]);
  await countCards(db, id, A, d, 6);
  at('2027-01-04T00:00:01Z');
  await countCards(db, id, B, d, 2); // nobody looked first
  assert.deepEqual(goalRow(db), [5, 2, 1, '2027-01-04', 2]);
  // Someone in no crew with a goal rolls nobody else's.
  at('2027-01-11T00:00:01Z');
  await myCrews(db, C);
  assert.deepEqual(goalRow(db), [5, 2, 1, '2027-01-04', 2]);
});

test('weekly goal: many reads and counts at once on Monday count the week once and lose nothing', async (t) => {
  const at = clock(t, '2026-12-27T23:00:00Z');
  const { db, path, deck, id, join, who: { Rae, Sam } } = await goalCrew(['Rae', 'Sam']);
  await join(Sam);
  const d = last(await deck('cells', 50));
  await setGoal(db, id, A, '5', true); await countCards(db, id, A, d, 30);
  at('2026-12-28T00:00:00Z');
  await Promise.all([getGoal(db, id), countCards(db, id, A, d, 3), myCrews(db, B), countCards(db, id, B, d, 4), getGoal(db, id), Sam.get(path), countCards(db, id, A, d, 2)]);
  assert.deepEqual(goalRow(db), [5, 9, 1, '2026-12-28', 1]);
  // A request that read the clock before midnight and arrives after it moves nothing back.
  at('2026-12-27T23:59:59Z');
  await getGoal(db, id); await setGoal(db, id, A, '5', true);
  assert.deepEqual(goalRow(db), [5, 9, 1, '2026-12-28', 1]);
});

test('weekly goal: leaving on Monday takes off Monday only, and a week that was reached stays reached', async (t) => {
  const at = clock(t, '2026-12-27T20:00:00Z');
  const { db, path, deck, id, join, rows, w, who: { Rae, Sam, Lee } } = await goalCrew();
  await join(Sam); await join(Lee);
  const d = last(await deck('cells', 50));
  await setGoal(db, id, A, '20', true);
  await countCards(db, id, B, d, 8); await countCards(db, id, C, d, 12);
  // Monday, and leaving is the first thing that happens: last week's total is not touched.
  at('2026-12-28T00:00:05Z');
  await Sam.post(path, { act: 'leave' });
  assert.equal((await getGoal(db, id)).weeks, 1);
  await countCards(db, id, A, d, 6); await countCards(db, id, C, d, 5);
  assert.deepEqual([goalRow(db)[1], rows()], [11, 2]);
  // A leave that read the clock on Sunday finds no Sunday rows left to take off.
  at('2026-12-27T23:59:59Z');
  await leave(db, id, C);
  assert.deepEqual([goalRow(db)[1], rows()], [11, 1]);
  at('2026-12-28T10:00:00Z');
  await join(Sam); await countCards(db, id, B, d, 5);
  await w.fromDimpy('wipe', { uid: B });
  assert.deepEqual([goalRow(db)[1], rows()], [11, 1]);
});

test('weekly goal: on and off keep the total, a week that is over is closed first, and only the maker decides', async (t) => {
  const at = clock(t, '2026-12-22T09:00:00Z');
  const { db, path, deck, id, join, who: { Rae, Sam } } = await goalCrew(['Rae', 'Sam']);
  await join(Sam);
  const d = last(await deck('cells', 50)), text = async (m) => (await m.get(path)).text();
  await Rae.post(path, { act: 'goal', goal: '20' });
  await countCards(db, id, A, d, 12);
  at('2026-12-29T09:00:00Z');
  assert.match(await text(Sam), /<p>12 of 20 right answers</); // one-off: no Monday
  await Sam.post(path, { act: 'goal', goal: '20', weekly: '1' });
  assert.equal(goalRow(db)[2], 0);
  await Rae.post(path, { act: 'goal', goal: '20', weekly: '1' });
  assert.match(await text(Sam), /this week: 12 of 20 right answers/);
  await Rae.post(path, { act: 'goal', goal: '20' });
  assert.match(await text(Sam), /<p>12 of 20 right answers</);
  await Rae.post(path, { act: 'goal', goal: '10', weekly: '1' });
  // The maker saves from a page left open since last week: that week was reached at 10, not judged by the new 500.
  at('2027-01-05T09:00:00Z');
  await Rae.post(path, { act: 'goal', goal: '500', weekly: '1' });
  assert.deepEqual(goalRow(db), [500, 0, 1, '2027-01-04', 1]);
  // Turned off, weeks go by, turned on again: the total stays and nothing is counted as a week.
  await countCards(db, id, A, d, 9);
  await Rae.post(path, { act: 'goal', goal: '9' });
  assert.doesNotMatch(await text(Sam), /week/);
  assert.deepEqual(goalRow(db), [9, 9, 0, null, 1]);
  at('2027-03-01T09:00:00Z');
  await setGoal(db, id, A, '9', true);
  assert.deepEqual(goalRow(db), [9, 9, 1, '2027-03-01', 1]);
  at('2027-01-12T09:00:00Z');
  await Rae.post(path, { act: 'goal_end', sure: 'yes' }); await Rae.post(path, { act: 'goal', goal: '9', weekly: 'x' });
  assert.deepEqual(goalRow(db), [9, 0, 0, null, 0]);
});

test('goals made before weekly goals stay one-off once the lines in index.sql have run', async (t) => {
  const at = clock(t, '2026-12-22T09:00:00Z');
  const { db, id, deck } = await goalCrew(['Rae']), d = last(await deck('cells', 50));
  db.db.exec('DROP TABLE crew_goals; CREATE TABLE crew_goals (crew TEXT PRIMARY KEY, target INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);');
  db.db.prepare('INSERT INTO crew_goals VALUES (?, 20, 7)').run(id);
  const lines = [...readFileSync(new URL('../index.sql', import.meta.url), 'utf8').matchAll(/^-- +(ALTER TABLE crew_goals .*;)$/gm)].map((m) => m[1]);
  assert.equal(lines.length, 3);
  for (const sql of lines) db.db.exec(sql);
  at('2027-01-20T09:00:00Z');
  await countCards(db, id, A, d, 2);
  assert.deepEqual({ ...(await getGoal(db, id)) }, { target: 20, done: 9, weekly: 0, weeks: 0 });
  await setGoal(db, id, A, '20', true);
  assert.deepEqual(goalRow(db), [20, 9, 1, '2027-01-18', 0]);
});

test('crew goal: leaving and joining again does not run up a goal that is already reached', async () => {
  const { who: { Rae, Sam }, path, deck, done, join } = await goalCrew(['Rae', 'Sam']);
  await join(Sam);
  const d = await deck('cells', 10);
  await Rae.post(path, { act: 'goal', goal: '10' });
  for (let k = 0; k < 5; k++) { await Sam.count(d, 10); await Sam.post(path, { act: 'leave' }); await join(Sam); }
  assert.equal(done(), 10);
});
