// "continue with google" on Cramdeck (Ethan, 2026-11-19: "build the google sign in now"), through the real Worker and
// the account's own object: the state is signed and tied to the browser, the ID token must be for our client, the
// account is made by the Google ID with a first name only (kind 'google'), the cookie signs the browser in, its study
// page asks Dimpy nothing, and a Google account can delete itself (a Dimpy account can't, from here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A } from './fakes.mjs';

const KEYS = { CRAMDECK_GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', CRAMDECK_GOOGLE_CLIENT_SECRET: 'sec' };
const b64 = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const idToken = (c) => `${b64({ alg: 'RS256' })}.${b64(c)}.sig`;

test('continue with google: signed state from this browser, our client only, first name only, sign in, delete', async () => {
  const { req, post, dimpy, objects, state: stateOf, fromDimpy } = await world(KEYS);
  let claims = { sub: '1234567890', aud: KEYS.CRAMDECK_GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', exp: Math.floor(Date.now() / 1000) + 3600, given_name: 'Sam', email: 'sam@example.com' };
  const posted = [];
  globalThis.fetch = async (u, init) => {
    if (String(u) === 'https://oauth2.googleapis.com/token') { posted.push(new URLSearchParams(init.body)); return Response.json({ id_token: idToken(claims), access_token: 'x' }); }
    return new Response('{}', { status: 500 });
  };

  assert.match(await (await req('/')).text(), /href="\/signin\/google"><svg class="g"[^]*?<\/svg>continue with google/);
  const start = await req('/signin/google');
  assert.equal(start.status, 302);
  const go = new URL(start.headers.get('location'));
  assert.equal(go.origin + go.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(go.searchParams.get('client_id'), KEYS.CRAMDECK_GOOGLE_CLIENT_ID);
  assert.equal(go.searchParams.get('redirect_uri'), 'https://cramdeck.example/signin/google/callback');
  assert.equal(go.searchParams.get('scope'), 'openid profile');
  const gs = start.headers.get('set-cookie').split(';')[0];
  assert.match(gs, /^__Host-gs=[0-9a-f]{32}$/);
  const state = go.searchParams.get('state');
  const cb = (s, cookie, code = 'abc') => req(`/signin/google/callback?state=${encodeURIComponent(s)}&code=${code}`, { headers: cookie ? { cookie } : {} });

  // Not from this browser, or a changed state: back to the front page, signed in to nothing.
  for (const r of [await cb(state, null), await cb(state, '__Host-gs=' + 'f'.repeat(32)), await cb(state.replace(/.$/, (c) => (c === '0' ? '1' : '0')), gs)]) {
    assert.equal(r.headers.get('location'), '/');
    assert.ok(!r.headers.getSetCookie().some((c) => c.startsWith('__Host-o=') && !c.startsWith('__Host-o=;')));
  }
  assert.equal(posted.length, 0); // none of those reached Google
  // A token for some other app: refused.
  claims = { ...claims, aud: 'someone-else' };
  assert.equal((await cb(state, gs)).headers.get('location'), '/');
  claims = { ...claims, aud: KEYS.CRAMDECK_GOOGLE_CLIENT_ID };
  assert.equal(objects.size, 0);

  const ok = await cb(state, gs);
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), '/welcome');
  const p = posted.at(-1);
  assert.equal(p.get('client_secret'), 'sec');
  assert.equal(p.get('code'), 'abc');
  assert.equal(p.get('redirect_uri'), 'https://cramdeck.example/signin/google/callback');
  const jar = ok.headers.getSetCookie().find((c) => c.startsWith('__Host-o=')).split(';')[0];
  assert.ok(ok.headers.getSetCookie().some((c) => c.startsWith('__Host-gs=;')));
  const [id] = [...objects.keys()];
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(await stateOf(id, 'kind'), 'google');
  assert.equal(await stateOf(id, 'name'), 'Sam');
  const home = await (await req('/study', { headers: { cookie: jar } })).text();
  assert.match(home, /sam's study sets/);
  assert.match(await (await req('/me', { headers: { cookie: jar } })).text(), /delete my account/);
  assert.equal(dimpy.calls.length, 0); // a Google account's study page asks Dimpy nothing
  // Only the first name was kept: no email anywhere in the account.
  assert.ok(!JSON.stringify(objects.get(id).ctx.storage.sql.exec('SELECT * FROM state').toArray()).includes('sam@example.com'));
  // Signing in again finds the same account; Dimpy can't take it over as one of its members.
  const again = await cb(state, gs);
  assert.equal(again.headers.getSetCookie().find((c) => c.startsWith('__Host-o=')).split(';')[0].split('.')[0], jar.split('.')[0]);
  assert.equal(objects.size, 1);
  assert.equal(await fromDimpy('link', { uid: id, name: 'Eve' }), null);

  // Delete needs the box ticked; then the account and its link are gone.
  const u = decodeURIComponent(jar.slice('__Host-o='.length));
  const del = (fields) => post('/study', { u, act: 'delete_account', ...fields });
  assert.equal((await del({})).headers.get('location'), '/study');
  assert.match(await (await req('/study', { headers: { cookie: jar } })).text(), /sam's study sets/);
  const gone = await del({ sure: 'yes' });
  assert.equal(gone.headers.get('location'), '/');
  assert.match(gone.headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
  assert.equal(await stateOf(id, 'kind'), null);
  assert.equal((await req('/study', { headers: { cookie: jar } })).status, 303);

  // A Dimpy member's account isn't deleted from the study page (they text Dimpy).
  const mu = new URL((await fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  await post('/study', { u: mu, act: 'delete_account', sure: 'yes' });
  assert.equal(await stateOf(A, 'kind'), 'dimpy');
});

test('continue with google is off until both keys are set', async () => {
  const { landingHtml } = await import('../src/landing.js');
  assert.doesNotMatch(landingHtml({}), /continue with google/);
  const { dimpyOnboardingHtml } = await import('../src/landing.js');
  assert.match(dimpyOnboardingHtml('sent', true), /no text\? use google instead[^]*continue with google/);
  assert.doesNotMatch(dimpyOnboardingHtml('sent', false), /google/);
  const { req } = await world({ ...KEYS, CRAMDECK_GOOGLE_CLIENT_SECRET: '' });
  assert.equal((await req('/signin/google')).status, 404);
  assert.doesNotMatch(await (await req('/')).text(), /continue with google/);
});

test('dimpyonboarding shows google when on, and standalone mode goes straight to google', async () => {
  const { req } = await world(KEYS);
  assert.match(await (await req('/dimpyonboarding')).text(), /href="\/signin\/google"[^]*continue with google/);
  const solo = await world({ ...KEYS, DIMPY: undefined });
  const home = await (await solo.req('/')).text();
  assert.match(home, /continue with google/);
  assert.doesNotMatch(home, /log in with dimpy/);
  const login = await solo.req('/dimpyonboarding');
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('location'), '/signin/google');
});
