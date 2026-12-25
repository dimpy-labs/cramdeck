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
  // A 41st set typed by hand is refused too, and the editor says so before they type one.
  assert.match((await post('/study', { u, act: 'cards_new', title: 'One more', text: 'a - b' })).headers.get('location'), /why=full/);
  assert.deepEqual(JSON.parse(await w.state(A, 'cardss')), sets);
  assert.equal((await w.req('/study/new', { headers: { cookie } })).headers.get('location'), '/study?why=full');
  await post('/study', { u, act: 'publish', v: sets[0].id, subject: 'Bio' });
  const deck = w.env.INDEX.db.prepare('SELECT id FROM library').get().id;
  const crew =(await post('/crews', { act: 'make', name: 'Bio' })).headers.get('location').split('?')[0];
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
  assert.match(list, />Bio 101 cells<\/a><\/b><span class="tags"><span class="subj">Biology<\/span>/);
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
  // Its first card is on top and flips with no script; "study it" opens the flashcards, not the set's menu.
  assert.match(deck, /<label class="fcard"><input type="checkbox"[^]*card 1 of 3<\/small><div class="ft">mitochondria<[^]*<div class="ft">the powerhouse of the cell<[^]*class="btns"/);
  assert.match(deck, new RegExp(`<a class="btn dark" href="/community/study.${deckId}\\?m=flashcards">study it</a>`));
  assert.doesNotMatch(deck, /<script/);
  const studyPage = await req(`/community/study.${deckId}`);
  assert.ok((await studyPage.clone().text()).includes(`"exit":"/community/${deckId}"`)); // closing leads back to the deck
  assert.equal(studyPage.status, 200);
  const studyText = await studyPage.text();
  assert.match(studyText, /"front":"ribosome"/);
  // Signed out, both pages say it is free and needs no account; signed in, neither does.
  assert.match(deck, />free, no account needed\.<\/p>/);
  assert.match(studyText, />free, no account needed<\/p>/);
  for (const p of [`/community/${deckId}`, `/community/study.${deckId}`]) assert.doesNotMatch(await (await req(p, { headers: { cookie: sam.cookie } })).text(), /free, no account needed/);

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

test('front page: try a deck first opens a card of TRY_DECK or the top deck, else the community', async () => {
  const w = await world();
  const tryHref = async () => (await (await w.req('/')).text()).match(/<a class="try" href="([^"]+)">try a deck first<\/a>/)[1];
  const put = (id, saves) => w.env.INDEX.db.prepare("INSERT INTO library (id, owner, set_id, title, subject, cards, n, author, pic, at, saves) VALUES (?, ?, ?, 'Deck', '', '[]', 3, 'Rae', '', 1, ?)").run(id, A, id, saves);
  const study = (id) => `/community/study.${id}?m=flashcards`;
  assert.equal(await tryHref(), '/community');
  w.env.TRY_DECK = '222222222222';
  assert.equal(await tryHref(), '/community'); // set, but no decks at all
  delete w.env.TRY_DECK;
  put('111111111111', 5);
  put('222222222222', 0);
  assert.equal(await tryHref(), study('111111111111'));
  w.env.TRY_DECK = '222222222222';
  assert.equal(await tryHref(), study('222222222222'));
  w.env.INDEX.db.prepare("UPDATE library SET hidden = 1 WHERE id = '222222222222'").run(); // reported until hidden
  assert.equal(await tryHref(), study('111111111111'));
  w.env.TRY_DECK = '333333333333'; // never there
  assert.equal(await tryHref(), study('111111111111'));
});

test('our own decks say published by Cramdeck, and nobody else can take the name', async () => {
  const w = await world(), db = w.env.INDEX.db;
  const account = async (uid, name) => {
    const u = new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u'), cookie = `__Host-o=${u}`;
    return { cookie, post: (f) => w.post('/study', { u, ...f }), get: async (p) => (await w.req(p, { headers: { cookie } })).text() };
  };
  const rae = await account(A, 'Rae'), sam = await account(B, 'Sam');
  const cards = JSON.stringify([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }]);
  const put = async (who, uid, title) => {
    await who.post({ act: 'cards_new', v: '', title, cards });
    const v = JSON.parse(await w.state(uid, 'cardss')).find((s) => s.title === title).id;
    await who.post({ act: 'publish', v, subject: 'Bio' });
    return { v, id: db.prepare('SELECT id FROM library WHERE set_id = ?').get(v).id };
  };
  const ours = await put(rae, A, 'Our cells'), theirs = await put(sam, B, 'Sam cells');
  const page = async (id) => (await w.req(`/community/${id}`)).text();
  assert.match(await page(ours.id), /published by Rae</); // unset: nothing changes

  // Set: decks already up change at once, on the deck page, in search and on the front page (the AI tools: test/mcp-test.mjs). Sam's stay Sam's.
  w.env.OFFICIAL_UIDS = ` ${C}, ${A} `;
  const check = async () => {
    const deck = await page(ours.id), list = await (await w.req('/community?q=cells')).text();
    assert.match(deck, /<img class="pfp" src="\/img\/study-icon\.png" alt=""><span>published by Cramdeck<\/span>/);
    assert.match(list, /<img class="pfp" src="\/img\/study-icon\.png" alt=""><span>Cramdeck<\/span>/);
    assert.match(list, /<span>Sam<\/span>/);
    for (const html of [deck, list, await (await w.req('/')).text(), await (await w.req(`/community/study.${ours.id}`)).text()]) {
      assert.doesNotMatch(html, new RegExp(A));
      assert.doesNotMatch(html, /\bRae\b/);
    }
  };
  await check();
  assert.match(await page(theirs.id), /published by Sam</);

  // Kept through a profile change and publishing again; their own profile and crews keep their own name.
  await rae.post({ act: 'profile', name: 'Rae S', pic: PIC });
  await rae.post({ act: 'publish', v: ours.v, subject: 'Bio' });
  await check();
  assert.match(await rae.get('/me'), /<b>Rae S<\/b>/);
  await w.post('/crews', { act: 'make', name: 'Bio' }, rae.cookie);
  assert.equal(db.prepare('SELECT name FROM crew_members').get().name, 'Rae S');

  // Look-alikes are refused with the page's own message; the stand-in name every nameless account has still saves.
  for (const name of ['Cramdeck', 'cramdeck team', 'The Cram Deck', 'Cr4md3ck', 'Crámdeck', '\u0421r\u0430\u043Cd\u0435\u0441\u043A']) {
    assert.equal((await sam.post({ act: 'profile', name, back: '/me' })).headers.get('location'), '/me?why=name', name);
  }
  assert.match(await sam.get('/me?why=name'), /that name is not allowed\. try another\./);
  assert.match(await page(theirs.id), /published by Sam</);
  for (const name of ['a cramdeck student', 'Marc Decker']) assert.equal((await sam.post({ act: 'profile', name, back: '/me' })).headers.get('location'), '/me', name);
  // A sign-in name cannot bring it in either.
  const kim = await account(D, 'Cramdeck Official');
  assert.match(await kim.get('/me'), /<b>a cramdeck student<\/b>/);
});
