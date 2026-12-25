// Clerk sign-in on Cramdeck: real RS256 JWT verification via Web Crypto against Clerk's JWKS,
// fail-closed checks (signature, issuer, expiry, nbf, azp, sub, CSRF, body cap, rate limit),
// standalone account lifecycle (create, study, delete, Dimpy cannot touch or wipe), and JWKS key rotation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { world, A, CLERK_KEYS, mockClerkSignIn } from './fakes.mjs';
import { clerkDomain, clearClerkCache } from '../src/cramclerk.js';

const DOMAIN = 'test-app-123.clerk.accounts.dev';
const PK = `pk_test_${Buffer.from(`${DOMAIN}$`).toString('base64')}`;
const KEYS = { CLERK_PUBLISHABLE_KEY: PK };

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uJson = (obj) => b64u(JSON.stringify(obj));

async function makeKeyPair(kid = 'kid-1') {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { ...pub, kid, alg: 'RS256', use: 'sig' } };
}

async function signJwt(privateKey, kid, payload, alg = 'RS256') {
  const head = b64uJson({ alg, typ: 'JWT', kid });
  const body = b64uJson(payload);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

const jsonPost = (w, path, body, headers = {}) => w.req(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('clerkDomain validates publishable keys and rejects malformed or injected hosts', () => {
  assert.equal(clerkDomain(PK), DOMAIN);
  assert.equal(clerkDomain(`pk_live_${Buffer.from('clerk.cramdeck.fyi$').toString('base64')}`), 'clerk.cramdeck.fyi');
  assert.equal(clerkDomain(''), '');
  assert.equal(clerkDomain('sk_test_abc'), '');
  assert.equal(clerkDomain(`pk_test_${Buffer.from('bad host; script-src *$').toString('base64')}`), '');
  assert.equal(clerkDomain(`pk_test_${Buffer.from('nodollar.clerk.dev').toString('base64')}`), '');
});

test('expired study links tell Clerk users to sign in again', async () => {
  const w = await world(KEYS);
  const responses = [await w.req('/study?u=expired'), await w.post('/signin', { u: 'expired' }), await w.post('/study', { u: 'expired', act: 'cards_new' })];
  for (const response of responses) {
    const html = await response.text();
    assert.match(html, /Sign in again to open your sets/);
    assert.doesNotMatch(html, /Text Dimpy/);
  }
});

test('the sign-in CSP and scripts follow a production publishable key', async () => {
  const domain = 'clerk.cramdeck.fyi';
  const w = await world({ CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from(`${domain}$`).toString('base64')}` });
  const response = await w.req('/signin/clerk');
  const csp = response.headers.get('content-security-policy');
  for (const directive of ['script-src', 'connect-src', 'frame-src']) {
    assert.match(csp.split('; ').find((part) => part.startsWith(`${directive} `)), /https:\/\/clerk\.cramdeck\.fyi(?: |$)/);
  }
  const html = await response.text();
  assert.match(html, /https:\/\/clerk\.cramdeck\.fyi\/npm\/@clerk\/clerk-js@6\/dist\/clerk\.browser\.js/);
  assert.doesNotMatch(csp, /clerk\.accounts\.dev/);
});

test('switching Clerk accounts completes the new sign-in', async () => {
  const w = await world(KEYS);
  const html = await (await w.req('/signin/clerk')).text();
  const script = html.match(/<script nonce="[^"]+">([^]*?)<\/script>/)[1];
  const elements = Object.fromEntries(['clerkMount', 'clkReady', 'clkWho', 'clkErr', 'clkGo', 'clkSwitch', 'clkLoad'].map((id) => [id, { hidden: false, disabled: false, remove() {} }]));
  let onLoad, listener, posted = 0, mounted = 0;
  const clerk = { isSignedIn: true, session: { getToken: async () => 'new-token' }, user: { firstName: 'Maya' }, load: async () => {}, addListener: (fn) => { listener = fn; fn({ session: clerk.session }); }, signOut: async () => {}, mountSignIn: () => { mounted++; } };
  const window = { Clerk: clerk, addEventListener: (_, fn) => { onLoad = fn; } };
  const location = { replace: () => {} };
  vm.runInNewContext(script, { window, document: { getElementById: (id) => elements[id] }, location, fetch: async () => { posted++; return { ok: true, json: async () => ({ ok: true }) }; } });
  await onLoad();
  assert.equal(posted, 0);
  await elements.clkSwitch.onclick();
  assert.equal(mounted, 1);
  listener({ session: clerk.session });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(posted, 1);
});

test('coming back from Google signed in goes to the sets with no click, as a new account too', async () => {
  const w = await world(KEYS);
  const html = await (await w.req('/signin/clerk')).text();
  const script = html.match(/<script nonce="[^"]+">([^]*?)<\/script>/)[1];
  const elements = Object.fromEntries(['clerkMount', 'clkReady', 'clkWho', 'clkErr', 'clkGo', 'clkSwitch', 'clkLoad'].map((id) => [id, { hidden: false, disabled: false, remove() {} }]));
  const kept = new Map(), sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  let onLoad, opts, loaded, went = '';
  const clerk = { isSignedIn: false, session: null, user: null, load: async (o) => { loaded = o; }, addListener: () => {}, mountSignIn: (_, o) => { opts = o; }, signOut: async () => {} };
  const run = () => vm.runInNewContext(script, { window: { Clerk: clerk, addEventListener: (_, fn) => { onLoad = fn; } }, document: { getElementById: (id) => elements[id] }, location: { replace: (to) => { went = to; } }, sessionStorage, fetch: async () => ({ ok: true, json: async () => ({ ok: true, to: '/study' }) }) });
  run();
  await onLoad();
  // "already have an account? sign in" stays here: Clerk's hosted page would leave them signed out of Cramdeck.
  assert.equal(loaded.signInUrl, '/signin/clerk');
  assert.equal(loaded.signUpUrl, '/signin/clerk');
  assert.equal(opts.signUpForceRedirectUrl, '/signin/clerk');
  assert.equal(opts.signUpFallbackRedirectUrl, '/signin/clerk');
  Object.assign(clerk, { isSignedIn: true, session: { getToken: async () => 't' }, user: { firstName: 'Maya' } });
  run();
  await onLoad();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(went, '/study');
  assert.equal(kept.size, 0);
});

test('clerk sign-in: RS256 JWKS verify, account lifecycle, Dimpy isolation, and delete', async () => {
  clearClerkCache();
  const { privateKey, jwk } = await makeKeyPair('k1');
  const w = await world(KEYS);
  let jwksFetches = 0;
  globalThis.fetch = async (u) => {
    if (String(u) === `https://${DOMAIN}/.well-known/jwks.json`) { jwksFetches++; return Response.json({ keys: [jwk] }); }
    return new Response('', { status: 500 });
  };

  // Landing leads with "make a set" and links a plain "sign up free" (no Google logo, no Dimpy login); /dimpyonboarding redirects to /signin/clerk.
  const land = await (await w.req('/')).text();
  assert.match(land, /<a class="btn dark" href="\/new">make a set<\/a>[^]*<a href="\/signin\/clerk">sign up free<\/a>/);
  assert.doesNotMatch(land, /log in with dimpy|class="g"/);
  assert.equal((await w.req('/dimpyonboarding')).headers.get('location'), '/signin/clerk');
  const page = await w.req('/signin/clerk');
  assert.equal(page.status, 200);
  const csp = page.headers.get('content-security-policy');
  assert.match(csp, new RegExp(`https://${DOMAIN.replace(/\./g, '\\.')}`));
  const html = await page.text();
  assert.doesNotMatch(html, /log in with dimpy/);
  assert.match(html, new RegExp(`data-clerk-publishable-key="${PK.replace(/[+/$]/g, '\\$&')}"`));

  const now = Math.floor(Date.now() / 1000);
  const token = await signJwt(privateKey, 'k1', { sub: 'user_2abcXYZ', iss: `https://${DOMAIN}`, exp: now + 300, nbf: now - 5, azp: 'https://cramdeck.example' });
  const cb = await jsonPost(w, '/signin/clerk/callback', { token, name: 'Maya\u202E' });
  assert.equal(cb.status, 200);
  assert.deepEqual(await cb.json(), { ok: true, to: '/welcome' });
  assert.equal(jwksFetches, 1);

  const jar = cb.headers.getSetCookie().find((c) => c.startsWith('__Host-o=')).split(';')[0];
  const [id] = [...w.objects.keys()];
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(await w.state(id, 'kind'), 'clerk');
  assert.equal(await w.state(id, 'name'), 'Maya'); // bidi stripped

  // Signed-in Clerk user visits /study, /me, and /signin/clerk (redirects straight to /study).
  assert.match(await (await w.req('/study', { headers: { cookie: jar } })).text(), /maya's study sets/);
  assert.match(await (await w.req('/me', { headers: { cookie: jar } })).text(), /delete my account/);
  assert.equal((await w.req('/signin/clerk', { headers: { cookie: jar } })).headers.get('location'), '/study');
  assert.equal(w.dimpy.calls.length, 0);

  // Clerk accounts use the same community and crew routes as other accounts.
  const u = decodeURIComponent(jar.slice('__Host-o='.length));
  const form = (path, fields) => w.post(path, fields, jar);
  await form('/study', { u, act: 'cards_new', title: 'Cells', cards: JSON.stringify([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }]) });
  const set = JSON.parse(await w.state(id, 'cardss'))[0].id;
  await form('/study', { u, act: 'publish', v: set, subject: 'Biology' });
  const deck = w.env.INDEX.db.prepare('SELECT id FROM library').get().id;
  assert.match(await (await w.req('/community?q=biology')).text(), /Cells/);
  assert.equal((await w.req(`/community/study.${deck}`)).status, 200);
  assert.equal((await form(`/community/${deck}/save`, {})).headers.get('location'), '/study');
  const crew = (await form('/crews', { act: 'make', name: 'Biology' })).headers.get('location').split('?')[0];
  await form(crew, { act: 'add_deck', set });
  assert.equal(w.env.INDEX.db.prepare('SELECT count(*) AS n FROM crew_decks').get().n, 1);

  // Dimpy cannot take over, read, or wipe a Clerk account.
  assert.equal(await w.fromDimpy('link', { uid: id, name: 'Eve' }), null);
  assert.equal(await w.fromDimpy('wipe', { uid: id }), null);
  assert.equal(await w.state(id, 'kind'), 'clerk');

  // Signing in again hits the same account and reuses cached JWKS.
  const again = await jsonPost(w, '/signin/clerk/callback', { token, name: 'Maya' });
  assert.equal(again.status, 200);
  assert.equal(jwksFetches, 1);
  assert.equal(w.objects.size, 1);

  // Clerk account can delete itself from /me.
  const del = await w.post('/study', { u, act: 'delete_account', sure: 'yes' });
  assert.equal(del.headers.get('location'), '/signin/clerk'); // where Clerk's own login is deleted too
  assert.equal(await w.state(id, 'kind'), null);
  assert.equal(w.env.INDEX.db.prepare('SELECT count(*) AS n FROM library').get().n, 0);
  assert.equal(w.env.INDEX.db.prepare('SELECT count(*) AS n FROM crews').get().n, 0);
});

test('clerk sign-in fails closed on bad tokens, wrong origin, oversized body, rate limit, and rotates JWKS', async () => {
  clearClerkCache();
  const k1 = await makeKeyPair('k1');
  const k2 = await makeKeyPair('k2');
  let activeKeys = [k1.jwk];
  const w = await world(KEYS);
  globalThis.fetch = async (u) => (String(u) === `https://${DOMAIN}/.well-known/jwks.json` ? Response.json({ keys: activeKeys }) : new Response('', { status: 500 }));

  const now = Math.floor(Date.now() / 1000);
  const valid = await signJwt(k1.privateKey, 'k1', { sub: 'user_ok1', iss: `https://${DOMAIN}`, exp: now + 300, azp: 'https://cramdeck.example' });
  const tampered = valid.slice(0, -4) + (valid.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  const wrongIss = await signJwt(k1.privateKey, 'k1', { sub: 'user_ok1', iss: 'https://evil.clerk.accounts.dev', exp: now + 300 });
  const expired = await signJwt(k1.privateKey, 'k1', { sub: 'user_ok1', iss: `https://${DOMAIN}`, exp: now - 10 });
  const futureNbf = await signJwt(k1.privateKey, 'k1', { sub: 'user_ok1', iss: `https://${DOMAIN}`, exp: now + 300, nbf: now + 60 });
  const wrongAzp = await signJwt(k1.privateKey, 'k1', { sub: 'user_ok1', iss: `https://${DOMAIN}`, exp: now + 300, azp: 'https://other.example' });
  const badSub = await signJwt(k1.privateKey, 'k1', { sub: A, iss: `https://${DOMAIN}`, exp: now + 300 });
  const algNone = await signJwt(k1.privateKey, 'k1', { sub: 'user_ok1', iss: `https://${DOMAIN}`, exp: now + 300 }, 'none');

  for (const tok of [tampered, wrongIss, expired, futureNbf, wrongAzp, badSub, algNone, 'not-a-jwt', '']) {
    const r = await jsonPost(w, '/signin/clerk/callback', { token: tok, name: 'Bad' });
    assert.equal(r.status, 401);
  }
  assert.equal(w.objects.size, 0);

  // Cross-site POST refused, oversized body 413.
  assert.equal((await jsonPost(w, '/signin/clerk/callback', { token: valid }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await jsonPost(w, '/signin/clerk/callback', 'x'.repeat(20000))).status, 413);

  // Key rotation: k1 cached, then server rotates to k2; unknown kid triggers one refetch and succeeds.
  assert.equal((await jsonPost(w, '/signin/clerk/callback', { token: valid, name: 'One' })).status, 200);
  activeKeys = [k2.jwk];
  const rotated = await signJwt(k2.privateKey, 'k2', { sub: 'user_ok2', iss: `https://${DOMAIN}`, exp: now + 300 });
  assert.equal((await jsonPost(w, '/signin/clerk/callback', { token: rotated, name: 'Two' })).status, 200);

  // Rate limit returns 429 with retry-after.
  const limited = await world({ ...KEYS, SIGNIN_LIMIT: { limit: async () => ({ success: false }) } });
  const rl = await jsonPost(limited, '/signin/clerk/callback', { token: valid }, { 'cf-connecting-ip': '203.0.113.9' });
  assert.equal(rl.status, 429);
  assert.equal(rl.headers.get('retry-after'), '60');

  // Off when CLERK_PUBLISHABLE_KEY is unset; standalone mode redirects /dimpyonboarding to /signin/clerk.
  const off = await world();
  assert.equal((await off.req('/signin/clerk')).status, 404);
  const solo = await world({ ...KEYS, DIMPY: undefined });
  assert.doesNotMatch(await (await solo.req('/')).text(), /log in with dimpy/);
  assert.equal((await solo.req('/dimpyonboarding')).headers.get('location'), '/signin/clerk');
});

test('logging out and deleting go through the Clerk page, which ends Clerk\'s session too', async () => {
  const w = await world({ ...CLERK_KEYS });
  const rae = await mockClerkSignIn(w, 'user_rae', 'Rae');
  const post = (path, body, cookie) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', cookie }, body: new URLSearchParams(body).toString() });
  const out = await post('/logout', {}, `__Host-o=${rae.u}`);
  assert.equal(out.headers.get('location'), '/signin/clerk');
  assert.match(out.headers.getSetCookie().join(), /__Host-clerk=out;/);
  const page = await w.req('/signin/clerk', { headers: { cookie: '__Host-clerk=out' } });
  assert.match(await page.text(), /const END=\{"out":1\};/);
  assert.match(page.headers.get('set-cookie'), /__Host-clerk=; .*Max-Age=0/);
  assert.match(await (await w.req('/signin/clerk')).text(), /const END=null;/);

  const again = await mockClerkSignIn(w, 'user_rae', 'Rae');
  const gone = await post('/study', { u: again.u, act: 'delete_account', sure: 'yes' }, `__Host-o=${again.u}`);
  assert.equal(gone.headers.get('location'), '/signin/clerk');
  const uid = gone.headers.getSetCookie().join().match(/__Host-clerk=del\.([0-9a-f]{32});/)[1];
  assert.equal(uid, again.u.split('.')[0]);
  const whose = async (token, id) => (await (await w.req('/signin/clerk/whose', { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ token, uid: id }) })).json()).ok;
  assert.equal(await whose('not a token', uid), false);
});

test('the sign-in page says why to sign up, and names the deck they came to save', async () => {
  const w = await world({ ...CLERK_KEYS });
  const page = async (cookie) => (await w.req('/signin/clerk', { headers: cookie ? { cookie } : {} })).text();
  const line = '<p class="sub">free. no ads. no trackers.</p>';
  const plain = await page();
  assert.ok(plain.includes(`<h1>sign in or sign up</h1>${line}`));
  const deck = await page('__Host-keep=0123456789ab');
  assert.ok(deck.includes(`<h1>sign in or sign up to save this deck</h1>${line}`));
  assert.doesNotMatch(deck, /0123456789ab/);
  assert.ok((await page('__Host-keep=<b>x</b>')).includes('<h1>sign in or sign up</h1>'));
  // Logging out or deleting shows neither, even with a deck waiting.
  for (const end of ['out', `del.${'a'.repeat(32)}`]) assert.doesNotMatch(await page(`__Host-clerk=${end}; __Host-keep=0123456789ab`), /no trackers|save this deck/);
});

test('a Clerk session that still owes a step is not signed in', async () => {
  const w = await world({ ...CLERK_KEYS });
  await assert.rejects(() => mockClerkSignIn(w, 'user_pat', 'Pat', { sts: 'pending' }), /401/);
});

test('signed out, /study goes to sign-in without looping, and an ended link offers a sign-in button', async () => {
  const w = await world(CLERK_KEYS);
  const at = async (path, cookie) => w.req(path, cookie ? { headers: { cookie } } : {});
  // No cookie, no link: to sign-in, which shows its form and does not send them back.
  for (const path of ['/study', '/study?why=saved']) {
    const r = await at(path);
    assert.equal(r.status, 303, path);
    assert.equal(r.headers.get('location'), '/signin/clerk', path);
    assert.equal(r.headers.get('set-cookie'), null, path);
  }
  assert.equal((await at('/signin/clerk')).status, 200);
  // A cookie that no longer works is cleared on the way; the sign-in page renders even if it is still sent.
  for (const stale of ['__Host-o=user-x.1.aa.bb', '__Host-o=junk']) {
    const r = await at('/study', stale);
    assert.equal(r.headers.get('location'), '/signin/clerk');
    assert.match(r.headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
    assert.equal((await at('/signin/clerk', stale)).status, 200);
  }
  // A link that ended is still said to have ended, with a button to sign in.
  for (const r of [await at('/study?u=expired'), await w.post('/signin', { u: 'expired' }), await w.post('/study', { u: 'expired', act: 'cards_new' })]) {
    assert.equal(r.status, 404);
    const html = await r.text();
    assert.match(html, /Link expired/);
    assert.match(html, /<a class="go" href="\/signin\/clerk">sign in<\/a><a class="b2" href="\/">back to cramdeck<\/a>/);
  }
  // A POST with no token is as before: not a redirect. Signed in, an ended link leads to the sets.
  assert.equal((await w.post('/study', { act: 'cards_new' })).status, 404);
  const { u } = await mockClerkSignIn(w, 'user_maya', 'Maya');
  assert.equal((await at('/study', `__Host-o=${u}`)).status, 200);
  assert.match(await (await at('/study?u=expired', `__Host-o=${u}`)).text(), /href="\/study">go to your sets<\/a>/);
  // The installed app opens /study, so it gets the same redirect; the service worker keeps only pages that loaded.
  assert.equal((await (await at('/study.webmanifest')).json()).start_url, '/study');
  assert.match(await (await at('/sw.js')).text(), /if\(r\.ok\)/);
});

test('without Clerk, a signed-out /study and an ended link are as they were', async () => {
  const w = await world();
  const r = await w.req('/study');
  assert.equal(r.status, 404);
  const html = await r.text();
  assert.match(html, /Link expired/);
  assert.match(html, /<a class="go" href="\/">back to cramdeck<\/a>/);
  assert.doesNotMatch(html, /signin\/clerk/);
});
