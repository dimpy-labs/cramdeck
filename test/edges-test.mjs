// The edges of Cramdeck's routes and account ops that the other tests walk past: what Dimpy may not ask, the kill
// switch on every path, log out, bad or old tokens on the study page, progress and share links from the wrong place,
// every way a Google sign-in can fail, and what is left after a wipe. Through the real Worker, as the other tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B, signIn } from './fakes.mjs';

const C = 'c'.repeat(32);
const linkOf = async (w, uid, name = 'Rae') => new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');

test('Dimpy may ask only its seven ops, only with a 32-hex id; anything else answers null and makes no account', async () => {
  const w = await world();
  for (const op of ['page', 'study', 'act', 'me', 'progress', 'teach', 'google', 'constructor', '__proto__', 'toString', '', undefined]) {
    assert.equal(await w.fromDimpy(op, { uid: A, key: 'x', act: 'delete_account' }), null, String(op));
  }
  for (const uid of ['A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), `${'a'.repeat(32)}\n`, 'g'.repeat(32), 42]) {
    assert.equal(await w.fromDimpy('link', { uid }), null, JSON.stringify(String(uid)));
  }
  assert.equal(w.objects.size, 0);
  // The op name Dimpy calls wins over one smuggled in the body.
  assert.match((await w.fromDimpy('link', { uid: A, op: 'act', act: 'delete_account' })).url, /\/study\?u=/);
  // The kill switch, read as the Worker reads it (a value pasted with a line break still counts).
  const { fromDimpy } = await import('../src/index.js');
  const { cleanEnv } = await import('../src/crypto.js');
  assert.equal(await fromDimpy(cleanEnv({ ...w.env, PAUSED: '1\n' }), 'link', { uid: A }), null);
});

test('the kill switch stops every path, GET and POST, before anything is read', async () => {
  const w = await world({ PAUSED: ' 1 ' });
  let asked = 0;
  w.env.ACCOUNT = { idFromName: () => { asked++; }, get: () => { asked++; } };
  const paths = ['/', '/robots.txt', '/sitemap.xml', '/study', '/study?u=x', '/cards/x', '/logout', '/dimpyonboarding',
    '/signin/google', '/signin/google/callback', '/community', '/crews', '/sw.js', '/img/study-icon.png', '/nope'];
  for (const p of paths) assert.equal((await w.req(p)).status, 503, p);
  for (const p of ['/study', '/cards/x/progress', '/cards/x/teach', '/dimpyonboarding', '/crews', '/community/aaaaaaaaaaaa/save']) {
    assert.equal((await w.post(p, { u: 'x' })).status, 503, `POST ${p}`);
  }
  assert.equal(asked, 0);
  assert.equal(w.dimpy.calls.length, 0);
});

test('log out: back to the front page with the cookie cleared; a POST only; the front page then shows the landing', async () => {
  const w = await world();
  const r = await w.post('/logout', {}, `__Host-o=${await linkOf(w, A)}`);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/');
  assert.equal(r.headers.get('set-cookie'), '__Host-o=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax');
  const home = await w.req('/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /href="\/dimpyonboarding">sign in</);
  // A stale cookie: the front page sends it to /study, which clears it and sends it back. No loop.
  const stale = '__Host-o=user-x.1.aa.bb';
  assert.equal((await w.req('/', { headers: { cookie: stale } })).headers.get('location'), '/study');
  const s = await w.req('/study', { headers: { cookie: stale } });
  assert.equal(s.headers.get('location'), '/');
  assert.match(s.headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
});

test('the study page: a bad or expired link is a 404 that sets no cookie; a good one sets it with a script nonce', async () => {
  const w = await world();
  const u = await linkOf(w, A);
  const { pageToken } = await import('../src/crypto.js');
  const key = u.split('.')[3];
  const old = `${await pageToken(w.env, A, `study:${key}`, -1)}.${key}`;
  for (const bad of [old, u.replace(/.$/, (c) => (c === '0' ? '1' : '0')), u.split('.').slice(0, 3).join('.'), `${u.split('.').slice(0, 3).join('.')}.${'0'.repeat(32)}`, 'x']) {
    const r = await w.req(`/study?u=${encodeURIComponent(bad)}`);
    assert.equal(r.status, 404, bad);
    assert.equal(r.headers.get('set-cookie'), null, bad);
    assert.match(await r.text(), /Link expired/);
  }
  // An old link in the cookie, with no ?u: cleared, back to the front.
  assert.equal((await w.req('/study', { headers: { cookie: `__Host-o=${old}` } })).headers.get('location'), '/');
  const c1 = await w.req(`/study?u=${encodeURIComponent(u)}`);
  assert.equal(c1.status, 200);
  assert.equal(c1.headers.get('set-cookie'), null);
  const in1 = await signIn(w, u);
  assert.equal(in1.status, 303);
  assert.equal(in1.headers.get('location'), '/study');
  assert.equal(in1.headers.get('set-cookie'), `__Host-o=${u}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`);
  const ok = await w.req('/study', { headers: { cookie: `__Host-o=${u}` } });
  assert.equal(ok.status, 200);
  const csp = ok.headers.get('content-security-policy');
  const n = csp.match(/script-src 'nonce-([0-9a-f]{24})'/)[1];
  assert.match(csp, /img-src 'self' data: blob:;/);
  assert.match(csp, /frame-ancestors 'none'/);
  const html = await ok.text();
  assert.ok([...html.matchAll(/<script(?![^>]*type="application\/json")([^>]*)>/g)].every((m) => m[1].includes(`nonce="${n}"`)));
  assert.equal(ok.headers.get('x-robots-tag'), 'noindex');
  // A changed set id in ?u is someone else's account: refused, and no object made for it.
  const before = w.objects.size;
  assert.equal((await w.req(`/study?u=${encodeURIComponent(u.replace(A, B))}`)).status, 404);
  assert.equal(w.objects.size, before);
});

test('study page forms: an expired link changes nothing; "back" returns only to a set page; an unknown act is a no-op', async () => {
  const w = await world();
  const u = await linkOf(w, A);
  const { pageToken } = await import('../src/crypto.js');
  const key = u.split('.')[3];
  const old = `${await pageToken(w.env, A, `study:${key}`, -1)}.${key}`;
  const r = await w.post('/study', { u: old, act: 'cards_new', v: '', title: 'x', text: 'a - b' });
  assert.equal(r.status, 404);
  assert.equal(await w.state(A, 'cardss'), null);
  assert.equal((await w.post('/study', { act: 'cards_new', text: 'a - b' })).status, 404); // no token at all
  const home = '/study';
  for (const back of ['https://evil.example/', '//evil.example', '/cards/../logout', '/cards/x/progress', '/crews', ' /cards/x', `/cards/${'a'.repeat(161)}`]) {
    assert.equal((await w.post('/study', { u, act: 'nothing', back })).headers.get('location'), home, back);
  }
  assert.equal((await w.post('/study', { u, act: 'nothing', back: '/cards/a.b-c' })).headers.get('location'), '/cards/a.b-c');
  await w.post('/study', { u, act: 'cards_new', v: '', title: 'Bio', text: 'a - b' });
  const list = await w.state(A, 'cardss');
  await w.post('/study', { u, act: 'wipe' });
  await w.post('/study', { u, act: 'link' });
  await w.post('/study', { u, act: 'delete', v: 'cards:not-an-id' });
  assert.equal(await w.state(A, 'cardss'), list);
  assert.equal(await w.state(A, 'kind'), 'dimpy');
  // An empty set is refused, and an edit of a set that isn't there makes nothing.
  await w.post('/study', { u, act: 'cards_new', v: '', title: 'Empty', text: 'no separator here' });
  await w.post('/study', { u, act: 'cards_edit', v: 'f'.repeat(24), title: 'Ghost', text: 'a - b' });
  assert.equal(await w.state(A, 'cardss'), list);
});

test('progress and teach: only same-site, only JSON, only the set\'s own link, only while the set is there', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }] });
  const o = await linkOf(w, A);
  const set = new URL(made.url).pathname;
  const send = (path, body, headers = { origin: 'https://cramdeck.example' }) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  const prog = (extra = {}) => JSON.stringify({ o, prog: { 0: { s: 1, d: 5, last: 1, ivl: 1, due: 2 } }, ...extra });
  assert.equal((await send(`${set}/progress`, prog())).status, 200);
  assert.equal((await send(`${set}/progress`, prog(), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await send(`${set}/progress`, prog(), { 'sec-fetch-site': 'cross-site', origin: 'https://cramdeck.example' })).status, 403);
  assert.equal((await send(`${set}/progress`, 'not json')).status, 403);
  assert.equal((await send(`${set}/progress`, `${prog().slice(0, -1)},"pad":"${'x'.repeat(200000)}"}`)).status, 403); // cut at 200k, no longer JSON
  assert.equal((await w.req(`${set}/progress`)).status, 404); // GET is no route
  // Teach it back is off: the page hears so, and no AI is called.
  assert.deepEqual(await (await send(`${set}/teach`, JSON.stringify({ o, n: 0, text: 'it makes energy for the cell' }))).json(), { ok: false, why: 'off' });
  // A share link's path can't send progress, even with the owner's token.
  await w.post('/study', { u: o, act: 'share', v: `cards:${made.id}`, days: '7' });
  const tok = JSON.parse(await w.state(A, 'shares'))[0];
  const { shareLink } = await import('../src/cards.js');
  const share = new URL(await shareLink(w.env, A, made.id, tok.sh, tok.until)).pathname;
  assert.equal((await w.req(share)).status, 200);
  assert.equal((await send(`${share}/progress`, prog())).status, 403);
  // Deleted: the owner's own progress is refused too.
  await w.post('/study', { u: o, act: 'delete', v: `cards:${made.id}` });
  assert.equal((await send(`${set}/progress`, prog())).status, 403);
  assert.equal(await w.state(A, `prog:${made.id}`), null);
});

test('a share link opens for anyone without signing them in or showing the owner\'s controls; it dies with a wipe', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }] });
  const u = await linkOf(w, A);
  await w.post('/study', { u, act: 'share', v: `cards:${made.id}`, days: '30' });
  const html = await (await w.req('/me', { headers: { cookie: `__Host-o=${u}` } })).text();
  assert.match(html, /data-copy="https:\/\/cramdeck\.example\/s\/[a-z0-9]{10}"/);
  // A link shared before the short ones: still good.
  const { shareLink } = await import('../src/cards.js');
  const rec = JSON.parse(await w.state(A, 'shares'))[0];
  const path = new URL(await shareLink(w.env, A, made.id, rec.sh, rec.until)).pathname;
  const r = await w.req(path);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('set-cookie'), null);
  const page = await r.text();
  assert.match(page, /"front":"atp"/);
  assert.match(page, />free, no account needed<\/p>/); // a signed-out friend is told at once
  assert.doesNotMatch(page, /id="visChip"|name="u"/);
  assert.doesNotMatch(page, new RegExp(u.split('.')[3])); // the owner's study key never shows
  // With someone else's sign-in cookie: still the share, and their cookie isn't replaced.
  const other = await w.req(path, { headers: { cookie: `__Host-o=${await linkOf(w, B, 'Sam')}` } });
  assert.equal(other.status, 200);
  assert.equal(other.headers.get('set-cookie'), null);
  assert.doesNotMatch(await other.text(), /free, no account needed/);
  // A changed share id, or another member's id in it, opens nothing.
  const [uid, id, sh, until, sig] = path.slice(7).split('.');
  assert.equal((await w.req(`/cards/${uid}.${id}.${sh.replace(/.$/, (c) => (c === '0' ? '1' : '0'))}.${until}.${sig}`)).status, 404);
  assert.equal((await w.req(`/cards/${B}.${id}.${sh}.${until}.${sig}`)).status, 404);
  assert.deepEqual(await w.fromDimpy('wipe', { uid: A }), { deleted: true });
  assert.equal((await w.req(path)).status, 404);
});

test('a set\'s own link: another account\'s cookie is refused; the owner\'s link with ?o= wins over a stale cookie', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }] });
  const url = new URL(made.url);
  const sam = `__Host-o=${await linkOf(w, B, 'Sam')}`;
  const r = await w.req(url.pathname, { headers: { cookie: sam } });
  assert.equal(r.status, 403);
  assert.match(await r.text(), /This set is private/);
  // The owner's link on Sam's browser: the switch page, and Sam's cookie stays until they confirm.
  const sw = await w.req(url.pathname + url.search, { headers: { cookie: sam } });
  assert.equal(sw.status, 200);
  assert.equal(sw.headers.get('set-cookie'), null);
  assert.match(await sw.text(), /Switch to /);
  const own = await signIn(w, url.searchParams.get('o'), url.pathname, sam);
  assert.equal(own.status, 303);
  assert.equal(own.headers.get('location'), url.pathname);
  assert.match(own.headers.get('set-cookie'), new RegExp(`^__Host-o=${A}\\.`));
  const page = await w.req(url.pathname, { headers: { cookie: own.headers.get('set-cookie').split(';')[0] } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), new RegExp(`name="back" value="/set/${url.pathname.split('.')[1].slice(0, 8)}"`));
});

test('google sign-in fails closed: a denial, an old or missing state, no code, Google down, the wrong issuer or an old token', async () => {
  const KEYS = { CRAMDECK_GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', CRAMDECK_GOOGLE_CLIENT_SECRET: 'sec' };
  const w = await world(KEYS);
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const good = { sub: '42', aud: KEYS.CRAMDECK_GOOGLE_CLIENT_ID, iss: 'accounts.google.com', exp: Math.floor(Date.now() / 1000) + 3600, given_name: 'Sam' };
  let answer = () => Response.json({ id_token: `x.${b64(good)}.y` });
  let calls = 0;
  globalThis.fetch = async (u) => { calls++; return String(u) === 'https://oauth2.googleapis.com/token' ? answer() : new Response('', { status: 500 }); };
  const start = await w.req('/signin/google');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const gs = start.headers.get('set-cookie').split(';')[0];
  const cb = (q, cookie = gs) => w.req(`/signin/google/callback?${q}`, { headers: { cookie } });
  const refused = async (q, cookie) => {
    const r = await cb(q, cookie);
    assert.equal(r.status, 303, q);
    assert.equal(r.headers.get('location'), '/', q);
    assert.ok(!r.headers.getSetCookie().some((c) => /^__Host-o=[^;]/.test(c)), q);
    assert.ok(r.headers.getSetCookie().some((c) => c.startsWith('__Host-gs=;')), q); // the attempt is cleared
  };
  await refused(`error=access_denied&state=${state}&code=abc`);
  await refused(`state=${state}`); // no code
  assert.equal(calls, 0);
  const { googleStart } = await import('../src/cramgoogle.js');
  const { cleanEnv } = await import('../src/crypto.js');
  const late = await googleStart(cleanEnv(w.env), Date.now() - 11 * 60000);
  await refused(`state=${new URL(late.headers.get('location')).searchParams.get('state')}&code=abc`, late.headers.get('set-cookie').split(';')[0]);
  assert.equal(calls, 0);
  answer = () => new Response('down', { status: 500 });
  await refused(`state=${state}&code=abc`);
  answer = () => Response.json({ id_token: 'not a token' });
  await refused(`state=${state}&code=abc`);
  for (const bad of [{ iss: 'https://evil.example' }, { exp: Math.floor(Date.now() / 1000) - 1 }, { sub: '' }]) {
    answer = () => Response.json({ id_token: `x.${b64({ ...good, ...bad })}.y` });
    await refused(`state=${state}&code=abc`);
  }
  assert.equal(w.objects.size, 0);
  // Switched off: the callback refuses even a good answer, and never asks Google.
  const off = await world();
  const before = calls;
  assert.equal((await off.req(`/signin/google/callback?state=${state}&code=abc`, { headers: { cookie: gs } })).headers.get('location'), '/');
  assert.equal(calls, before);
});

test('a Google account answers Dimpy nothing: no cards, exam, own link, line or nudge', async () => {
  const KEYS = { CRAMDECK_GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', CRAMDECK_GOOGLE_CLIENT_SECRET: 'sec' };
  const w = await world(KEYS);
  const id = C;
  const { u } = await w.env.ACCOUNT.get(id).fetch(new Request('https://account/', { method: 'POST', headers: { 'x-uid': id }, body: JSON.stringify({ op: 'google', name: 'Sam' }) })).then((r) => r.json());
  await w.post('/study', { u, act: 'cards_new', v: '', title: 'Bio', text: 'a - b' });
  const setId = JSON.parse(await w.state(id, 'cardss'))[0].id;
  assert.equal(await w.fromDimpy('cards', { uid: id, title: 'x', cards: [{ front: 'a', back: 'b' }] }), null);
  assert.equal(await w.fromDimpy('exam', { uid: id, ref: 'bio', date: '2026-12-08' }), null);
  assert.equal(await w.fromDimpy('own', { uid: id, id: setId }), null);
  assert.deepEqual(await w.fromDimpy('line', { uid: id }), { line: '' });
  assert.deepEqual(await w.fromDimpy('nudge', { uid: id }), { text: null });
  assert.equal(await w.state(id, 'name'), 'Sam');
  assert.equal(JSON.parse(await w.state(id, 'cardss')).length, 1);
});

test('Dimpy cannot wipe a Google account, like every other Dimpy op; a uid that is not a string is refused', async () => {
  const w = await world();
  const id = C;
  await w.env.ACCOUNT.get(id).fetch(new Request('https://account/', { method: 'POST', headers: { 'x-uid': id }, body: JSON.stringify({ op: 'google', name: 'Sam' }) }));
  assert.equal(await w.fromDimpy('wipe', { uid: id }), null);
  assert.equal(await w.state(id, 'kind'), 'google');
  assert.equal(await w.fromDimpy('link', { uid: [A] }), null);
});

test('after a wipe the old study link stays dead, even once Dimpy makes the member a new account', async () => {
  const w = await world();
  const old = await linkOf(w, A);
  await w.post('/study', { u: old, act: 'cards_new', v: '', title: 'Bio', text: 'a - b' });
  assert.deepEqual(await w.fromDimpy('wipe', { uid: A }), { deleted: true });
  assert.deepEqual(await w.fromDimpy('wipe', { uid: A }), { deleted: true }); // twice is fine
  const fresh = await linkOf(w, A);
  assert.notEqual(fresh.split('.')[3], old.split('.')[3]); // a new study key
  assert.equal((await w.req(`/study?u=${encodeURIComponent(old)}`)).status, 404);
  await w.post('/study', { u: old, act: 'cards_new', v: '', title: 'Sneaky', text: 'a - b' });
  const html = await (await w.req('/study', { headers: { cookie: `__Host-o=${fresh}` } })).text();
  assert.match(html, /make your first set/);
  assert.doesNotMatch(html, /Bio|Sneaky/);
});
