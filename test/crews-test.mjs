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
