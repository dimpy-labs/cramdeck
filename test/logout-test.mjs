// Log out (security review 2026-12-01, PR2-H1 and PR2-M1): a same-site POST that gives the account a new study key,
// so every old token stops working on every device while sets and share links stay. No address the app builds
// carries a token; a texted ?u= or ?o= shows the sign in confirm, whose POST sets the cookie and goes to the clean
// address (test/signin-test.mjs). A log out whose new key may not be saved fails closed (PR2 N2). Through the real Worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B, GOOGLE_KEYS, mockGoogleSignIn, signIn } from './fakes.mjs';

const linkOf = async (w, uid = A, name = 'Rae') => new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');
const jarOf = (u) => `__Host-o=${u}`;
const json = (w, path, body) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify(body) });
const TOKEN = /[?&;][ou]=/;

// A Dimpy member with one set Dimpy made, shared for a week.
async function setup() {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }], name: 'Rae' });
  const u = await linkOf(w);
  await w.post('/study', { u, act: 'share', v: `cards:${made.id}`, days: '7' });
  const share = (await (await w.req('/me', { headers: { cookie: jarOf(u) } })).text()).match(/data-copy="https:\/\/cramdeck\.example(\/s\/[a-z0-9]{10})"/)[1];
  return { w, made, u, jar: jarOf(u), share, set: new URL(made.url).pathname };
}

test('POST /logout gives the account a new study key: the old token fails everywhere, sets and share links stay', async () => {
  const { w, made, u, jar, share, set } = await setup();
  const key = await w.state(A, 'key'), sets = await w.state(A, 'cardss');
  const r = await w.post('/logout', {}, jar);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/');
  assert.match(r.headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
  assert.equal(r.headers.get('clear-site-data'), '"cache", "storage"');
  assert.notEqual(await w.state(A, 'key'), key);
  // The old cookie, the old texted link, and the old token in every post.
  const old = await w.req('/study', { headers: { cookie: jar } });
  assert.equal(old.status, 303);
  assert.equal(old.headers.get('location'), '/');
  assert.equal((await w.req(`/study?u=${encodeURIComponent(u)}`)).status, 404);
  // A form with the old token: the signature still reads, the account refuses the key, so it goes back and makes nothing.
  assert.equal((await w.post('/study', { u, act: 'cards_new', v: '', title: 'Sneaky', text: 'a - b' })).headers.get('location'), '/study');
  assert.equal((await json(w, '/prefs', { u, sort: 'name' })).status, 403); // the op refuses; nothing saved
  assert.equal(await w.state(A, 'prefs'), null);
  assert.equal((await json(w, '/merge', { u, src: 'abcabcabcabc', title: 'x', cards: [{ front: 'a', back: 'b' }] })).status, 403);
  assert.equal((await json(w, `${set}/progress`, { o: u, prog: { 0: { s: 1, d: 5, last: 1, ivl: 1, due: 2 } } })).status, 403);
  assert.equal(await w.state(A, `prog:${made.id}`), null);
  // The sets and the share link stay.
  assert.equal(await w.state(A, 'cardss'), sets);
  assert.equal((await w.req(share)).status, 200);
});

test('after log out the old cookie is dead on crews and community save and report', async () => {
  const w = await world();
  const db = w.env.INDEX.db;
  // Rae publishes a deck; Sam makes a crew, then logs out.
  const rae = await linkOf(w);
  await w.post('/study', { u: rae, act: 'cards_new', v: '', title: 'Cells', cards: JSON.stringify([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }]) });
  const setId = (await (await w.req('/study', { headers: { cookie: jarOf(rae) } })).text()).match(/>Cells<\/a>[^]*?data-more="([0-9a-f]{24})"/)[1];
  await w.post('/study', { u: rae, act: 'publish', v: setId, subject: 'Biology' });
  const deckId = (await (await w.req('/community')).text()).match(/href="\/community\/([0-9a-f]{12})"/)[1];
  const sam = jarOf(await linkOf(w, B, 'Sam'));
  const id = (await w.post('/crews', { act: 'make', name: 'Bio crew' }, sam)).headers.get('location').split('?')[0].match(/^\/crews\/([0-9a-f]{12})$/)[1];
  assert.equal((await w.req('/crews', { headers: { cookie: sam } })).status, 200);
  await w.post('/logout', {}, sam);
  // Crews: the list, the crew page and its forms all send the old cookie to sign in, and the crew stays.
  for (const p of ['/crews', `/crews/${id}`, '/crews/new']) {
    const r = await w.req(p, { headers: { cookie: sam } });
    assert.equal(r.status, 303, p);
    assert.equal(r.headers.get('location'), '/dimpyonboarding', p);
  }
  assert.equal((await w.post(`/crews/${id}`, { act: 'end', sure: 'yes' }, sam)).headers.get('location'), '/dimpyonboarding');
  assert.equal(db.prepare('SELECT count(*) AS n FROM crews WHERE id = ?').get(id).n, 1);
  // Community: a report is not counted and a save makes nothing.
  assert.equal((await w.post(`/community/${deckId}/report`, {}, sam)).headers.get('location'), '/dimpyonboarding');
  assert.equal(db.prepare('SELECT reports FROM library WHERE id = ?').get(deckId).reports, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM library_reports').get().n, 0);
  assert.equal((await w.post(`/community/${deckId}/save`, {}, sam)).headers.get('location'), '/dimpyonboarding');
  assert.equal(await w.state(B, 'cardss'), null);
});

test('GET /logout logs nobody out: signed in goes to /me, signed out to the front page', async () => {
  const { w, jar } = await setup();
  const key = await w.state(A, 'key');
  const r = await w.req('/logout', { headers: { cookie: jar } });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/me');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(r.headers.get('clear-site-data'), null);
  const anon = await w.req('/logout');
  assert.equal(anon.headers.get('location'), '/');
  assert.equal(anon.headers.get('set-cookie'), null);
  assert.equal(await w.state(A, 'key'), key);
  assert.equal((await w.req('/study', { headers: { cookie: jar } })).status, 200);
});

test('POST /logout from another site is refused and changes nothing', async () => {
  const { w, jar } = await setup();
  const key = await w.state(A, 'key');
  for (const headers of [{ origin: 'https://evil.example' }, { 'sec-fetch-site': 'cross-site' }, { origin: 'null' }]) {
    const r = await w.req('/logout', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar, ...headers }, body: '' });
    assert.equal(r.status, 403, JSON.stringify(headers));
    assert.equal(r.headers.get('set-cookie'), null, JSON.stringify(headers));
  }
  assert.equal(await w.state(A, 'key'), key);
  assert.equal((await w.req('/study', { headers: { cookie: jar } })).status, 200);
});

test('a new login works after log out: a fresh Dimpy link and Google again reach the same account and sets', async () => {
  const { w, made, u, jar } = await setup();
  await w.post('/logout', {}, jar);
  const fresh = await linkOf(w);
  assert.equal(fresh.split('.')[0], A);
  assert.notEqual(fresh.split('.')[3], u.split('.')[3]);
  // The old, dead cookie is still on this browser: the plain sign in confirm, not "switch".
  const c = await w.req(`/study?u=${encodeURIComponent(fresh)}`, { headers: { cookie: jar } });
  assert.equal(c.status, 200);
  assert.equal(c.headers.get('set-cookie'), null);
  assert.match(await c.text(), /Sign in as Rae\?/);
  const r = await signIn(w, fresh, '/study', jar);
  assert.equal(r.status, 303);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.match(await (await w.req('/study', { headers: { cookie } })).text(), /class="tt"[^>]*>Bio</);
  const own = new URL((await w.fromDimpy('own', { uid: A, id: made.id })).url);
  const oc = await w.req(own.pathname + own.search);
  assert.equal(oc.status, 200);
  assert.equal(oc.headers.get('set-cookie'), null);
  const o = await signIn(w, own.searchParams.get('o'), own.pathname);
  assert.equal(o.status, 303);
  assert.equal(o.headers.get('location'), own.pathname);
  assert.equal((await w.req(own.pathname, { headers: { cookie: o.headers.get('set-cookie').split(';')[0] } })).status, 200);

  const g = await world(GOOGLE_KEYS);
  const g1 = await mockGoogleSignIn(g, 'g-lo', 'Gia');
  await g.post('/study', { u: g1.u, act: 'cards_new', v: '', title: 'Chem', text: 'a - b' });
  await g.post('/logout', {}, g1.jar);
  const g2 = await mockGoogleSignIn(g, 'g-lo', 'Gia');
  assert.equal(g2.uid, g1.uid);
  assert.notEqual(g2.u.split('.')[3], g1.u.split('.')[3]);
  assert.match(await (await g.req('/study', { headers: { cookie: g2.jar } })).text(), /class="tt"[^>]*>Chem</);
  const stale = await g.req('/study', { headers: { cookie: g1.jar } });
  assert.equal(stale.status, 303);
  assert.equal(stale.headers.get('location'), '/');
});

test('set links and the manifest carry no token', async () => {
  const { w, u, jar, set } = await setup();
  for (const p of ['/study', '/me', '/study/new', set]) {
    const r = await w.req(p, { headers: { cookie: jar } });
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(await r.text(), TOKEN, p);
  }
  const home = await (await w.req('/study', { headers: { cookie: jar } })).text();
  assert.match(home, /<a class="b1 sm" href="https:\/\/cramdeck\.example\/set\/[0-9a-f]{8}\?m=last">study<\/a>/);
  assert.match(home, /<link rel="manifest" href="\/study\.webmanifest">/);
  const m = await w.req('/study.webmanifest');
  assert.equal(m.status, 200);
  const body = await m.text();
  assert.equal(JSON.parse(body).start_url, '/study');
  assert.ok(!body.includes(u.split('.')[3]));
  assert.doesNotMatch(body, TOKEN);
});

test('?o= on a set link confirms, then sets the cookie and goes to the clean set address, keeping the mode', async () => {
  const { w, made, jar } = await setup();
  const url = new URL(made.url);
  const c = await w.req(`${url.pathname}${url.search}&m=learn`);
  assert.equal(c.status, 200);
  assert.equal(c.headers.get('set-cookie'), null);
  assert.match(await c.text(), new RegExp(`<input type="hidden" name="to" value="${url.pathname}\\?m=learn">`));
  const r = await signIn(w, url.searchParams.get('o'), `${url.pathname}?m=learn`);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), `${url.pathname}?m=learn`);
  assert.match(r.headers.get('set-cookie'), new RegExp(`^__Host-o=${A}\\.`));
  const sam = await linkOf(w, B, 'Sam');
  const other = await w.req(`${url.pathname}?o=${encodeURIComponent(sam)}`);
  assert.equal(other.status, 403);
  assert.equal(other.headers.get('set-cookie'), null);
  await w.post('/logout', {}, jar);
  const dead = await w.req(url.pathname + url.search);
  assert.equal(dead.status, 404);
  assert.equal(dead.headers.get('set-cookie'), null);
});

// PR2 N2: the account's answer to the log out, replaced. how(obj, request) answers instead of the real object.
const breakLogout = (w, how) => {
  const real = w.env.ACCOUNT.get;
  w.env.ACCOUNT.get = (id) => {
    const obj = real(id);
    return { fetch: async (rq) => ((await rq.clone().json()).op === 'logout' ? how(obj, rq) : obj.fetch(rq)) };
  };
  return () => { w.env.ACCOUNT.get = real; };
};
const stillIn = async (w, r, jar, key) => {
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(r.headers.get('clear-site-data'), null);
  const html = await r.text();
  assert.match(html, /Log out did not finish/);
  assert.match(html, /<form method="post" action="\/logout"><button class="go" type="submit">try again<\/button><\/form>/);
  assert.match(r.headers.get('content-security-policy'), /form-action 'self'/);
  if (key) assert.equal(await w.state(A, 'key'), key);
  assert.equal((await w.req('/study', { headers: { cookie: jar } })).status, 200);
};

test('log out fails closed: an object error, a 500 or an answer that is not JSON is a 503 that keeps the cookie', async () => {
  const { w, jar } = await setup();
  const key = await w.state(A, 'key');
  for (const how of [() => { throw new Error('object down'); }, () => new Response('oops', { status: 500 }), () => new Response('not json')]) {
    const fix = breakLogout(w, how);
    const err = console.error; console.error = () => {};
    try { await stillIn(w, await w.post('/logout', {}, jar), jar, key); } finally { console.error = err; fix(); }
  }
  // The account working again: the same button logs out as before.
  const r = await w.post('/logout', {}, jar);
  assert.equal(r.status, 303);
  assert.match(r.headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
  assert.equal(r.headers.get('clear-site-data'), '"cache", "storage"');
  assert.notEqual(await w.state(A, 'key'), key);
});

test('log out: a key changed but its answer lost is a 503, and trying again logs out; a dead cookie logs out too', async () => {
  const { w, jar } = await setup();
  const key = await w.state(A, 'key');
  const fix = breakLogout(w, async (obj, rq) => { await obj.fetch(rq); throw new Error('answer lost'); });
  const err = console.error; console.error = () => {};
  let r;
  try { r = await w.post('/logout', {}, jar); } finally { console.error = err; fix(); }
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('set-cookie'), null);
  assert.notEqual(await w.state(A, 'key'), key);
  const again = await w.post('/logout', {}, jar);
  assert.equal(again.status, 303);
  assert.match(again.headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
  // A second device with the now dead cookie: logs out, not trapped on a 503.
  const twice = await w.post('/logout', {}, jar);
  assert.equal(twice.status, 303);
  assert.equal(twice.headers.get('location'), '/');
});
