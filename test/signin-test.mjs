// The sign in confirm (PR2 N1, login CSRF): a texted link with a token (?u= on a study page, ?o= on a set's own link)
// never sets the cookie on a GET. It shows "Sign in as Y?" (or "Switch to Y?" when another account is signed in here),
// and only its same-site POST to /signin sets the cookie and goes to the clean address. Through the real Worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B, signIn } from './fakes.mjs';

const linkOf = async (w, uid = A, name = 'Rae') => new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');
const COOKIE = (u) => `__Host-o=${u}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`;
const TOKEN = /[?&][ou]=/;
const hidden = (name, v) => new RegExp(`<input type="hidden" name="${name}" value="${v.replace(/[.?]/g, '\\$&')}">`);
const crossSite = [{ origin: 'https://evil.example' }, { 'sec-fetch-site': 'cross-site' }, { origin: 'null' }, { 'sec-fetch-site': 'same-site', origin: 'https://cramdeck.example' }];
const postFrom = (w, headers, f) => w.req('/signin', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(f) });

test('?u= on a study page sets no cookie: the confirm, then its POST signs in at the clean address', async () => {
  const w = await world();
  const u = await linkOf(w);
  for (const p of ['/study', '/me', '/study/new?paste=1']) {
    const r = await w.req(`${p}${p.includes('?') ? '&' : '?'}u=${encodeURIComponent(u)}`);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers.get('set-cookie'), null, p);
    assert.equal(r.headers.get('referrer-policy'), 'same-origin', p);
    assert.match(r.headers.get('content-security-policy'), /form-action 'self'/, p);
    assert.equal(r.headers.get('cache-control'), 'no-store', p);
    const html = await r.text();
    assert.match(html, /<h1>Sign in as Rae\?<\/h1>/, p);
    assert.match(html, /<form method="post" action="\/signin">/, p);
    assert.match(html, hidden('u', u), p);
    assert.match(html, hidden('to', p), p);
    assert.match(html, /<button class="go" type="submit">sign in<\/button>/, p);
    assert.match(html, /<a class="b2" href="\/">back to cramdeck<\/a>/, p);
    assert.doesNotMatch(html, /<script/, p);
    const s = await signIn(w, u, p);
    assert.equal(s.status, 303, p);
    assert.equal(s.headers.get('location'), p);
    assert.doesNotMatch(s.headers.get('location'), TOKEN, p);
    assert.equal(s.headers.get('set-cookie'), COOKIE(u), p);
  }
  const bad = await w.req('/study?u=x');
  assert.equal(bad.status, 404);
  assert.equal(bad.headers.get('set-cookie'), null);
});

test('/signin from another site is refused before anything is read, and sets no cookie', async () => {
  const w = await world();
  const u = await linkOf(w);
  for (const headers of crossSite) {
    const r = await postFrom(w, headers, { u, to: '/study' });
    assert.equal(r.status, 403, JSON.stringify(headers));
    assert.equal(r.headers.get('set-cookie'), null, JSON.stringify(headers));
  }
  // Same site by Sec-Fetch-Site (a real browser on this page) works.
  const ok = await postFrom(w, { 'sec-fetch-site': 'same-origin' }, { u, to: '/me' });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('set-cookie'), COOKIE(u));
});

test('already signed in to this account: no confirm and no new cookie, with the same token or a fresh one', async () => {
  const w = await world();
  const u = await linkOf(w);
  const jar = `__Host-o=${u}`;
  const fresh = await linkOf(w);
  for (const t of [u, fresh]) {
    const r = await w.req(`/me?u=${encodeURIComponent(t)}`, { headers: { cookie: jar } });
    assert.equal(r.status, 303);
    assert.equal(r.headers.get('location'), '/me');
    assert.equal(r.headers.get('set-cookie'), null);
  }
});

test('another account signed in here: "switch", which keeps their cookie until they confirm', async () => {
  const w = await world();
  const rae = await linkOf(w), sam = await linkOf(w, B, 'Sam');
  await w.req('/study', { headers: { cookie: `__Host-o=${sam}` } }); // Sam's profile is made with the first sets page
  const r = await w.req(`/study?u=${encodeURIComponent(rae)}`, { headers: { cookie: `__Host-o=${sam}` } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('set-cookie'), null);
  const html = await r.text();
  assert.match(html, /<h1>Switch to Rae\?<\/h1>/);
  assert.match(html, /You are signed in as Sam\. This link is for Rae\. if you did not just ask dimpy or google for this link, tap back\./);
  // Staying is the main button and comes first; switching is the second pill (P3-L2).
  assert.match(html, /<div class="acts"><a class="go" href="\/study">stay as Sam<\/a><form method="post" action="\/signin">/);
  assert.match(html, /<button class="b2" type="submit">switch<\/button>/);
  assert.equal((await w.req('/study', { headers: { cookie: `__Host-o=${sam}` } })).status, 200);
  const s = await signIn(w, rae, '/study', `__Host-o=${sam}`);
  assert.equal(s.status, 303);
  assert.equal(s.headers.get('set-cookie'), COOKIE(rae));
});

test('?o= on a set link: the confirm, cross-site refused, same account skips, another account switches', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }], name: 'Rae' });
  const url = new URL(made.url), o = url.searchParams.get('o');
  const c = await w.req(url.pathname + url.search);
  assert.equal(c.status, 200);
  assert.equal(c.headers.get('set-cookie'), null);
  assert.equal(c.headers.get('referrer-policy'), 'same-origin');
  const html = await c.text();
  assert.match(html, /Sign in as Rae\?/);
  assert.match(html, hidden('to', url.pathname));
  for (const headers of crossSite) assert.equal((await postFrom(w, headers, { u: o, to: url.pathname })).status, 403);
  const s = await signIn(w, o, url.pathname);
  assert.equal(s.status, 303);
  assert.equal(s.headers.get('location'), url.pathname);
  assert.equal(s.headers.get('set-cookie'), COOKIE(o));
  const same = await w.req(url.pathname + url.search, { headers: { cookie: `__Host-o=${o}` } });
  assert.equal(same.status, 303);
  assert.equal(same.headers.get('location'), url.pathname);
  assert.equal(same.headers.get('set-cookie'), null);
  const sam = await linkOf(w, B, 'Sam');
  const sw = await w.req(url.pathname + url.search, { headers: { cookie: `__Host-o=${sam}` } });
  assert.equal(sw.status, 200);
  assert.equal(sw.headers.get('set-cookie'), null);
  assert.match(await sw.text(), /Switch to Rae\?/);
});

test('names on the confirm are escaped', async () => {
  const w = await world();
  const u = await linkOf(w, 'c'.repeat(32), '<b>"x');
  const html = await (await w.req(`/study?u=${encodeURIComponent(u)}`)).text();
  assert.match(html, /Sign in as &lt;b&gt;&quot;x\?/);
  assert.doesNotMatch(html, /<b>"x/);
});

test('/signin sends only to a clean Cramdeck page, and a bad token signs nobody in', async () => {
  const w = await world();
  const u = await linkOf(w);
  for (const to of ['https://evil.example', '//evil.example', '/logout', '/study?u=x', '/cards/abc?o=x', '/study?m=1&u=x', '', '/crews', '/study\n']) {
    const r = await signIn(w, u, to);
    assert.equal(r.status, 303, to);
    assert.equal(r.headers.get('location'), '/study', to);
  }
  for (const to of ['/study/new?paste=1', '/cards/ab.cd?m=learn', `/study/edit/${'f'.repeat(24)}`]) assert.equal((await signIn(w, u, to)).headers.get('location'), to);
  for (const bad of ['x', '', u.replace(A, B)]) {
    const r = await signIn(w, bad);
    assert.equal(r.status, 404, bad);
    assert.equal(r.headers.get('set-cookie'), null, bad);
    assert.match(await r.text(), /Link expired/);
  }
  // A token from before a log out signs nobody in.
  await w.post('/logout', {}, `__Host-o=${u}`);
  const old = await signIn(w, u);
  assert.equal(old.status, 404);
  assert.equal(old.headers.get('set-cookie'), null);
});

test('the service worker never keeps an address with a token', async () => {
  const w = await world();
  const sw = await (await w.req('/sw.js')).text();
  assert.match(sw, /const mine=\(u\)=>u\.origin===location\.origin&&!u\.searchParams\.has\('u'\)&&!u\.searchParams\.has\('o'\)&&/);
});
