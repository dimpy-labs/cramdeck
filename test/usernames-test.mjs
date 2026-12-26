// Usernames (src/usernames.js) through the real Worker: claiming, who can't have which name, the 30 day wait, the 90 day
// lock, where the username shows, the public page, and what is left after an account is deleted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, CLERK_KEYS, mockClerkSignIn } from './fakes.mjs';
import { asUsername, checkUsername, claimUsername, usernameOf, giveUsername, madeUp, ideasFor, dropUsernames, BARRED } from '../src/usernames.js';
import { fakeIndex } from './fakes.mjs';

const nothing = { prepare: () => ({ bind: () => ({ first: async () => null }) }) }; // no name taken
const DAY = 86400000, NOW = Date.UTC(2027, 0, 5);
const CARDS = JSON.stringify([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }]);

test('which usernames can be claimed', async () => {
  const db = fakeIndex(), why = async (n) => (await checkUsername(db, 'u1', n, NOW)).why;
  assert.deepEqual(['@Chris ', 'chris_99', 'a'.repeat(20)].map(asUsername), ['chris', 'chris_99', 'a'.repeat(20)]);
  for (const n of ['', 'ab', 'a'.repeat(21), '123', '___', 'a b c', 'chr\u0456s', 'a-b-c', 'chris/..', '@@chris']) assert.equal(await why(n), 'shape', n);
  for (const n of ['cramdeck', 'the_cr4mdeck', 'cram_deck1', 'crarndeck', 'cramdek', 'dimpylabs', 'admin', 'adm1n', 'admin_', 'admin_team', 'the_admin', 'official_mod', 'supp0rt', 'he1p', 'mod7', 'support',
    'xxfuckxx', 'f_u_c_k', 'fuuuck', 'fuuck', 'fvck_fuk', 'sh1thead', 'bullsh1t', 'shit', 'eatshit', 'n1gger', 'n166er', 'niggggga', 'faggot', 'ihate_fags', 'kikes', 'retardjoe', 'b1tch', 'c_u_n_t', 'assh0le', 'assh01e', 's1ut', 'wh0re99', 'dumbass',
    'ben_dover', 'ass', 'a55', 'sex', 'sex_god', 'sexyrae', 'big_dick', 'dick', 'penis_69', 'rae69', 'pornhub', 'p0rn', 'boobs', 'nudes', 'cum', 'rapist', 'rape_u', 'nazi', 'n4zi88', 'hitler', 'kkkfan', 'pedo', 'kys', 'killyourself',
    'n1ga', 'nlgger', 'sandnigger', 'coons', 'gaykike', 'iamafag', 'shitass', 'nazirules', 'naziarmy', 'neonazi', 'pedobear', 'freeporn', 'cuntface', 'sexgod', 'ilovesex', 'hugedick', 'bigtits', 'sendnudes', 'fvck', 'cvnt', 'fcuk', 'btch', 'arsehole', 'mikehunt', 'bendover',
    'gasthejews', 'hh88', 'go_die', 'pendejo', 'madarchod', 'team', 'the_team', 'webmaster', 'customer_service', 'help', 'mod', 'cramdecc', 'kramdeck', 'cranndeck', 'cramclerk']) assert.equal(await why(n), 'name', n);
  // Real names and plain words that only look close.
  for (const n of ['chris', 'shital', 'ishita', 'harshit', 'harshita', 'akshita', 'rakshit', 'matsushita', 'yamashita', 'shitanshu', 'slutsky', 'hancock', 'peacock', 'modesto', 'therapist', 'grape', 'nazir', 'naziha', 'nazma', 'pornchai', 'kikelomo', 'spice', 'analise',
    'classof2027', 'born1969', 'grass_', 'helpful', 'essex', 'cassidy', 'bass_player', 'cumberland', 'titus', 'dickson', 'nigel', 'nigeria', 'fukuda', 'pedro', 'maddie', 'bio_101', 'moderna', 'study_owl', 'aaliyah', 'hannah', 'isis_m', 'raccoon', 'badminton', 'badminton_fan', 'pornima', 'poornima', 'siriporn', 'somporn', 'nazif', 'nazifa', 'shahnazi', 'ignazio', 'eskenazi', 'milford', 'thorny', 'hornyak', 'bitchener', 'cuntrera', 'pedone', 'pedowitz', 'pedometer',
    'slutskaya', 'slutzky', 'shitrit', 'shitij', 'shittu', 'ishit', 'phuckhang', 'kunti', 'supporter', 'help_me', 'nervous_system', 'legal_eagle', 'mod_podge', 'bio_455', 'cumin', 'assassin', 'pronto', 'entities', 'scunthorpe', 'killian', 'killmyexam', 'teamwork']) assert.equal(await why(n), undefined, n);
});

test('one owner for each name, a 30 day wait to change, and a 90 day lock', async () => {
  const db = fakeIndex(), rows = () => db.db.prepare('SELECT name, uid, until FROM usernames ORDER BY name').all().map((r) => ({ ...r }));
  assert.deepEqual(await claimUsername(db, 'u1', 'Chris', NOW), { name: 'chris' });
  assert.equal((await claimUsername(db, 'u2', 'CHRIS', NOW)).why, 'taken');
  assert.equal((await claimUsername(db, 'u1', 'chris', NOW)).has, true);
  assert.deepEqual(await claimUsername(db, 'u1', 'chris2', NOW + 29 * DAY), { why: 'soon', next: NOW + 30 * DAY });
  assert.deepEqual(await usernameOf(db, 'u1', NOW + 2 * DAY), { name: 'chris', given: false, next: NOW + 30 * DAY });
  assert.equal((await claimUsername(db, 'u1', 'chris2', NOW + 62 * DAY)).name, 'chris2');
  assert.deepEqual(rows(), [{ name: 'chris', uid: 'u1', until: NOW + 152 * DAY }, { name: 'chris2', uid: 'u1', until: null }]);
  assert.equal((await claimUsername(db, 'u2', 'chris', NOW + 151 * DAY)).why, 'taken');
  assert.equal((await claimUsername(db, 'u2', 'chris', NOW + 153 * DAY)).name, 'chris');
  // Whoever had one can take it back while it is locked.
  await claimUsername(db, 'u2', 'chris3', NOW + 190 * DAY);
  assert.equal((await claimUsername(db, 'u2', 'chris', NOW + 225 * DAY)).name, 'chris');
  assert.equal((await usernameOf(db, 'u1')).name, 'chris2');
});

test('of many accounts going for one name at once, one gets it, and nobody has two', async () => {
  const db = fakeIndex(), all = await Promise.all(Array.from({ length: 12 }, (_, i) => claimUsername(db, `u${i}`, i % 2 ? 'Wanted' : 'wanted', NOW)));
  assert.equal(all.filter((r) => !r.why).length, 1); assert.equal(all.filter((r) => r.why === 'taken').length, 11);
  // The database refuses both by itself, whatever the code above it does.
  const add = (name, uid) => db.db.prepare('INSERT INTO usernames (name, uid, at) VALUES (?, ?, 1)').run(name, uid);
  add('one', 'solo');
  assert.throws(() => add('two', 'solo'), /UNIQUE/); assert.throws(() => add('one', 'other'), /UNIQUE/);
});

test('a username we took back is nobody\'s again, and its account still waits', async () => {
  const db = fakeIndex();
  await claimUsername(db, 'u1', 'chris', NOW);
  db.db.prepare('UPDATE usernames SET until = ? WHERE name = ?').run(BARRED, 'chris');
  assert.equal((await usernameOf(db, 'u1', NOW + DAY)).name, null);
  assert.equal((await claimUsername(db, 'u1', 'other_one', NOW + DAY)).why, 'soon');
  for (const u of ['u1', 'u2']) assert.equal((await claimUsername(db, u, 'chris', NOW + 400 * DAY)).why, 'name');
});

test('deleting an account does not stretch a lock already running', async () => {
  const db = fakeIndex();
  await claimUsername(db, 'u1', 'old_one', NOW); await claimUsername(db, 'u1', 'new_one', NOW + 40 * DAY); await dropUsernames(db, 'u1', NOW + 50 * DAY);
  assert.deepEqual(db.db.prepare('SELECT name, uid, until FROM usernames ORDER BY name').all().map((r) => ({ ...r })), [{ name: 'new_one', uid: '', until: NOW + 140 * DAY }, { name: 'old_one', uid: '', until: NOW + 130 * DAY }]);
});

test('an account with no username is given one, once, which it can change any time', async () => {
  const db = fakeIndex(); db.given = true;
  const [a, b] = await Promise.all([giveUsername(db, 'u1'), giveUsername(db, 'u1')]);
  assert.equal(a.name, b.name); assert.equal(a.given, true); assert.equal(a.next, 0);
  assert.equal(db.db.prepare('SELECT count(*) AS n FROM usernames').get().n, 1);
  assert.deepEqual(await claimUsername(db, 'u1', 'chris', NOW), { name: 'chris' });
  assert.equal((await usernameOf(db, 'u1', NOW)).given, false);
  assert.equal((await claimUsername(db, 'u2', a.name, NOW)).why, 'taken');
  // Every one we can make up passes our own rules.
  for (let k = 0; k < 4000; k++) { const n = madeUp(); assert.ok(n.length <= 20, n); assert.equal((await checkUsername(nothing, 'x', n)).why, undefined, n); }
});

test('a taken username comes with free ones close to it', async () => {
  const db = fakeIndex();
  await claimUsername(db, 'u1', 'chris', NOW); await claimUsername(db, 'u2', 'its_chris', NOW);
  const ideas = await ideasFor(db, 'chris');
  assert.deepEqual(ideas, ['chris_studies', 'hey_chris', 'chris_notes']);
  for (const n of ideas) assert.equal((await checkUsername(db, 'u3', n, NOW)).why, undefined);
  assert.deepEqual(await ideasFor(db, 'a'.repeat(20)), []);
});

test('losing a race for a name keeps the name you had', async () => {
  const db = fakeIndex();
  await claimUsername(db, 'u1', 'first', NOW);
  // The other account's claim lands after this one was checked and before it is written.
  const real = db.batch;
  db.batch = async (list) => { db.batch = real; await claimUsername(db, 'u2', 'wanted', NOW + 40 * DAY); return real(list); };
  assert.deepEqual(await claimUsername(db, 'u1', 'wanted', NOW + 40 * DAY), { why: 'taken' });
  assert.equal((await usernameOf(db, 'u1')).name, 'first');
  assert.equal((await usernameOf(db, 'u2')).name, 'wanted');
  // The same race, lost by someone with no username yet: the winner keeps it.
  db.batch = async (list) => { db.batch = real; await claimUsername(db, 'u4', 'fresh', NOW); return real(list); };
  assert.deepEqual(await claimUsername(db, 'u3', 'fresh', NOW), { why: 'taken' });
  assert.equal((await usernameOf(db, 'u4')).name, 'fresh');
});

const student = async (w, sub, name) => {
  const { u, uid, jar } = await mockClerkSignIn(w, sub, name);
  const get = async (path) => (await w.req(path, { headers: { cookie: jar } })).text();
  const act = (fields) => w.req('/study', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', accept: 'application/json', cookie: jar }, body: new URLSearchParams({ u, ...fields }) });
  return { u, uid, jar, get, act, post: (path, f) => w.post(path, f, jar), claim: async (n) => (await act({ act: 'username', name: n })).json(),
    async publish(title) { await act({ act: 'cards_new', v: '', title, cards: CARDS }); const id = JSON.parse(await w.state(uid, 'cardss')).find((s) => s.title === title).id; await act({ act: 'publish', v: id, subject: 'Bio' }); return id; } };
};

test('a username replaces the name on decks and in crews, and has a page', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae'), sam = await student(w, 'user_sam', 'Sam');
  const page = (p) => w.req(p), text = async (p) => (await page(p)).text(), db = w.env.INDEX.db;
  await rae.publish('Cells');
  const crew = (await rae.post('/crews', { act: 'make', name: 'Bio' })).headers.get('location').split('?')[0];
  assert.equal((await page('/@rae')).status, 404);
  assert.deepEqual(await (await w.req('/me/username?n=rae', { headers: { cookie: sam.jar } })).json(), { name: 'rae' });
  assert.equal((await page('/me/username?n=rae')).status, 403);
  assert.deepEqual(await rae.claim('Rae'), { ok: true });
  assert.equal((await sam.claim('rae')).why, 'taken');
  assert.equal((await (await w.req('/me/username?n=rae', { headers: { cookie: sam.jar } })).json()).why, 'taken');

  const deck = db.prepare('SELECT id, author FROM library').get();
  assert.match(await text('/community'), /class="pfp none" aria-hidden="true">R<\/span><span><a class="who" href="\/@rae">@rae<\/a>/);
  assert.match(await text(`/community/${deck.id}`), /published by <a class="who" href="\/@rae">@rae<\/a>/);
  assert.match(await rae.get(crew), /<b><a class="who" href="\/@rae">@rae<\/a><\/b>/);
  assert.match(await rae.get('/study'), /<span>@rae<\/span><\/a>/); // the "you" chip
  // A deck published later says so too, and so does a crew joined later.
  await rae.publish('Genes');
  assert.equal((await text('/community')).match(/href="\/@rae"/g).length, 2);
  const later = (await rae.post('/crews', { act: 'make', name: 'Chem' })).headers.get('location').split('?')[0];
  assert.match(await rae.get(later), /<b><a class="who" href="\/@rae">@rae<\/a><\/b>/);
  const code = db.prepare('SELECT code FROM crews ORDER BY rowid').get().code;
  await sam.claim('sammy'); await sam.post('/crews', { act: 'join', code });
  assert.match(await rae.get(crew), /href="\/@sammy">@sammy</);
  // The rows themselves keep the display name, so there is no copy of a username to go stale.
  assert.deepEqual(db.prepare('SELECT author AS n FROM library UNION SELECT name FROM crew_members').all().map((r) => r.n).sort(), ['Rae', 'Sam']);

  const r = await page('/@rae'), html = await r.text();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-robots-tag'), null);
  assert.match(html, /<span>@rae<\/span><\/h1><p class="sub">2 decks<\/p>/);
  assert.match(html, /Cells/); assert.match(html, /Genes/);
  assert.doesNotMatch(html, /Rae/); // never the name behind it
  assert.equal((await page('/@RAE')).headers.get('location'), '/@rae');
  assert.equal((await page('/%40rae')).headers.get('location'), '/@rae');
  assert.match(await text('/sitemap.xml'), /cramdeck\.example\/@rae</);

  // No decks: a page, but not for search engines.
  db.exec("UPDATE usernames SET name = 'sam_b' WHERE name = 'sammy'");
  assert.equal((await page('/@sam_b')).headers.get('x-robots-tag'), 'noindex');
  assert.doesNotMatch(await text('/sitemap.xml'), /@sam_b/);
  assert.match(await sam.get('/@sam_b'), /publish one from/);
  assert.doesNotMatch(await text('/@sam_b'), /publish one from/);

  // A hidden deck is not on it.
  db.prepare('UPDATE library SET hidden = 1 WHERE title = ?').run('Genes');
  assert.doesNotMatch(await text('/@rae'), /Genes/);

  // A new picture keeps the username.
  await rae.act({ act: 'profile', pic: `data:image/jpeg;base64,${'A'.repeat(40)}` });
  assert.match(await text('/@rae'), /class="pfp pic" src="data:image\/jpeg/);
  assert.match(await text(`/community/${deck.id}`), /published by <a class="who" href="\/@rae">/);
  assert.equal((await rae.claim('')).why, 'shape'); // there is no taking it off
});

test('a display name never looks like a username', async () => {
  const w = await world(CLERK_KEYS), sam = await student(w, 'user_sam', '@rae');
  await sam.publish('Cells');
  const author = () => w.env.INDEX.db.prepare('SELECT author FROM library').get().author;
  assert.equal(author(), 'rae');
  // One stored before usernames existed is not a link to whoever claims it.
  w.env.INDEX.db.prepare("UPDATE library SET author = '@rae'").run();
  const seen = await (await w.req('/community')).text();
  assert.match(seen, /<span>rae<\/span>/); assert.doesNotMatch(seen, /class="who"/);
  for (const n of ['@rae', '@@rae', ' \uFF20rae', '\u200B@rae', '\u2060@rae', '\u00AD@rae', '\u3164@rae']) { await sam.act({ act: 'profile', name: n }); assert.equal(author(), 'rae'); }
  assert.equal((await (await sam.act({ act: 'profile', name: '@' })).headers.get('location')), '/study?why=name');
});

test('with the username table gone, signed-in pages still open and show the display name', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae'), log = console.error;
  w.env.INDEX.db.exec('DROP TABLE usernames'); console.error = () => {};
  try { for (const p of ['/study', '/me', '/guides', '/privacy']) assert.match(await rae.get(p), /<span>rae<\/span>/, p); } finally { console.error = log; }
});

test('deleting the account ends the page, and its names stay locked with no owner', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae'), sam = await student(w, 'user_sam', 'Sam');
  await rae.claim('rae');
  await rae.act({ act: 'delete_account', sure: 'yes' });
  assert.equal((await w.req('/@rae')).status, 404);
  const row = w.env.INDEX.db.prepare('SELECT uid, until FROM usernames').get();
  assert.equal(row.uid, ''); assert.ok(row.until > Date.now() + 89 * DAY);
  assert.equal((await sam.claim('rae')).why, 'taken');
});

test('our own decks are never on the page of the account they sit in', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae');
  w.env.OFFICIAL_UIDS = `x, ${rae.uid}`;
  await rae.publish('Cells'); await rae.claim('rae');
  const html = await (await w.req('/@rae')).text();
  assert.doesNotMatch(html, /Cells/);
  const deck = w.env.INDEX.db.prepare('SELECT id FROM library').get().id;
  for (const p of ['/community', `/community/${deck}`, '/sitemap.xml']) assert.doesNotMatch(await (await w.req(p)).text(), /@rae/, p);
});

test('checks and claims are limited for each account, and one account claims one name at a time', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae'), keys = [];
  const two = await Promise.all([rae.claim('first_1'), rae.claim('second_2')]);
  assert.deepEqual(two.map((r) => r.why || 'ok').sort(), ['ok', 'soon']);
  assert.equal(w.env.INDEX.db.prepare('SELECT count(*) AS n FROM usernames').get().n, 1);
  w.env.SIGNIN_LIMIT = { limit: async ({ key }) => { keys.push(key); return { success: false }; } };
  assert.equal((await rae.act({ act: 'username', name: 'third_3' })).status, 429);
  assert.equal((await (await w.req('/me/username?n=third_3', { headers: { cookie: rae.jar } })).json()).why, 'slow');
  assert.equal(keys.length, 2); for (const k of keys) assert.match(k, new RegExp(`name:${rae.uid}`));
});

test('signing up goes to the username step: given one at once, claimed there, and never asked again', async () => {
  const w = await world(CLERK_KEYS); w.env.INDEX.given = true;
  const rae = await student(w, 'user_rae', 'Rae'), row = () => w.env.INDEX.db.prepare('SELECT name FROM usernames WHERE uid = ? AND until IS NULL').get(rae.uid)?.name;
  assert.equal((await w.req('/welcome')).headers.get('location'), '/signin/clerk');
  const html = await rae.get('/welcome'), given = row();
  assert.match(given, /^[a-z]+_[a-z]+_\d{3}$/); assert.match(html, new RegExp(`keep @${given}<`)); assert.doesNotMatch(html, /Rae/);
  // Leaving without claiming: that one is theirs, and /me still offers a claim. Its page has no picture until they choose.
  await rae.act({ act: 'profile', pic: `data:image/jpeg;base64,${'A'.repeat(40)}` });
  assert.match(await rae.get('/study'), new RegExp(`<span>@${given}</span></a>`));
  assert.match(await rae.get('/me'), /href="\/welcome">claim your username</);
  assert.doesNotMatch(await (await w.req(`/@${given}`)).text(), /AAAA/);
  const pic = `data:image/jpeg;base64,${'B'.repeat(40)}`;
  assert.deepEqual(await (await rae.act({ act: 'username', name: 'rae_s', pic })).json(), { ok: true });
  assert.equal(row(), 'rae_s');
  assert.match(await (await w.req('/@rae_s')).text(), /BBBB/);
  assert.equal((await w.req('/welcome', { headers: { cookie: rae.jar } })).headers.get('location'), '/study');
  assert.doesNotMatch(await rae.get('/me'), /href="\/welcome"/);
  const sam = await student(w, 'user_sam', 'Sam'), no = await sam.claim('rae_s');
  assert.equal(no.why, 'taken'); assert.equal(no.ideas.length, 3);
});

test('an account from before usernames is asked once to pick its own, and what waited goes first', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae'), sam = await student(w, 'user_sam', 'Sam');
  const at = (who, p, more = '') => w.req(p, { headers: { cookie: who.jar + more } }), to = async (...a) => (await at(...a)).headers.get('location');
  await sam.claim('sam_s'); w.env.INDEX.given = true;
  assert.equal(await to(rae, '/study', '; __Host-join=ABCDEF'), '/crews/join/ABCDEF');
  for (const p of ['/study?why=saved', '/me', '/study/new', '/community']) assert.equal((await at(rae, p)).status, 200, p);
  assert.equal(await to(rae, '/study'), '/welcome');
  assert.equal(await to(rae, '/study'), '/welcome'); // not shown yet, so still to come
  assert.equal((await at(rae, '/welcome')).status, 200);
  assert.equal((await at(rae, '/study')).status, 200); // "keep" goes here, and stays
  assert.match(await rae.get('/me'), /href="\/welcome">claim your username</);
  assert.equal((await at(rae, '/welcome')).status, 200);
  // Someone who already picked one is not asked.
  assert.equal((await at(sam, '/study')).status, 200);
});

test('a username written while its account is being deleted does not stay behind', async () => {
  for (const give of [true, false]) {
    const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Rae'), index = w.env.INDEX, real = index.prepare;
    index.given = true;
    // The write waits until the delete is through.
    let open, held = 0; const gate = new Promise((r) => { open = r; });
    const hold = (s) => ({ ...s, bind: (...a) => hold(s.bind(...a)), run: async () => { held++; await gate; return s.run(); } });
    index.prepare = (q) => (/^INSERT OR IGNORE INTO usernames/.test(q) ? hold(real(q)) : real(q));
    if (!give) index.batch = ((was) => async (list) => { held++; await gate; return was(list); })(index.batch);
    const late = give ? rae.get('/me') : rae.act({ act: 'username', name: 'rae_s' });
    for (let k = 0; k < 200 && !held; k++) await new Promise((r) => setTimeout(r, 1));
    assert.equal(held, 1);
    const gone = rae.act({ act: 'delete_account', sure: 'yes' });
    await new Promise((r) => setTimeout(r, 30)); open(); await Promise.all([late.catch(() => {}), gone]);
    const rows = index.db.prepare('SELECT uid, until FROM usernames').all();
    assert.ok(rows.length); for (const r of rows) { assert.equal(r.uid, ''); assert.ok(r.until); }
  }
});

test('opening a public page never makes up a username, and a face is saved whatever the display name', async () => {
  const w = await world(CLERK_KEYS), rae = await student(w, 'user_rae', 'Bastard'), pic = `data:image/jpeg;base64,${'B'.repeat(40)}`;
  assert.deepEqual(await (await rae.act({ act: 'username', name: 'rae_s', pic })).json(), { ok: true });
  assert.match(await (await w.req('/@rae_s')).text(), /BBBB/);
  w.env.INDEX.given = true;
  const op = (body) => w.env.ACCOUNT.get(rae.uid).fetch(new Request('https://a/', { method: 'POST', headers: { 'x-uid': rae.uid }, body: JSON.stringify(body) })).then((r) => r.json());
  await rae.act({ act: 'delete_account', sure: 'yes' });
  assert.equal(await op({ op: 'pic' }), null);
  assert.equal(w.env.INDEX.db.prepare('SELECT count(*) AS n FROM usernames WHERE until IS NULL').get().n, 0);
});

test('what waited for the sign-up still waits after the username step', async () => {
  const w = await world(CLERK_KEYS); w.env.INDEX.given = true;
  const sam = await student(w, 'user_sam', 'Sam'); await sam.publish('Cells');
  const deck = w.env.INDEX.db.prepare('SELECT id FROM library').get().id, rae = await student(w, 'user_rae', 'Rae');
  for (const [cookie, to] of [['__Host-join=ABCDEF', '/crews/join/ABCDEF'], [`__Host-mcp=${encodeURIComponent('?client_id=x')}`, '/oauth/authorize?client_id=x'], [`__Host-keep=${deck}`, '/study?why=saved']]) {
    const at = (p) => w.req(p, { headers: { cookie: `${rae.jar}; ${cookie}` } }), step = await at('/welcome');
    assert.equal(step.status, 200); assert.equal(step.headers.get('set-cookie'), null);
    assert.equal((await at('/study')).headers.get('location'), to);
  }
});
