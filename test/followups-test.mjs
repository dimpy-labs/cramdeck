// The PR 3 follow ups. P3-L1: log out wipes this browser only after the server says it went through. P3-L3: a new
// cache name, and older caches are deleted. P3-L2: the sign in and switch confirm (cleaned names, a tap back line,
// "stay" as the main button on a switch). /signin: a small body cap and a rate limit that fails open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { HOLD_JS, LOGOUT_JS } from '../src/frame.js';
import { cleanName } from '../src/library.js';
import { world, A, B, signIn } from './fakes.mjs';

const linkOf = async (w, uid = A, name = 'Rae') => new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');
const tick = () => new Promise((r) => setTimeout(r, 10));
const ch = (n) => String.fromCharCode(n);
const BACK = 'if you did not just ask dimpy or google for this link, tap back.';

// HOLD_JS and LOGOUT_JS run on their own, with a fake page: fetch answers with `answer`, a document that records what
// is written and which listeners are on it, localStorage and Cache Storage with something in them, and a toast.
function page(answer) {
  const m = new Map([['cd-who', 'A'], ['dimpy-cards-x', '{}']]), cs = new Set(['dimpy-study-v2']);
  const seen = { fetch: [], written: '', opened: 0, toast: [], to: null, listeners: [] };
  const document = {
    addEventListener: (type, fn) => { if (type === 'submit') seen.listeners.push(fn); },
    open: () => { seen.opened++; seen.listeners = []; }, write: (h) => { seen.written += h; }, close() {},
  };
  const ctx = vm.createContext({
    document,
    fetch: async (url, init) => { seen.fetch.push({ url, ...init }); if (answer instanceof Error) throw answer; return answer; },
    // (answer is read at each call, so a test can change it between submits)
    location: { replace: (to) => { seen.to = to; } },
    localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() },
    sessionStorage: { clear() {} },
    caches: { keys: async () => [...cs], delete: async (k) => cs.delete(k) },
    toast: (t) => seen.toast.push(t),
  });
  vm.runInContext(`${HOLD_JS}\n${LOGOUT_JS}`, ctx);
  const submit = async (form) => {
    const e = { target: form, prevented: false, preventDefault() { this.prevented = true; } };
    seen.listeners.at(-1)(e);
    await tick();
    return e;
  };
  return { m, cs, seen, submit, answer: (a) => { answer = a; } };
}
const logoutForm = { matches: (s) => s === 'form[action="/logout"]', querySelector: () => null };
const deleteForm = { matches: () => false, querySelector: (s) => (s === '[name=act][value=delete_account]' ? {} : null) };
const html503 = () => new Response('<!doctype html><h1>Log out did not finish</h1><form method="post" action="/logout"></form>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });

test('P3-L1: log out wipes this browser only after the redirect, then goes to the front page', async () => {
  const p = page({ type: 'opaqueredirect', status: 0, headers: new Headers() });
  const e = await p.submit(logoutForm);
  assert.equal(e.prevented, true);
  assert.equal(p.seen.fetch.length, 1);
  assert.deepEqual([p.seen.fetch[0].url, p.seen.fetch[0].method, p.seen.fetch[0].redirect], ['/logout', 'POST', 'manual']);
  assert.equal(p.m.size, 0);
  assert.equal(p.cs.size, 0);
  assert.equal(p.seen.to, '/');
});

test('P3-L1: a 503 "did not finish" keeps everything, shows the retry page, and its retry form takes the same path', async () => {
  const p = page(html503());
  await p.submit(logoutForm);
  assert.equal(p.m.size, 2);
  assert.equal(p.cs.size, 1);
  assert.equal(p.seen.to, null);
  assert.equal(p.seen.opened, 1);
  assert.match(p.seen.written, /Log out did not finish/);
  assert.equal(p.seen.listeners.length, 1); // attached again after document.open() dropped it
  // Try again while it still fails: kept again. Then with the account working: wiped, to the front page.
  p.answer(html503());
  await p.submit(logoutForm);
  assert.equal(p.m.size, 2);
  assert.equal(p.seen.opened, 2);
  p.answer({ type: 'opaqueredirect', status: 0, headers: new Headers() });
  await p.submit(logoutForm);
  assert.equal(p.m.size, 0);
  assert.equal(p.cs.size, 0);
  assert.equal(p.seen.to, '/');
});

test('P3-L1: a network error, a 403 or the "paused" 503 keeps everything and says so', async () => {
  for (const answer of [new TypeError('offline'), new Response('Not allowed', { status: 403 }), new Response('paused', { status: 503, headers: { 'content-type': 'text/plain' } })]) {
    const p = page(answer);
    await p.submit(logoutForm);
    assert.equal(p.m.size, 2, String(answer));
    assert.equal(p.cs.size, 1, String(answer));
    assert.equal(p.seen.to, null);
    assert.equal(p.seen.opened, 0);
    assert.deepEqual(p.seen.toast, ['log out did not finish. you are still signed in. try again.']);
  }
});

test('P3-L1: "delete my account" still wipes as its form is sent; other forms are left alone', async () => {
  const p = page(null);
  const e = await p.submit(deleteForm);
  assert.equal(e.prevented, false);
  assert.equal(p.m.size, 0);
  assert.equal(p.cs.size, 0);
  const q = page(null);
  await q.submit({ matches: () => false, querySelector: () => null });
  assert.equal(q.m.size, 2);
  assert.equal(q.seen.fetch.length, 0);
});

test('P3-L1 and P3-L3: the service worker stays out of a log out, and drops older caches', async () => {
  const w = await world();
  const sw = await (await w.req('/sw.js')).text();
  assert.match(sw, /const C='dimpy-study-v2'/);
  assert.doesNotMatch(sw, /dimpy-study-v1/);
  assert.match(sw, /addEventListener\('activate',\(e\)=>e\.waitUntil\(caches\.keys\(\)\.then\(\(k\)=>Promise\.all\(k\.filter\(\(x\)=>x!==C\)\.map\(\(x\)=>caches\.delete\(x\)\)\)\)\.then\(\(\)=>self\.clients\.claim\(\)\)\)\)/);
  // A POST (log out included) is never touched, so a log out that did not finish keeps the copy; the page wipes it.
  assert.doesNotMatch(sw, /\/logout|caches\.delete\(C\)/);
  assert.match(sw, /addEventListener\('fetch',\(e\)=>\{const u=new URL\(e\.request\.url\);if\(e\.request\.method!=='GET'\|\|!mine\(u\)\)return;/);
  // The page that logs out carries the new script, and the no script form is unchanged.
  const u = await linkOf(w);
  const me = await (await w.req('/me', { headers: { cookie: `__Host-o=${u}` } })).text();
  assert.match(me, /redirect:'manual'/);
  assert.match(me, /<form method="post" action="\/logout"/);
});

test('P3-L2: cleanName drops control and bidi characters and keeps 30 code points', () => {
  const bad = [0x0000, 0x0007, 0x001f, 0x007f, 0x0085, 0x009f, 0x200b, 0x200e, 0x200f, 0x202a, 0x202e, 0x2066, 0x2069, 0xfeff];
  assert.equal(cleanName(`R${bad.map(ch).join('')}ae`), 'Rae');
  assert.equal(cleanName(`  Rae \t\n Lee  `), 'Rae Lee');
  assert.equal(cleanName('x'.repeat(40)), 'x'.repeat(30));
  const emoji = String.fromCodePoint(0x1f600);
  assert.equal(cleanName(emoji.repeat(31)), emoji.repeat(30)); // no half of a pair
  assert.equal(cleanName(`${ch(0x202e)}${ch(0x200b)}`), '');
  assert.equal(cleanName(null), '');
});

test('P3-L2: the confirm, the switch page and /me show the cleaned name, and the tap back line', async () => {
  const w = await world();
  const raw = `Rae${ch(0x202e)}gpj.exe${ch(0x200b)}${ch(0x0007)}${'z'.repeat(40)}`;
  const shown = `Raegpj.exe${'z'.repeat(20)}`;
  assert.equal(cleanName(raw), shown);
  const rae = await linkOf(w, A, raw);
  const confirm = await (await w.req(`/study?u=${encodeURIComponent(rae)}`)).text();
  assert.ok(confirm.includes(`<h1>Sign in as ${shown}?</h1>`));
  assert.ok(confirm.includes(`This link opens ${shown}&#39;s sets on this browser. ${BACK}`));
  for (const c of [ch(0x202e), ch(0x200b), ch(0x0007), 'z'.repeat(21)]) assert.ok(!confirm.includes(c), JSON.stringify(c));
  const sam = await linkOf(w, B, `Sam${ch(0x2066)}`);
  const sw = await (await w.req(`/study?u=${encodeURIComponent(rae)}`, { headers: { cookie: `__Host-o=${sam}` } })).text();
  assert.ok(sw.includes(`You are signed in as Sam. This link is for ${shown}. ${BACK}`));
  assert.ok(sw.includes('stay as Sam</a>'));
  assert.ok(!sw.includes(ch(0x2066)) && !sw.includes(ch(0x202e)));
  const me = await (await w.req('/me', { headers: { cookie: `__Host-o=${rae}` } })).text();
  assert.ok(me.includes(shown));
  assert.ok(!me.includes(ch(0x202e)) && !me.includes(raw));
  // The sign in page itself keeps its own buttons.
  assert.match(confirm, /<button class="go" type="submit">sign in<\/button><\/form><a class="b2" href="\/">back to cramdeck<\/a>/);
});

test('P3-L2: a saved name is stored cleaned; a name of only stripped characters falls back', async () => {
  const w = await world();
  const u = await linkOf(w);
  await w.post('/study', { u, act: 'profile', name: `Bo${ch(0x202e)}${ch(0x200f)}b${'y'.repeat(40)}` });
  assert.equal(JSON.parse(await w.state(A, 'cram_profile')).name, `Bob${'y'.repeat(27)}`);
  // Only stripped characters: nothing to save, and the confirm and profile use their fallbacks.
  const r = await w.post('/study', { u, act: 'profile', name: `${ch(0x202e)}${ch(0x200b)}` });
  assert.match(r.headers.get('location'), /why=name/);
  const c = 'c'.repeat(32);
  const ghost = await linkOf(w, c, `${ch(0x202e)}${ch(0x200b)}`);
  const confirm = await (await w.req(`/study?u=${encodeURIComponent(ghost)}`)).text();
  assert.ok(confirm.includes('<h1>Sign in as a cramdeck student?</h1>')); // the profile's own fallback
  assert.ok(!confirm.includes(ch(0x202e)) && !confirm.includes(ch(0x200b)));
  const me = await (await w.req('/me', { headers: { cookie: `__Host-o=${ghost}` } })).text();
  assert.ok(me.includes('a cramdeck student'));
});

// /signin: the body cap (P3-I3) and the rate limit (P3-I4).
const signinRaw = (w, body, headers = {}) => w.req('/signin', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://cramdeck.example', ...headers }, body, duplex: 'half' });

test('/signin: a body over 2048 bytes is a 413 and signs nobody in, by its header or as it is read', async () => {
  const w = await world();
  const u = await linkOf(w);
  const big = new URLSearchParams({ u, to: '/study', pad: 'x'.repeat(3000) }).toString();
  const r = await signinRaw(w, big);
  assert.equal(r.status, 413);
  assert.equal(r.headers.get('set-cookie'), null);
  const seen = { n: 0 };
  const body = new ReadableStream({ pull(c) { if (seen.n >= 40) return c.close(); seen.n++; c.enqueue(new Uint8Array(1024).fill(120)); } }, { highWaterMark: 0 });
  const s = await signinRaw(w, body, { 'content-length': '10' });
  assert.equal(s.status, 413);
  assert.equal(s.headers.get('set-cookie'), null);
  assert.ok(seen.n <= 4, `${seen.n} chunks read`);
  const ok = await signIn(w, u);
  assert.equal(ok.status, 303);
  assert.ok(ok.headers.get('set-cookie'));
});

test('/signin: over the limit is a 429 with retry-after, keyed by the visitor IP, before the body is read', async () => {
  const keys = [];
  const w = await world({ SIGNIN_LIMIT: { limit: async ({ key }) => { keys.push(key); return { success: false }; } } });
  const u = await linkOf(w);
  const r = await signinRaw(w, new URLSearchParams({ u, to: '/study' }), { 'cf-connecting-ip': '203.0.113.7' });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '60');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.match(await r.text(), /Too many tries/);
  assert.deepEqual(keys, ['203.0.113.7']);
  // Cross-site is still refused first, and never counted.
  assert.equal((await signinRaw(w, new URLSearchParams({ u }), { origin: 'https://evil.example', 'cf-connecting-ip': '203.0.113.7' })).status, 403);
  assert.equal(keys.length, 1);
});

test('/signin: the limit fails open with no binding, no IP header or a limiter that throws', async () => {
  const cases = [
    [{}, { 'cf-connecting-ip': '203.0.113.7' }],
    [{ SIGNIN_LIMIT: { limit: async () => ({ success: false }) } }, {}],
    [{ SIGNIN_LIMIT: { limit: async () => { throw new Error('down'); } } }, { 'cf-connecting-ip': '203.0.113.7' }],
    [{ SIGNIN_LIMIT: { limit: async () => ({ success: true }) } }, { 'cf-connecting-ip': '203.0.113.7' }],
  ];
  for (const [extra, headers] of cases) {
    const w = await world(extra);
    const u = await linkOf(w);
    const r = await signinRaw(w, new URLSearchParams({ u, to: '/study' }), headers);
    assert.equal(r.status, 303, JSON.stringify(headers));
    assert.ok(r.headers.get('set-cookie')?.startsWith(`__Host-o=${u};`));
  }
});
