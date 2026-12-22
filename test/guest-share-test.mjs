// Sharing a set made without an account (Ethan, 2026-12-22): only a press sends it, anyone with the link studies it for
// 30 days, and only the browser that made it can change it or take it down. The dialog itself is in scripts/smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, CLERK_KEYS, mockClerkSignIn } from './fakes.mjs';
import { makeGuest, readGuest, updateGuest, GUEST_CAP } from '../src/guestshare.js';

const CARDS = [{ front: 'speed <script>', back: '$v = d/t$' }, { front: 'force', back: 'mass times acceleration' }, { front: 'work', back: 'force times distance', chapter: 'energy' }];
const setup = async (extra) => {
  const w = await world(extra);
  const send = async (path, body, headers = {}) => { const r = await w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
  const count = (t = 'guest_shares') => w.env.INDEX.db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n;
  return { ...w, w, send, count };
};

test('a link opens the study page for anyone: escaped, math drawn, not listed, nothing about its maker', async () => {
  const { req, send, env } = await setup();
  const m = await send('/g', { title: 'Physics <b>', cards: CARDS });
  assert.match(m.code, /^[a-z0-9]{12}$/);
  assert.match(m.key, /^[0-9a-f]{32}$/);
  assert.ok(Math.abs(m.until - Date.now() - 30 * 864e5) < 60000);
  const row = env.INDEX.db.prepare('SELECT * FROM guest_shares').get();
  assert.ok(!JSON.stringify(row).includes(m.key)); // only its hash
  const r = await req(`/g/${m.code}`), h = await r.text();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.match(h, /Physics &lt;b&gt;/);
  assert.doesNotMatch(h, /speed <script>|Physics <b>/);
  assert.match(h, /class=\\"katex/);
  assert.match(h, /data-keep type="button">sign up free to save it/);
  assert.match(h, /"sid":"[0-9a-f]{24}"/); // the shape that is never added to an account without a press
  assert.doesNotMatch(h, /id="saveBtn"/);
  assert.ok(!h.includes(row.del) && !h.includes(m.key));
  for (const p of ['/g', '/g/abc', `/g/${'a'.repeat(12)}`, `/g/${m.code}/stop`]) assert.equal((await req(p)).status, 404, p);
});

test('only the key updates or stops a link; the end date stays', async () => {
  const { req, send, count } = await setup();
  const m = await send('/g', { title: 'One', cards: CARDS });
  for (const key of ['', undefined, 'f'.repeat(32)]) {
    assert.equal((await send(`/g/${m.code}`, { key, title: 'Hijack', cards: CARDS })).why, 'gone');
    assert.equal((await send(`/g/${m.code}/stop`, { key })).why, 'gone');
  }
  const up = await send(`/g/${m.code}`, { key: m.key, title: 'Two', cards: CARDS.slice().reverse() });
  assert.deepEqual([up.ok, up.until], [true, m.until]);
  assert.match(await (await req(`/g/${m.code}`)).text(), /<span data-title>Two<\/span>/);
  assert.equal((await send(`/g/${m.code}`, { key: m.key, title: 'shit', cards: CARDS })).why, 'words');
  assert.equal((await send(`/g/${m.code}/stop`, { key: m.key })).ok, true);
  assert.equal((await req(`/g/${m.code}`)).status, 404);
  assert.equal(count(), 0);
});

test('what is refused: other sites, too few cards, a rude name, too much, junk, too many tries', async () => {
  const { send, count, env } = await setup();
  assert.equal((await send('/g', { title: 'x', cards: CARDS }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await send('/g', { title: 'x', cards: CARDS.slice(0, 2) })).why, 'few');
  assert.equal((await send('/g', { title: 'shit', cards: CARDS })).why, 'words');
  assert.equal((await send('/g', 'x'.repeat(1000001))).status, 413);
  for (const b of ['{', 'null', '[]', '{"cards":{}}', '{"cards":[null,1,"a"]}']) assert.equal((await send('/g', b)).status, 400, b);
  assert.equal(count(), 0);
  const big = await send('/g', { title: 't'.repeat(200), cards: Array.from({ length: 400 }, () => ({ front: 'f'.repeat(900), back: 'b'.repeat(900) })) });
  assert.equal(big.ok, true);
  const row = env.INDEX.db.prepare('SELECT * FROM guest_shares').get(), c = JSON.parse(row.cards);
  assert.deepEqual([row.title.length, row.n, c.length, c[0].front.length, c[0].back.length, row.size], [80, 300, 300, 300, 600, row.cards.length]);

  const keys = [], ip = { 'cf-connecting-ip': '2001:db8:1:2:3:4:5:6' };
  const lim = await setup({ SHARE_LIMIT: { limit: async ({ key }) => { keys.push(key); return { success: false }; } }, SIGNIN_LIMIT: { limit: async () => ({ success: true }) } });
  assert.deepEqual([(await lim.send('/g', { cards: CARDS }, ip)).status, lim.count()], [429, 0]);
  assert.deepEqual(keys, ['share:2001:db8:1:2']); // the network, so changing the rest of the address does not help
  assert.equal((await lim.send(`/g/${'a'.repeat(12)}/stop`, { key: 'x' }, ip)).why, 'gone'); // stopping is never held back by it
});

test('the total caps refuse a new link and a bigger copy, and make room again when links end', async () => {
  const { env, count } = await setup(), db = env.INDEX, was = { ...GUEST_CAP }, now = Date.now(), b = { title: 'x', cards: CARDS };
  try {
    GUEST_CAP.links = 1;
    const a = await makeGuest(db, b, now);
    assert.equal((await makeGuest(db, b, now)).why, 'full');
    GUEST_CAP.links = 5; GUEST_CAP.bytes = db.db.prepare('SELECT size FROM guest_shares').get().size + 10;
    assert.equal((await makeGuest(db, b, now)).why, 'full');
    assert.equal((await updateGuest(db, a.code, { ...b, key: a.key }, now)).ok, true);
    assert.equal((await updateGuest(db, a.code, { key: a.key, cards: [...CARDS, { front: 'longer', back: 'than there is room for' }] }, now)).why, 'full');
    // Its last day it opens; after that the copy is deleted by whoever comes next.
    assert.ok(await readGuest(db, a.code, a.until));
    assert.equal(await readGuest(db, a.code, a.until + 1), null);
    assert.equal(count(), 0);
    assert.equal((await makeGuest(db, b, a.until + 1)).ok, true);
  } finally { Object.assign(GUEST_CAP, was); }
});

test('reports: everyone signed out counts once together, each account once, the third hides it, and we hear twice', async () => {
  const mail = [];
  const { w, req, post, send, count } = await setup({ ...CLERK_KEYS, MAIL: { send: async (m) => { mail.push(m); } }, REPORT_TO: 'us@cramdeck.example', REPORT_FROM: 'reports@cramdeck.example' });
  const m = await send('/g', { title: 'One', cards: CARDS }), at = `/g/${m.code}`;
  for (let i = 0; i < 5; i++) assert.equal((await post(`${at}/report`, {})).status, 200);
  const gia = (await mockClerkSignIn(w, 'user_gia', 'Gia')).jar, kim = (await mockClerkSignIn(w, 'user_kim', 'Kim')).jar;
  for (let i = 0; i < 2; i++) await post(`${at}/report`, {}, gia);
  assert.equal((await req(at)).status, 200); // two of three
  assert.equal(mail.length, 1);
  await post(`${at}/report`, {}, kim);
  assert.equal((await req(at)).status, 404);
  assert.equal(mail.length, 2);
  assert.match(mail[0].subject, /a set shared without an account was reported/);
  assert.match(mail[1].text, new RegExp(`${at}[^]*Reports: 3\\. It is hidden`));
  assert.equal((await send(at, { key: m.key, title: 'One', cards: CARDS })).why, 'hidden');
  assert.equal((await send(`${at}/stop`, { key: m.key })).ok, true); // its maker can still delete it
  assert.equal(count('guest_reports'), 0);
  assert.equal((await req(`${at}/report`, { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403);
});

test('signed in, a link is saved only by a press, and lands once', async () => {
  const { w, req, send } = await setup({ ...CLERK_KEYS });
  const m = await send('/g', { title: 'Shared physics', cards: CARDS });
  const { jar } = await mockClerkSignIn(w, 'user_gia', 'Gia'), headers = { cookie: jar };
  const h = await (await req(`/g/${m.code}`, { headers })).text();
  assert.match(h, /id="saveBtn" type="button">save to my sets/);
  assert.doesNotMatch(h, /data-keep type/);
  const sets = async () => ((await (await req('/study', { headers })).text()).match(/>Shared physics<\/a>/g) || []).length;
  assert.equal(await sets(), 0); // opening it adds nothing
  const src = h.match(/"sid":"([0-9a-f]{24})"/)[1];
  for (let i = 0; i < 2; i++) assert.equal((await send('/merge', { src, title: 'Shared physics', cards: CARDS, prog: {} }, headers)).ok, true);
  assert.equal(await sets(), 1);
  assert.equal((await req(`/g/${m.code}`)).status, 200);
});

test('before the table exists, sharing says so and the rest works', async () => {
  const { req, send, env, post } = await setup(), err = console.error;
  console.error = () => {};
  try {
    env.INDEX.db.exec('DROP TABLE guest_shares; DROP TABLE guest_reports');
    for (const db of [env.INDEX, undefined]) {
      env.INDEX = db;
      const r = await send('/g', { title: 'x', cards: CARDS });
      assert.deepEqual([r.status, r.why], [503, 'off']);
      assert.equal((await req(`/g/${'a'.repeat(12)}`)).status, 404);
      assert.equal((await post(`/g/${'a'.repeat(12)}/report`, {})).status, 200);
      assert.equal((await req('/new')).status, 200);
      assert.equal((await req('/new/abcdef012345')).status, 200);
    }
  } finally { console.error = err; }
});

test('the set page says what sharing does before anything is sent', async () => {
  const { req, count } = await setup();
  const h = await (await req('/new/abcdef012345')).text();
  assert.match(h, /id="shareDlg"[^]*this puts a copy of the set on our server\. anyone with the link can study it for 30 days, no account needed\. then it is deleted\.[^]*id="gsMake"/);
  assert.equal(count(), 0);
});
