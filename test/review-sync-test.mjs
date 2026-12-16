// Review's sync: the rating, a short review log and undo marks ride along with each card, a review they undid never
// comes back from another device, the server's clock caps times from the future, and "review on" follows the set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A } from './fakes.mjs';
import { sched, review } from '../src/fsrs.js';

const json = (w, path, body) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify(body) });
async function setup(title = 'Bio') {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title, cards: [{ front: 'atp', back: 'energy' }, { front: 'dna', back: 'genes' }] });
  const o = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const path = `${new URL(made.url).pathname}/progress`;
  return { w, o, path, sync: async (body) => (await json(w, path, { o, ...body })).json() };
}

test('progress in the old shape comes back exactly as before', async () => {
  const { sync } = await setup();
  await sync({ prog: { 0: { s: 2.3, d: 5, last: 2000, ivl: 2, due: 9e12 } }, exam: '2026-12-08' });
  const r = await sync({ prog: { 0: { s: 0.2, d: 7, last: 1000, ivl: 0, due: 1000 }, 1: { s: 2.3, d: 5, last: 3000, ivl: 2, due: 9e12, star: true } } });
  assert.deepEqual(r, { cards: { 0: { s: 2.3, d: 5, last: 2000, ivl: 2, due: 9e12 }, 1: { s: 2.3, d: 5, last: 3000, ivl: 2, due: 9e12, star: true } }, exam: '2026-12-08', plan: null, mode: null });
});

const X1 = { s: 2.3, d: 5, last: 300, ivl: 2, due: 300 + 2 * 864e5, g: 3, log: [[100, 3], [300, 3]] };
const X2 = { s: 10, d: 5, last: 500, ivl: 11, due: 500 + 11 * 864e5, g: 3, log: [[100, 3], [300, 3], [500, 3]] };
const UNDONE = { s: 2.3, d: 5.1, last: 100, ivl: 0, due: 100 + 6e5, st: 1, step: 1, g: 3, log: [[100, 3], [300, 0], [500, 0]] };

test('an undone review never comes back: stale devices lose to the undo marks, and the marks spread', async () => {
  const { sync } = await setup();
  await sync({ prog: { 0: X2 } });
  let r = await sync({ prog: { 0: UNDONE } });
  assert.deepEqual(r.cards[0], UNDONE);
  r = await sync({ prog: { 0: X2 } }); // another device that never saw the undo
  assert.deepEqual(r.cards[0], UNDONE);
  r = await sync({ prog: { 0: X1 } });
  assert.deepEqual(r.cards[0], UNDONE);
  // A real review after that still wins, and keeps the marks.
  const later = { s: 3, d: 5, last: 700, ivl: 3, due: 700 + 3 * 864e5, g: 4, log: [...UNDONE.log, [700, 4]] };
  r = await sync({ prog: { 0: later } });
  assert.deepEqual(r.cards[0], later);
});

test('undoing a first review leaves the card new, with the mark', async () => {
  const { sync } = await setup();
  await sync({ prog: { 1: { s: 2.3, d: 2.1, last: 900, ivl: 0, due: 900 + 6e5, st: 1, step: 1, g: 3, log: [[900, 3]] } } });
  const r = await sync({ prog: { 1: { log: [[900, 0]] } } });
  assert.deepEqual(r.cards[1], { log: [[900, 0]] });
  assert.deepEqual((await sync({ prog: { 1: { s: 2.3, d: 2.1, last: 900, ivl: 0, due: 900 + 6e5, g: 3, log: [[900, 3]] } } })).cards[1], { log: [[900, 0]] });
});

test('only known fields and values are kept', async () => {
  const { sync } = await setup();
  const base = { s: 1, d: 5, last: 1000, ivl: 1, due: 2000 };
  const r = await sync({ prog: { 0: { ...base, g: 7, st: 2, step: 5, lapses: -1, log: [['x', 3], [5, 9], 'junk'], junk: 1 }, 1: { ...base, g: 2, st: 3, step: 0, lapses: 2 } } });
  assert.deepEqual(r.cards, { 0: base, 1: { ...base, g: 2, st: 3, step: 0, lapses: 2 } });
});

test('a review time from the future is set to the server\'s now', async () => {
  const { sync } = await setup();
  const t0 = Date.now(), ahead = t0 + 864e5;
  const r = await sync({ prog: { 0: { s: 1, d: 5, last: ahead, ivl: 1, due: ahead + 864e5, g: 3, log: [[ahead, 3]] } } });
  const c = r.cards[0];
  assert.ok(c.last >= t0 && c.last <= Date.now(), String(c.last - t0));
  assert.equal(c.log[0][0], c.last);
  assert.equal(c.due - c.last, 864e5);
  // Within 5 minutes is left alone.
  const soon = Date.now() + 60000;
  assert.equal((await sync({ prog: { 1: { s: 1, d: 5, last: soon, ivl: 1, due: soon, log: [[soon, 3]] } } })).cards[1].last, soon);
});

test('two undos in a row on one card, before any sync: the card is new again with both marks, and stays that way', async () => {
  const { sync } = await setup();
  const twice = { s: 2.3, d: 2.1, last: 300, ivl: 2, due: 300 + 2 * 864e5, g: 3, log: [[100, 3, 1], [300, 3, 1]] };
  await sync({ prog: { 0: twice } });
  const both = { log: [[100, 0], [300, 0]] };
  assert.deepEqual((await sync({ prog: { 0: both } })).cards[0], both);
  assert.deepEqual((await sync({ prog: { 0: twice } })).cards[0], both); // a device that never saw the undos
});

test('two devices grade the same card from the same state: the server replays both, in time order', async () => {
  const { sync } = await setup();
  const t0 = Date.parse('2026-01-15T12:00:00Z'), c1 = sched(null, 3, t0);
  const base = { ...sched(c1, 3, c1.due), g: 3, log: [[t0, 3, 1], [c1.due, 3, 1]] };
  const tA = base.due, tB = tA + 36e5;
  await sync({ prog: { 0: { ...sched(base, 3, tA), g: 3, log: [...base.log, [tA, 3, 1]] } } });
  const r = await sync({ prog: { 0: { ...sched(base, 1, tB), g: 1, log: [...base.log, [tB, 1, 1]] } } });
  assert.deepEqual(r.cards[0], { ...sched(sched(base, 3, tA), 1, tB), g: 1, log: [...base.log, [tA, 3, 1], [tB, 1, 1]] });
  // B sends its own state again (its page dropped the answer): the replay holds.
  assert.deepEqual((await sync({ prog: { 0: { ...sched(base, 1, tB), g: 1, log: [...base.log, [tB, 1, 1]] } } })).cards[0], r.cards[0]);
  // The two-grade paths and an exam date's limit replay the way the page did them.
  const { sync: sync2 } = await setup();
  const a = review(null, 3, t0), b = review(null, 3, t0 + 1000);
  await sync2({ prog: { 1: { ...a, g: 3, log: [[t0, 3, 0]] } } });
  const r2 = await sync2({ prog: { 1: { ...b, ivl: 1, due: b.last + 864e5, g: 3, log: [[t0 + 1000, 3, 0, 1]] } } });
  const want = review(a, 3, t0 + 1000);
  assert.deepEqual(r2.cards[1], { ...want, ivl: 1, due: want.last + 864e5, g: 3, log: [[t0, 3, 0], [t0 + 1000, 3, 0, 1]] });
});

const T0 = Date.parse('2026-01-15T12:00:00Z'), C1 = sched(null, 3, T0), BASE = { ...sched(C1, 3, C1.due), g: 3, log: [[T0, 3, 1], [C1.due, 3, 1]] };

test('a device grades the same card twice before taking the merged answer: the other device\'s review still counts', async () => {
  const { sync } = await setup();
  const grade = (c, g, t) => ({ ...sched(c, g, t), g, log: [...c.log, [t, g, 1]] });
  const tA = BASE.due, tB = tA + 36e5, tC = tB + 864e5;
  await sync({ prog: { 0: BASE } });
  await sync({ prog: { 0: grade(BASE, 3, tA) } }); // device A: good
  const b1 = grade(BASE, 1, tB), b2 = grade(b1, 3, tC); // device B from the same state: again, then good a day later
  await sync({ prog: { 0: b1 } }); // the server replays A then B, and B's page never takes that answer
  const want = { ...[[3, tA], [1, tB], [3, tC]].reduce((c, [g, t]) => sched(c, g, t), BASE), g: 3, log: [...BASE.log, [tA, 3, 1], [tB, 1, 1], [tC, 3, 1]] };
  assert.deepEqual((await sync({ prog: { 0: b2 } })).cards[0], want);
  assert.deepEqual((await sync({ prog: { 0: b2 } })).cards[0], want); // sent again: it holds
});

test('one grade from a clock a day fast, sent three times: it counts once, and due keeps its interval', async () => {
  const { sync } = await setup();
  await sync({ prog: { 0: BASE } });
  const ahead = Date.now() + 864e5, sent = { ...sched(BASE, 1, ahead), g: 1, log: [...BASE.log, [ahead, 1, 1]] };
  for (let n = 0; n < 3; n++) {
    const c = (await sync({ prog: { 0: sent } })).cards[0];
    assert.deepEqual([c.s, c.d, c.lapses, c.due - c.last], [sent.s, sent.d, 1, sent.due - ahead]);
    assert.ok(c.last <= Date.now());
  }
});

test('13 reviews of one card without a sync: the device\'s state comes back whole', async () => {
  const { sync } = await setup();
  await sync({ prog: { 0: BASE } });
  let c = BASE;
  for (let n = 1; n <= 13; n++) { const t = BASE.due + n * 864e5, g = (n % 4) + 1; c = { ...sched(c, g, t), g, log: [...c.log, [t, g, 1]].slice(-12) }; }
  assert.deepEqual((await sync({ prog: { 0: c } })).cards[0], c);
});

test('two devices grade the same card, with old log entries: the newer state comes back whole, and the log has both ratings', async () => {
  const { sync } = await setup();
  const a = { s: 10.97, d: 2.1, last: 1000, ivl: 11, due: 1000 + 11 * 864e5, g: 3, log: [[1000, 3]] };
  const b = { s: 0.61, d: 7.39, last: 2000, ivl: 0, due: 2000 + 6e5, g: 1, st: 3, step: 0, lapses: 1, log: [[2000, 1]] };
  await sync({ prog: { 0: a } });
  const r = await sync({ prog: { 0: b } });
  assert.deepEqual(r.cards[0], { ...b, log: [[1000, 3], [2000, 1]] });
});

test('"review on" follows the set; anything but true or false is ignored; a fresh set has none', async () => {
  const { w, o, sync } = await setup();
  assert.equal((await sync({ prog: {}, rv: true })).rv, true);
  assert.equal((await sync({ prog: {} })).rv, true);
  assert.equal((await sync({ prog: {}, rv: 'yes' })).rv, true);
  assert.equal((await sync({ prog: {}, rv: false })).rv, false);
  const other = await w.fromDimpy('cards', { uid: A, title: 'Chem', cards: [{ front: 'a', back: 'b' }] });
  const r = await (await json(w, `${new URL(other.url).pathname}/progress`, { o, prog: {} })).json();
  assert.equal('rv' in r, false);
});

test('300 cards with full logs fit under the progress size cap', () => {
  const t = 1768478400000, card = { s: 12.345678901234567, d: 5.123456789012345, last: t, ivl: 36500, due: t + 36500 * 864e5, g: 3, st: 3, step: 1, lapses: 9999, star: true, log: Array.from({ length: 12 }, (_, k) => [t + k, 3, 1, 36500]) };
  const body = { o: 'x'.repeat(140), prog: Object.fromEntries(Array.from({ length: 300 }, (_, k) => [k, card])), exam: '2026-12-08', plan: { at: t, days: [1, 1, 1, 1, 1, 1, 0], goal: 30 }, mode: 'flip', rv: true };
  assert.ok(JSON.stringify(body).length < 200000);
});
