// The Cramdeck community (Ethan, 2026-11-19: "publish your cards to the public database", "search for decks that you
// need", "adjust your name, and pfp"), through the real Worker, accounts' own objects and the shared index on SQLite:
// profile, publish, search, open and study a deck, save a copy, report until hidden, unpublish, and a deleted set leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B } from './fakes.mjs';

const PIC = `data:image/jpeg;base64,${'A'.repeat(400)}`;
const C = 'c'.repeat(32), D = 'd'.repeat(32);

test('community and crew copies do not delete a full account\'s oldest set', async () => {
  const w = await world();
  const clerk = await (await w.env.ACCOUNT.get(A).fetch(new Request('https://account/', { method: 'POST', headers: { 'x-uid': A }, body: JSON.stringify({ op: 'clerk', name: 'Rae' }) }))).json();
  const u = clerk.u, cookie = `__Host-o=${u}`, post = (path, fields) => w.post(path, fields, cookie);
  for (let n = 0; n < 40; n++) await post('/study', { u, act: 'cards_new', title: `Set ${n}`, cards: JSON.stringify([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }]) });
  const sets = JSON.parse(await w.state(A, 'cardss'));
  await post('/study', { u, act: 'publish', v: sets[0].id, subject: 'Bio' });
  const deck = w.env.INDEX.db.prepare('SELECT id FROM library').get().id;
  const crew = (await post('/crews', { act: 'make', name: 'Bio' })).headers.get('location');
  await post(crew, { act: 'add_deck', set: sets[0].id });
  const crewDeck = w.env.INDEX.db.prepare('SELECT id FROM crew_decks').get().id;
  for (const [path, fields] of [[`/community/${deck}/save`, {}], [crew, { act: 'save', deck: crewDeck }]]) {
    const r = await post(path, fields);
    assert.equal(r.status, 409);
    assert.match(await r.text(), /40 sets/);
    assert.deepEqual(JSON.parse(await w.state(A, 'cardss')), sets);
    assert.ok(await w.state(A, `cards:${sets[39].id}`));
  }
});

test('community: profile, publish, search, open, study, save, report, unpublish', async () => {
  const mail = [];
  const { req, post: form, fromDimpy, env } = await world({ MAIL: { send: async (m) => { mail.push(m); } }, REPORT_TO: 'us@cramdeck.example', REPORT_FROM: 'reports@cramdeck.example' });
  const INDEX = env.INDEX;
  // A Dimpy member signed in on this browser.
  const account = async (uid, name) => {
    const u = new URL((await fromDimpy('link', { uid, name })).url).searchParams.get('u');
    return { u, cookie: `__Host-o=${u}`, post: (fields) => form('/study', { u, ...fields }) };
  };
  const rae = await account(A, 'Rae');
  const sam = await account(B, 'Sam');
  await rae.post({ act: 'cards_new', v: '', title: 'Bio 101 cells', cards: JSON.stringify([{ front: 'mitochondria', back: 'the powerhouse of the cell' }, { front: 'ribosome', back: 'builds proteins' }, { front: 'nucleus', back: 'holds DNA' }]) });
  await rae.post({ act: 'cards_new', v: '', title: 'Tiny', cards: JSON.stringify([{ front: 'a', back: 'b' }]) });
  let home = await (await req('/study', { headers: { cookie: rae.cookie } })).text();
  const setId = home.match(/>Bio 101 cells<\/a>[^]*?data-more="([0-9a-f]{24})"/)[1];
  assert.match(home, /<a href="\/community">community<\/a>/);
  assert.match(home, /class="pfp none" aria-hidden="true">R<\/span><span>rae<\/span><\/a>/);

  // Profile: a new name and picture; a rude name or a picture that isn't a small image is refused.
  await rae.post({ act: 'profile', name: 'Rae S', pic: PIC });
  await rae.post({ act: 'profile', name: 'shit', pic: '' });
  await rae.post({ act: 'profile', name: 'Rae', pic: 'data:text/html;base64,PHNjcmlwdD4=' });
  home = await (await req('/study', { headers: { cookie: rae.cookie } })).text();
  assert.match(home, new RegExp(`<img class="pfp" src="${PIC}" alt=""><span>rae s</span>`));

  // Publish needs 3 cards; the real one goes up with a subject, and search finds it by title or subject.
  const tiny = home.match(/>Tiny<\/a>[^]*?data-more="([0-9a-f]{24})"/)[1];
  await rae.post({ act: 'publish', v: tiny, subject: 'misc' });
  await rae.post({ act: 'publish', v: setId, subject: 'Biology' });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 1);
  const list = await (await req('/community?q=biology')).text();
  assert.match(list, /<b>Bio 101 cells<\/b><span class="subj">Biology<\/span>/);
  assert.match(list, /<span>Rae S<\/span><span class="n">3 cards<\/span>/);
  assert.doesNotMatch(list, new RegExp(A)); // the owner's account id never shows
  assert.match(await (await req('/community?q=chemistry')).text(), /nothing matches "chemistry" yet/);
  let deckId = list.match(/href="\/community\/([0-9a-f]{12})"/)[1];
  home = await (await req('/study', { headers: { cookie: rae.cookie } })).text();
  assert.doesNotMatch(home, /data-pub=|id="publisher"|unpublish/); // publishing lives on the set page now
  const setPath = home.match(/<a class="tt" href="([^"?]+)">Bio 101 cells<\/a>/)[1].replace('https://cramdeck.example', '');
  const setPage = await (await req(setPath, { headers: { cookie: rae.cookie } })).text();
  assert.match(setPage, new RegExp(`id="visChip"[^>]*>public in cramdeck community</button>[^]*listed under biology[^]*href="/community/${deckId}">view in community</a>[^]*name="act" value="unpublish"[^]*name="back" value="${setPath}"`));
  assert.equal((await rae.post({ act: 'unpublish', v: setId, back: setPath })).headers.get('location'), setPath);
  assert.match(await (await req(setPath, { headers: { cookie: rae.cookie } })).text(), /id="visChip"[^>]*>private<\/button>[^]*only you can see this set/);
  await rae.post({ act: 'publish', v: setId, subject: 'Biology', back: setPath });
  deckId = INDEX.db.prepare('SELECT id FROM library').get().id; // published again: a new address
  assert.doesNotMatch(await (await req(`/community/study.${deckId}`)).text(), /id="visChip"/); // nobody else sees it

  // The deck page, and studying it with no account.
  const deck = await (await req(`/community/${deckId}`)).text();
  assert.match(deck, /published by Rae S/);
  assert.match(deck, /<li><b>mitochondria<\/b><span>the powerhouse of the cell<\/span><\/li>/);
  assert.match(deck, new RegExp(`action="/community/${deckId}/save"><button class="btn light">sign up free to save it`));
  const studyPage = await req(`/community/study.${deckId}`);
  assert.equal(studyPage.status, 200);
  assert.match(await studyPage.text(), /"front":"ribosome"/);

  // Saving: only signed in; Sam gets his own copy and the count goes up once.
  assert.equal((await form(`/community/${deckId}/save`, {})).headers.get('location'), '/dimpyonboarding');
  assert.equal((await form(`/community/${deckId}/save`, {}, sam.cookie)).headers.get('location'), '/study');
  await form(`/community/${deckId}/save`, {}, sam.cookie);
  assert.equal(INDEX.db.prepare('SELECT saves FROM library').get().saves, 1);
  assert.match(await (await req('/study', { headers: { cookie: sam.cookie } })).text(), />Bio 101 cells<\/a>/);
  assert.equal((await req(`/community/${deckId}/save`, { method: 'POST', headers: { origin: 'https://evil.example', cookie: sam.cookie } })).status, 403);

  // Pressed before signing in: the deck waits in a cookie for an hour, then the first sets page adds it once.
  const press = await form(`/community/${deckId}/save`, {});
  assert.match(press.headers.get('set-cookie'), new RegExp(`^__Host-keep=${deckId}; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax$`));
  const pat = await account('e'.repeat(32), 'Pat'), sets = async () => (await (await req('/study', { headers: { cookie: pat.cookie } })).text()).match(/>Bio 101 cells<\/a>/g)?.length || 0;
  assert.equal(await sets(), 0);
  for (let i = 0; i < 2; i++) {
    const r = await req('/study', { headers: { cookie: `${pat.cookie}; __Host-keep=${deckId}` } });
    assert.equal(r.headers.get('location'), '/study?why=saved');
    assert.match(r.headers.get('set-cookie'), /^__Host-keep=; Path=\/; Max-Age=0/);
    assert.equal(await sets(), 1);
  }
  assert.equal(INDEX.db.prepare('SELECT saves FROM library').get().saves, 2);
  assert.equal((await req('/study', { headers: { cookie: `${pat.cookie}; __Host-keep=000000000000` } })).headers.get('location'), '/study'); // taken down meanwhile
  assert.equal((await req(`/community/${deckId}/save`, { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403);

  // A new name or picture shows on the published deck at once.
  await rae.post({ act: 'profile', name: 'Rae Smith', pic: 'none' });
  assert.match(await (await req(`/community/${deckId}`)).text(), /class="pfp none" aria-hidden="true">R<\/span><span>published by Rae Smith/);

  // Reports: one per account; the third account's report hides it.
  const lee = await account(C, 'Lee');
  const kim = await account(D, 'Kim');
  for (const who of [sam, sam, lee]) await form(`/community/${deckId}/report`, {}, who.cookie);
  assert.equal(INDEX.db.prepare('SELECT reports, hidden FROM library').get().hidden, 0);
  assert.equal((await form(`/community/${deckId}/report`, {}, kim.cookie)).headers.get('location'), '/community?reported=1');
  assert.equal(INDEX.db.prepare('SELECT hidden FROM library').get().hidden, 1);
  // Two emails: the first report and the hiding one, with the deck's link and no title or reporter.
  const url = `https://cramdeck.example/community/${deckId}`;
  assert.deepEqual(mail, [
    { from: 'reports@cramdeck.example', to: 'us@cramdeck.example', subject: 'Cramdeck: a community deck was reported', text: `${url}\n\nReports: 1.` },
    { from: 'reports@cramdeck.example', to: 'us@cramdeck.example', subject: 'Cramdeck: a community deck is now hidden', text: `${url}\n\nReports: 3. It is hidden until it is restored or removed.` },
  ]);
  assert.equal((await req(`/community/${deckId}`)).status, 404);
  assert.doesNotMatch(await (await req('/community')).text(), /Bio 101 cells/);

  // While it is hidden, the owner can't make it private and publish it again with its reports cleared.
  await rae.post({ act: 'unpublish', v: setId });
  assert.equal((await rae.post({ act: 'publish', v: setId, subject: 'Biology', back: `/cards/x.${setId}` })).headers.get('location'), `/cards/x.${setId}?why=hidden`);
  assert.deepEqual({ ...INDEX.db.prepare('SELECT reports, hidden FROM library').get() }, { reports: 3, hidden: 1 });
  // Once we look and unhide it, unpublish takes it down; publishing again then deleting the set takes it down too.
  INDEX.db.prepare('UPDATE library SET hidden = 0').run();
  await rae.post({ act: 'unpublish', v: setId });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 0);
  assert.equal(INDEX.db.prepare('SELECT (SELECT count(*) FROM library_saves) + (SELECT count(*) FROM library_reports) AS n').get().n, 0); // who saved or reported goes with it
  await rae.post({ act: 'publish', v: setId, subject: 'Biology' });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 1);
  await rae.post({ act: 'delete', v: `cards:${setId}` });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 0);
  // Deleting a member from Dimpy (wipe) takes their published decks down too.
  await sam.post({ act: 'publish', v: (await (await req('/study', { headers: { cookie: sam.cookie } })).text()).match(/>Bio 101 cells<\/a>[^]*?data-more="([0-9a-f]{24})"/)[1], subject: 'Biology' });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 1);
  assert.deepEqual(await fromDimpy('wipe', { uid: B }), { deleted: true });
  assert.equal(INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 0);
});
