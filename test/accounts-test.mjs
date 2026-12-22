// Accounts for all (roadmap item 2): a Google account studies and syncs exactly like a Dimpy one, due is an instant,
// and the server's 5 minute clock rule holds. The mock Google sign-in is test/fakes.mjs mockGoogleSignIn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, GOOGLE_KEYS, mockGoogleSignIn, fakeIndex } from './fakes.mjs';
import { sched } from '../src/fsrs.js';
import { mergeProgress, studyDay, studyStats } from '../src/studysync.js';
import { putPage } from '../src/cards.js';
import { setState } from '../src/state.js';
import { HOLD_JS } from '../src/frame.js';
import vm from 'node:vm';

const json = (w, path, body) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify(body) });
const NY = 'America/New_York';
// A set made from the sets page, then its link and the set's id read back from that page.
async function makeSet(w, u, jar, title = 'Bio', text = 'atp - energy\ndna - genes') {
  await w.post('/study', { u, act: 'cards_new', v: '', title, text });
  const html = await (await w.req('/study', { headers: { cookie: jar } })).text();
  const href = html.match(/<article class="set"[^]*?<a class="tt" href="(https:\/\/cramdeck\.example\/set\/[0-9a-f]{8})"/)[1];
  // The page at the short address says where its progress goes (the long address).
  const api = (await (await w.req(new URL(href).pathname, { headers: { cookie: jar } })).text()).match(/"api":"(\/cards\/[^"]+)"/)[1];
  return { path: `${api}/progress`, id: api.split('.')[1] };
}
const merge = (w, u, body, origin = 'https://cramdeck.example') => w.req('/merge', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ u, ...body }) });
const core = (c) => ({ s: c.s, d: c.d, last: c.last, ivl: c.ivl, due: c.due });
const CARDS = [{ front: 'atp', back: 'energy' }, { front: 'dna', back: 'genes' }];
const progOf = async (w, uid, id) => JSON.parse(await w.state(uid, `prog:${id}`) || '{}');
const tileOf = async (w, jar) => (await (await w.req('/study', { headers: { cookie: jar } })).text()).match(/<div class="meta">[^]*?<\/div>/)[0];

test('T1: a Google account makes a set, grades, and gets the same sync and tile as a Dimpy account', async () => {
  const w = await world(GOOGLE_KEYS);
  const g = await mockGoogleSignIn(w, 'g-1', 'Gia');
  assert.equal(await w.state(g.uid, 'kind'), 'google');
  const { path, id } = await makeSet(w, g.u, g.jar);
  const t = Date.now() - 60000, card = { ...sched(null, 3, t), g: 3, log: [[t, 3, 1]] };
  const r = await json(w, path, { o: g.u, prog: { 0: card } });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(await w.state(g.uid, `prog:${id}`)).cards[0], card);
  const tile = await tileOf(w, g.jar);
  // Signing in again with the same Google account: the same account, the same cards back, the same tile.
  const g2 = await mockGoogleSignIn(w, 'g-1', 'Gia');
  assert.equal(g2.uid, g.uid);
  assert.deepEqual((await (await json(w, path, { o: g2.u, prog: {} })).json()).cards, { 0: card });
  assert.equal(await tileOf(w, g2.jar), tile);
  // A Dimpy member doing the same gets the same tile.
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u'), jar = `__Host-o=${u}`;
  const d = await makeSet(w, u, jar);
  assert.equal((await json(w, d.path, { o: u, prog: { 0: card } })).status, 200);
  assert.equal(await tileOf(w, jar), tile);
});

test('T2: the sets page counts studied cards due by now and new cards apart; due is an instant in any time zone', async () => {
  const e = (() => { const DB = fakeIndex(); DB.db.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT)'); return { DB, STATE_KEY: 'k'.repeat(64), PUBLIC_URL: 'https://cramdeck.example', USER_ID: 'u1' }; })();
  const id = await putPage(e, 'cards', { title: 'Ten', cards: Array.from({ length: 10 }, (_, n) => ({ front: `f${n}`, back: `b${n}` })) });
  const one = async (cards, now, tz = NY) => { await setState(e, `prog:${id}`, JSON.stringify({ cards })); return (await studyStats(e, now, tz))[0]; };
  const now = Date.parse('2027-01-15T12:00:00Z'), c = (due) => ({ s: 3, d: 5, last: now - 5 * 864e5, ivl: 3, due });
  const mix = { 0: c(now - 1), 1: c(now), 2: c(now - 864e5), 5: c(now + 1), 6: c(now + 864e5), 7: c(now + 2 * 864e5), 8: c(now + 3e5), 9: c(now + 9e7) };
  const s = await one(mix, now);
  assert.deepEqual([s.dueNow, s.newN, s.due], [3, 2, 5]);
  assert.deepEqual(await one(mix, now), s); // two reads agree
  assert.equal((await one(mix, now, 'Asia/Tokyo')).dueNow, 3);
  // Due at 2027-01-15T05:00Z (midnight in New York): not due a minute before, due at that instant.
  const at = Date.parse('2027-01-15T05:00:00Z');
  assert.equal((await one({ 0: c(at) }, at - 60000)).dueNow, 0);
  assert.equal((await one({ 0: c(at) }, at)).dueNow, 1);
  assert.equal(studyDay(at - 60000, NY), '2027-01-14');
  assert.equal(studyDay(at, NY), '2027-01-15');
  assert.equal(studyDay(Date.parse('2027-01-15T08:59:00Z'), NY), studyDay(Date.parse('2027-01-15T09:00:00Z'), NY));
  // Spring forward and fall back: counted once, from its instant on.
  const sp = Date.parse('2027-03-14T07:00:00Z');
  assert.deepEqual([await one({ 0: c(sp) }, sp - 60000), await one({ 0: c(sp) }, sp), await one({ 0: c(sp) }, sp + 36e5)].map((x) => x.dueNow), [0, 1, 1]);
  const fb = Date.parse('2027-11-07T05:30:00Z');
  assert.deepEqual([await one({ 0: c(fb) }, fb), await one({ 0: c(fb) }, fb + 36e5)].map((x) => x.dueNow), [1, 1]);
  assert.equal((await one({ 0: c(fb) }, fb, 'Asia/Tokyo')).dueNow, 1);
});

test('T3: due is the review instant plus the interval, a minute apart stays a minute apart', () => {
  const c = { s: 0.5, d: 5, last: Date.parse('2027-01-15T12:00:00Z'), ivl: 0, due: 0, st: 3, step: 0, lapses: 1 };
  const t1 = Date.parse('2027-01-16T04:59:00Z'), t2 = t1 + 60000;
  const a = sched(c, 3, t1), b = sched(c, 3, t2);
  assert.equal(b.due - a.due, 60000);
  assert.equal(studyDay(a.due, NY), '2027-01-16');
  assert.equal(studyDay(b.due, NY), '2027-01-17');
  assert.equal(mergeProgress({}, { 0: b }, t2 + 1)[0].due, b.due);
});

test('T6: two reviews at the same instant keep the one already on the account; an undo mark beats a rating', () => {
  const t = Date.parse('2027-01-16T12:00:00Z'), now = t + 1000;
  const good = { ...sched(null, 3, t), g: 3, log: [[t, 3, 1]] }, again = { ...sched(null, 1, t), g: 1, log: [[t, 1, 1]] };
  const m1 = mergeProgress({ 0: good }, { 0: again }, now);
  assert.deepEqual(m1[0], good);
  assert.deepEqual(mergeProgress(m1, { 0: again }, now), m1); // sent twice
  assert.deepEqual(mergeProgress({ 0: again }, { 0: good }, now)[0], again);
  const undo = mergeProgress({ 0: good }, { 0: { log: [[t, 0]] } }, now);
  assert.deepEqual(undo[0], { log: [[t, 0]] });
  assert.deepEqual(mergeProgress(undo, { 0: good }, now), undo);
});

// HOLD_JS (src/frame.js) run on its own, with a fake localStorage and Cache Storage.
function browser(keys) {
  const m = new Map(Object.entries(keys)), cs = new Set(['dimpy-study-v2']);
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
  const ctx = vm.createContext({ localStorage: ls, sessionStorage: { clear() {} }, caches: { keys: async () => [...cs], delete: async (k) => cs.delete(k) } });
  vm.runInContext(HOLD_JS, ctx);
  return { holdFor: (me) => vm.runInContext(`holdFor(${JSON.stringify(me)})`, ctx), m, cs };
}

test('T7: log out or another account wipes the browser; a page knows only the account signed in now', async () => {
  const guest = { 'dimpy-cards-abcabcabcabc': '{}', 'dimpy-cards-abcabcabcabc-d': '{}' };
  let b = browser(guest);
  b.holdFor('B');
  assert.deepEqual(Object.fromEntries(b.m), { ...guest, 'cd-who': 'B' }); // a guest's decks wait for the merge
  b = browser({ 'cd-who': 'A', 'dimpy-cards-x': '{}', 'dimpy-cards-x-o': 'tok' });
  b.holdFor('B');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(Object.fromEntries(b.m), { 'cd-who': 'B' });
  assert.equal(b.cs.size, 0);
  b = browser({ 'cd-who': 'A', 'dimpy-cards-x': '{}' });
  b.holdFor('');
  assert.equal(b.m.size, 0);
  b = browser({ 'cd-who': 'B', 'dimpy-cards-x': '{}' });
  b.holdFor('B');
  assert.equal(b.m.size, 2);

  const w = await world(GOOGLE_KEYS);
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u'), jar = `__Host-o=${u}`;
  await w.post('/study', { u, act: 'cards_new', v: '', title: 'Alpha secret', text: 'zygote xq - only for rae' });
  const out = await w.post('/logout', {}, jar);
  assert.equal(out.headers.get('clear-site-data'), '"cache", "storage"');
  assert.ok(out.headers.getSetCookie().some((c) => c.startsWith('__Host-o=;') && /Max-Age=0/.test(c)));
  const after = await w.req('/study');
  assert.equal(after.status, 404);
  assert.doesNotMatch(await after.text(), /Alpha secret/);
  const sw = await (await w.req('/sw.js')).text();
  // The worker stays out of a log out (P3-L1): the page wipes its caches after the redirect (test/followups-test.mjs).
  assert.doesNotMatch(sw, /\/logout/);
  assert.match(sw, /e\.request\.method!=='GET'\|\|!mine\(u\)/);
  // B signs in on the same browser: none of A's sets reach B's page.
  const g = await mockGoogleSignIn(w, 'g-b', 'Bo');
  const home = await (await w.req('/study', { headers: { cookie: g.jar } })).text();
  assert.doesNotMatch(home, /Alpha secret|zygote xq|only for rae/);
  assert.match(home, new RegExp(`holdFor\\("${g.uid}"\\)`));
  // A's share link opened by B: the page names B, never A's study key. A's old token died at log out; a new Dimpy link.
  const u2 = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u'), jar2 = `__Host-o=${u2}`;
  const id = (await (await w.req('/study', { headers: { cookie: jar2 } })).text()).match(/data-more="([0-9a-f]{24})"/)[1];
  await w.post('/study', { u: u2, act: 'share', v: `cards:${id}`, days: '7' });
  const share = (await (await w.req('/me', { headers: { cookie: jar2 } })).text()).match(/\/s\/[a-z0-9]{10}/)[0];
  const page = await (await w.req(share, { headers: { cookie: g.jar } })).text();
  assert.match(page, new RegExp(`"who":"${g.uid}"`));
  assert.match(page, /"save":true/);
  assert.match(page, /id="saveBtn"/);
  assert.doesNotMatch(page, /"guest":true/);
  assert.ok(!page.includes(u2.split('.')[3]));
});

test('T4: a clock up to 5 minutes fast is kept as sent; past that it is set to now with the interval kept', async () => {
  const now = Date.parse('2027-01-16T12:00:00Z');
  const at = (off) => { const t = now + off; return { ...sched(null, 4, t), g: 4, log: [[t, 4, 1]] }; };
  const ok = at(299000);
  assert.deepEqual(mergeProgress({}, { 0: ok }, now)[0], ok);
  const fast = at(301000), m = mergeProgress({}, { 0: fast }, now)[0];
  assert.equal(m.last, now);
  assert.deepEqual(m.log, [[now, 4, 1]]);
  assert.equal(m.ivl, fast.ivl);
  assert.equal(m.due - m.last, fast.due - fast.last);
  // Through the route: 5 minutes and 1 second ahead is taken, and stored at or before the server's now.
  const w = await world(GOOGLE_KEYS);
  const g = await mockGoogleSignIn(w);
  const { path } = await makeSet(w, g.u, g.jar);
  const t = Date.now() + 301000, r = await json(w, path, { o: g.u, prog: { 0: { ...sched(null, 3, t), g: 3, log: [[t, 3, 1]] } } });
  assert.equal(r.status, 200);
  assert.ok((await r.json()).cards[0].last <= Date.now());
});

// A graded card the way the page stores one: the state, the rating and the log.
const graded = (was, g, t) => ({ ...sched(was, g, t), g, log: [...(was?.log || []), [t, g, 1]] });

test('T5: a guest deck merged into an own set replays both sides; undo marks hold; a repeat send changes nothing', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w);
  const T1 = Date.now() - 3 * 36e5, T2 = T1 + 36e5, T3 = T2 + 36e5, want = sched(sched(null, 3, T1), 4, T2);
  // Guest at T1, the account at T2 (each from a new card): both count.
  let x = await makeSet(w, g.u, g.jar);
  await json(w, x.path, { o: g.u, prog: { 0: graded(null, 4, T2) } });
  assert.equal((await (await merge(w, g.u, { src: x.id, title: 'Bio', cards: CARDS, prog: { 0: graded(null, 3, T1) } })).json()).ok, true);
  assert.deepEqual(core((await progOf(w, g.uid, x.id)).cards[0]), core(want));
  // The other way round.
  x = await makeSet(w, g.u, g.jar);
  await json(w, x.path, { o: g.u, prog: { 0: graded(null, 3, T1) } });
  await merge(w, g.u, { src: x.id, title: 'Bio', cards: CARDS, prog: { 0: graded(null, 4, T2) } });
  assert.deepEqual(core((await progOf(w, g.uid, x.id)).cards[0]), core(want));
  // A at T1 synced, B (the guest copy) at T2 from that, A at T3 without seeing T2: all three, in order.
  x = await makeSet(w, g.u, g.jar);
  const a1 = graded(null, 3, T1);
  await json(w, x.path, { o: g.u, prog: { 0: a1 } });
  await merge(w, g.u, { src: x.id, title: 'Bio', cards: CARDS, prog: { 0: graded(a1, 3, T2) } });
  await json(w, x.path, { o: g.u, prog: { 0: graded(a1, 3, T3) } });
  assert.deepEqual(core((await progOf(w, g.uid, x.id)).cards[0]), core(sched(sched(sched(null, 3, T1), 3, T2), 3, T3)));
  // The guest undid its review: the account drops it, and a stale rated copy never brings it back.
  x = await makeSet(w, g.u, g.jar);
  await json(w, x.path, { o: g.u, prog: { 0: a1 } });
  await merge(w, g.u, { src: x.id, title: 'Bio', cards: CARDS, prog: { 0: { log: [[T1, 0]] } } });
  assert.equal((await progOf(w, g.uid, x.id)).cards[0].s, undefined);
  await json(w, x.path, { o: g.u, prog: { 0: a1 } });
  assert.equal((await progOf(w, g.uid, x.id)).cards[0].s, undefined);
  // Sent twice: nothing moves.
  const body = { src: x.id, title: 'Bio', cards: CARDS, prog: { 1: graded(null, 3, T2) } };
  await merge(w, g.u, body);
  const once = await w.state(g.uid, `prog:${x.id}`);
  await merge(w, g.u, body);
  assert.equal(await w.state(g.uid, `prog:${x.id}`), once);
});

test('T8: a community deck studied as a guest becomes a set with its progress, for Google and Dimpy accounts', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w);
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const t = Date.now() - 60000, c0 = graded(null, 3, t), cards = [...CARDS, { front: 'rna', back: 'copies' }];
  for (const [who, tok, jar] of [[g.uid, g.u, g.jar], [A, u, `__Host-o=${u}`]]) {
    const r = await (await merge(w, tok, { src: 'abcdef012345', title: 'Bio cells', cards, prog: { 0: c0 } })).json();
    assert.equal(r.ok, true);
    assert.match(r.id, /^[0-9a-f]{24}$/);
    assert.match(await (await w.req('/study', { headers: { cookie: jar } })).text(), /Bio cells<\/a>/);
    const p = (await progOf(w, who, r.id)).cards[0];
    assert.deepEqual([p.s, p.d, p.due, p.log], [c0.s, c0.d, c0.due, c0.log]);
  }
  assert.equal(await w.fromDimpy('merge', { uid: A, src: 'abcdef012345', cards }), null);
});

test('T9: the same deck sent twice lands once; a refused first try stores nothing and the retry lands', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w);
  const body = { src: '0123456789ab', title: 'Chem', cards: CARDS, prog: { 0: graded(null, 3, Date.now() - 60000) } };
  assert.equal((await merge(w, g.u, body, 'https://evil.example')).status, 403);
  assert.equal(await w.state(g.uid, 'cardss'), null);
  const r1 = await (await merge(w, g.u, body)).json();
  const [p1, h1] = [await w.state(g.uid, `prog:${r1.id}`), await w.state(g.uid, 'study_hours')];
  const r2 = await (await merge(w, g.u, body)).json();
  assert.equal(r2.id, r1.id);
  assert.equal(JSON.parse(await w.state(g.uid, 'cardss')).length, 1);
  assert.equal(await w.state(g.uid, `prog:${r1.id}`), p1);
  assert.equal(await w.state(g.uid, 'study_hours'), h1);
});

test('T10: a merge touches only its own set, card by card; 40 sets refuse a new one', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w), t = Date.now() - 36e5;
  const three = [...CARDS, { front: 'rna', back: 'copies' }];
  const y = await makeSet(w, g.u, g.jar, 'Y');
  await json(w, y.path, { o: g.u, prog: { 0: graded(null, 2, t) } });
  const x = await makeSet(w, g.u, g.jar, 'X', 'atp - energy\ndna - genes\nrna - copies');
  await json(w, x.path, { o: g.u, prog: { 0: graded(null, 3, t), 1: graded(null, 4, t) } });
  const [bx, by] = [await progOf(w, g.uid, x.id), await w.state(g.uid, `prog:${y.id}`)];
  await merge(w, g.u, { src: x.id, title: 'X', cards: three, prog: { 2: graded(null, 3, t + 1000) } });
  const ax = (await progOf(w, g.uid, x.id)).cards;
  assert.deepEqual([ax[0], ax[1]], [bx.cards[0], bx.cards[1]]);
  assert.equal(ax[2].last, t + 1000);
  assert.equal(await w.state(g.uid, `prog:${y.id}`), by);
  await merge(w, g.u, { src: 'fedcba987654', title: 'Other', cards: three, prog: {} });
  assert.equal(JSON.parse(await w.state(g.uid, 'cardss')).length, 3);
  for (let n = 3; n < 40; n++) await w.post('/study', { u: g.u, act: 'cards_new', v: '', title: `S${n}`, text: 'a - b' });
  const ids = JSON.parse(await w.state(g.uid, 'cardss')).map((p) => p.id);
  assert.equal(ids.length, 40);
  assert.deepEqual(await (await merge(w, g.u, { src: '111111111111', title: 'Full', cards: three, prog: {} })).json(), { ok: false, why: 'full' });
  assert.deepEqual(JSON.parse(await w.state(g.uid, 'cardss')).map((p) => p.id), ids);
});

test('T11: a share-link viewer gets their own copy; nothing reaches the owner', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w);
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u'), jar = `__Host-o=${u}`;
  const x = await makeSet(w, u, jar, 'Shared');
  await json(w, x.path, { o: u, prog: { 0: graded(null, 3, Date.now() - 36e5) } });
  await w.post('/study', { u, act: 'share', v: `cards:${x.id}`, days: '7' });
  const share = (await (await w.req('/me', { headers: { cookie: jar } })).text()).match(/\/s\/[a-z0-9]{10}/)[0];
  const [before, line] = [await w.state(A, `prog:${x.id}`), await w.fromDimpy('line', { uid: A })];
  const vp = { 0: graded(null, 1, Date.now() - 1000), 1: graded(null, 4, Date.now() - 1000) };
  assert.equal((await json(w, `${share}/progress`, { o: g.u, prog: vp })).status, 404); // a short link takes no progress
  const r = await (await merge(w, g.u, { src: x.id, title: 'Shared', cards: CARDS, prog: vp })).json();
  assert.equal(r.ok, true);
  assert.notEqual(r.id, x.id);
  assert.equal((await progOf(w, g.uid, r.id)).cards[1].g, 4);
  assert.equal(await w.state(A, `prog:${x.id}`), before);
  assert.deepEqual(await w.fromDimpy('line', { uid: A }), line);
  assert.equal((await w.req(x.path.replace(/\/progress$/, ''), { headers: { cookie: g.jar } })).status, 403);
});

test('T14: a share link is never added by itself; a signed-in viewer saves it with "save to my sets" on the sign-in cookie', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w, 'g-14', 'Gia');
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u'), jar = `__Host-o=${u}`;
  const x = await makeSet(w, u, jar, 'Shared', 'atp - energy\ndna - genes\nrna - copies');
  await w.post('/study', { u, act: 'share', v: `cards:${x.id}`, days: '7' });
  const share = (await (await w.req('/me', { headers: { cookie: jar } })).text()).match(/\/s\/[a-z0-9]{10}/)[0];
  // Logged out: no button, and no guest copy for the next sign-in to pick up.
  const out = await (await w.req(share)).text();
  assert.doesNotMatch(out, /id="saveBtn"/);
  assert.doesNotMatch(out, /"guest":true/);
  assert.match(out, /data-keep type="button">sign up free to save it/); // the press that keeps it for them
  // The owner on their own share link: no button.
  assert.doesNotMatch(await (await w.req(share, { headers: { cookie: jar } })).text(), /id="saveBtn"/);
  // Someone else signed in: the button, and their token is not in the page.
  const gp = await (await w.req(share, { headers: { cookie: g.jar } })).text();
  assert.match(gp, /id="saveBtn"/);
  assert.ok(!gp.includes(g.u.split('.')[3]));
  // The button's request: no token in the body, the cookie says whose.
  const vp = { 1: graded(null, 4, Date.now() - 1000) };
  const post = (cookie, origin = 'https://cramdeck.example') => w.req('/merge', { method: 'POST', headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ src: x.id, title: 'Shared', cards: CARDS, prog: vp }) });
  assert.equal((await post(null)).status, 403);
  assert.equal((await post(g.jar, 'https://evil.example')).status, 403);
  assert.equal(await w.state(g.uid, 'cardss'), null);
  const r = await (await post(g.jar)).json();
  assert.equal(r.ok, true);
  assert.notEqual(r.id, x.id);
  assert.match(await (await w.req('/study', { headers: { cookie: g.jar } })).text(), /Shared<\/a>/);
  assert.equal((await progOf(w, g.uid, r.id)).cards[1].g, 4);
  // A community deck is still a guest deck when logged out, and not when signed in.
  await w.post('/study', { u, act: 'publish', v: x.id, subject: 'Biology' });
  const deckId = w.env.INDEX.db.prepare('SELECT id FROM library').get().id;
  assert.match(await (await w.req(`/community/study.${deckId}`)).text(), /"guest":true/);
  assert.match(await (await w.req(`/community/study.${deckId}`, { headers: { cookie: g.jar } })).text(), /"guest":false/);
  // The sets page sends a share link's deck (24 hex) only when they pressed save on it.
  assert.ok((await (await w.req('/study', { headers: { cookie: g.jar } })).text()).includes('if(K.length>24&&!d.keep)continue;'));
});

test('T12: 300 cards with full logs merge in under 2 seconds; the largest deck fits in one request', async () => {
  const w = await world(GOOGLE_KEYS), g = await mockGoogleSignIn(w), t0 = Date.now() - 30 * 864e5;
  const big = (n, len) => `${n}`.padEnd(len, 'x');
  const card = () => { let c = null; for (let k = 0; k < 12; k++) c = graded(c, 3, t0 + k * 864e5); return { ...c, star: true }; };
  const cards = Array.from({ length: 300 }, (_, n) => ({ front: big(n, 300), back: big(n, 600) }));
  const prog = Object.fromEntries(cards.map((_, n) => [n, card()]));
  const body = JSON.stringify({ u: g.u, src: 'aaaaaaaaaaaa', title: 'Big', cards, prog, exam: '2027-06-01' });
  assert.ok(body.length < 1000000, `worst case body is ${body.length} characters`);
  const s = performance.now();
  const r = await (await w.req('/merge', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body })).json();
  const ms = performance.now() - s;
  assert.equal(r.ok, true);
  assert.ok(ms < 2000, `took ${ms} ms`);
  assert.equal(Object.keys((await progOf(w, g.uid, r.id)).cards).length, 300);
  console.log(`# 300-card merge: ${Math.round(ms)} ms, body ${body.length} characters`);
});

test('T13: sign-in, merge, a refused merge, sync and a failed login log nothing about the student', async () => {
  const said = [], keep = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(keep)) console[k] = (...a) => said.push(a.map(String).join(' '));
  let g;
  try {
    const w = await world(GOOGLE_KEYS);
    g = await mockGoogleSignIn(w, 'g-log', 'Lou');
    const cards = [{ front: 'MARKfront zebra', back: 'MARKback quokka' }, ...CARDS];
    await merge(w, g.u, { src: '222222222222', title: 'MARKtitle', cards, prog: { 0: graded(null, 3, Date.now() - 1000) } });
    await merge(w, g.u, { src: '222222222222', title: 'MARKtitle', cards, prog: {} }, 'https://evil.example');
    const x = await makeSet(w, g.u, g.jar, 'MARKset', 'MARKterm - MARKdef');
    await json(w, x.path, { o: g.u, prog: { 0: graded(null, 3, Date.now() - 1000) } });
    w.env.DIMPY.ask = async () => { throw new Error('down +12015550199'); };
    await w.req('/dimpyonboarding', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://cramdeck.example' }, body: 'phone=2015550199' });
  } finally { Object.assign(console, keep); }
  const all = said.join('\n');
  for (const bad of ['MARK', 'zebra', 'quokka', '@example.com', 'id_token', '2015550199', g.u, g.u.split('.')[3]]) assert.ok(!all.includes(bad), `logged ${bad}`);
});
