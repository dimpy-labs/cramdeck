// "make a set without signing up" (Ethan, 2026-12-22: "yup start building it"): /new makes a set kept in the browser and
// /new/<id> studies it. What the browser does with it is in scripts/smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, CLERK_KEYS, mockClerkSignIn } from './fakes.mjs';
import { vendorAsset } from '../src/vendor.js';

const ID = 'abcdef012345';

test('a visitor gets the editor at /new: found by search, nothing posted, nothing that needs an account', async () => {
  const { req } = await world();
  const r = await req('/new'), h = await r.text();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-robots-tag'), null);
  assert.equal(r.headers.get('set-cookie'), null);
  assert.match(r.headers.get('content-security-policy'), /script-src 'nonce-[^']+' 'self' 'wasm-unsafe-eval'/);
  assert.doesNotMatch(h, /noindex|method="post"|href="\/connect"/);
  assert.match(h, /<link rel="canonical" href="https:\/\/cramdeck\.example\/new">/);
  assert.match(await (await req('/sitemap.xml')).text(), /<loc>https:\/\/cramdeck\.example\/new<\/loc>/);
});

test('/new/<id> is an empty page the browser fills: no cards from the server, not indexed, 12 hex only', async () => {
  const { req } = await world();
  const r = await req(`/new/${ID}`), h = await r.text();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.match(r.headers.get('content-security-policy'), /script-src 'nonce-[^']+' 'self';/);
  assert.match(h, new RegExp(`D=deviceDeck\\("${ID}"\\)`));
  assert.match(h, /this set is only in this browser/);
  for (const p of ['/new/xyz', `/new/${ID}0`, '/new/ABCDEF012345']) assert.equal((await req(p)).status, 404, p);
});

test('signed in, /new is the account editor and a kept set goes to the sets page, which merges it', async () => {
  const w = await world({ ...CLERK_KEYS });
  const { u } = await mockClerkSignIn(w, 'user_gia', 'Gia');
  const to = async (p) => (await w.req(p, { headers: { cookie: `__Host-o=${u}` } })).headers.get('location');
  assert.equal(await to('/new'), '/study/new');
  assert.equal(await to('/new?upload=1'), '/study/new?upload=1');
  assert.equal(await to(`/new?edit=${ID}`), '/study');
  assert.equal(await to(`/new/${ID}`), '/study');
});

test('KaTeX for the browser is served only when it matches the pinned release', async () => {
  const real = globalThis.fetch, err = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => new Response('changed');
    for (const f of ['katex.mjs', 'contrib/mhchem.mjs']) assert.equal((await vendorAsset(f)).status, 502);
  } finally { globalThis.fetch = real; console.error = err; }
});
