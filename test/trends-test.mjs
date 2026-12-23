// Trend labels on community decks (src/library.js trends): real study counts, totals only, and the "checked twice" note.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, mockClerkSignIn, CLERK_KEYS } from './fakes.mjs';
import { trends } from '../src/library.js';

const id = (k) => String(k).padStart(12, '0'), DAY = 86400000, on = (back) => new Date(Date.now() - back * DAY).toISOString().slice(0, 10);
const put = (db, k, owner, at) => db.prepare("INSERT INTO library (id, owner, set_id, title, subject, cards, n, author, pic, at) VALUES (?, ?, ?, ?, 'Bio', ?, 3, 'Sam', NULL, ?)")
  .run(id(k), owner, `s${k}`, `Deck ${k}`, JSON.stringify([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }]), at);

test('labels come from real counts: trending, today, this week, new', async () => {
  const w = await world({}), db = w.env.INDEX.db, count = db.prepare('INSERT INTO library_days (id, day, n) VALUES (?, ?, ?)');
  for (let k = 1; k <= 9; k++) put(db, k, 'someone', Date.now() - 40 * DAY);
  for (let k = 10; k <= 17; k++) put(db, k, 'someone', Date.now() - k);
  count.run(id(1), on(1), 50); count.run(id(2), on(0), 30); count.run(id(3), on(2), 20); // the top three
  count.run(id(4), on(0), 3); count.run(id(5), on(3), 4); count.run(id(6), on(0), 2); // today, this week, too few to say
  count.run(id(7), on(9), 99); // last week's
  const t = await trends(w.env.INDEX);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((k) => t[id(k)]), ['trending, 50× this week', 'trending, 30× this week', 'trending, 20× this week', 'studied 3× today', 'studied 4× this week', undefined, undefined]);
  assert.deepEqual([10, 11, 12, 13, 14, 15, 16, 17].map((k) => t[id(k)]), [...Array(6).fill('new'), undefined, undefined]);
  db.exec('DROP TABLE library_days');
  assert.equal((await trends(w.env.INDEX))[id(10)], 'new'); // no table yet: the page still opens
  assert.equal((await w.req('/community')).status, 200);
});

test('studying counts once a call, never for its publisher or from another site, and keeps no account', async () => {
  const w = await world({ PUBLIC_URL: 'https://cramdeck.example', ...CLERK_KEYS }), db = w.env.INDEX.db;
  const { u, uid } = await mockClerkSignIn(w, 'user_rae', 'Rae');
  put(db, 1, uid || 'x', Date.now());
  put(db, 2, 'someone', Date.now());
  db.prepare('INSERT INTO library_days (id, day, n) VALUES (?, ?, 5)').run(id(2), on(45));
  const hit = (k, headers = {}) => w.req(`/community/${id(k)}/studied`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', ...headers } });
  assert.equal((await hit(2)).status, 204);
  await hit(2, { cookie: `__Host-o=${u}` });
  assert.equal((await hit(2, { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })).status, 403);
  if (uid) await hit(1, { cookie: `__Host-o=${u}` });
  assert.deepEqual(db.prepare('SELECT * FROM library_days').all().map((r) => ({ ...r })), [{ id: id(2), day: on(0), n: 2 }]); // and the old day is gone
});

test('only the starter decks say every card was checked twice', async () => {
  const w = await world({ OFFICIAL_UIDS: 'us,cramdeck' }), db = w.env.INDEX.db;
  put(db, 1, 'us', 1); put(db, 2, 'cramdeck', 1); put(db, 3, 'someone', 1);
  const page = async (p) => (await w.req(p)).text();
  assert.doesNotMatch(await page('/community'), /popovertarget/); // only on a deck's own page
  for (const [k, says] of [[1, false], [2, true], [3, false]]) assert.equal((await page(`/community/${id(k)}`)).includes('every card checked twice'), says);
});
