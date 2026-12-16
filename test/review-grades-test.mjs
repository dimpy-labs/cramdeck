import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cardsHtml } from '../src/cards.js';

// The scheduler slice of the set page script, run on its own (as in cards-test.mjs). Fixtures: the QA kit's study-logic-tests.md,
// computed with fsrs 6.3.4 (steps 1m then 10m, relearn 10m, 90% retention, no fuzz, max 36500 days).
const html = cardsHtml({ title: 't', cards: [{ front: 'a', back: 'b' }] }, 'n');
const ctx = { DAY: 864e5 };
vm.runInNewContext(`${html.slice(html.indexOf('const __name='), html.indexOf('const due='))};Object.assign(this,{review,sched,ivLabel,ivSay,keep,unkeep,pushU})`, ctx);
const plain = (o) => JSON.parse(JSON.stringify(o)); // out of the vm's realm, so deepEqual compares values
const { ivLabel, ivSay, pushU } = ctx, sched = (...a) => plain(ctx.sched(...a)), keep = (...a) => plain(ctx.keep(...a)), unkeep = (...a) => plain(ctx.unkeep(...a));
const DAY = 864e5, MIN = 6e4, T0 = Date.parse('2026-01-15T12:00:00Z');
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`);
const c1 = sched(null, 3, T0), c2 = sched(c1, 3, c1.due); // SL-F05, SL-F06

test('a new card: again 1m, hard 5m30s, good 10m (step 2), easy 8 days (SL-F01 to F04, F18)', () => {
  const [a, h, g, e] = [1, 2, 3, 4].map((k) => sched(null, k, T0));
  assert.deepEqual([a.st, a.step, a.due - T0], [1, 0, MIN]);
  near(a.s, 0.212, 'S'); near(a.d, 6.4133, 'D');
  assert.deepEqual([h.st, h.step, h.due - T0], [1, 0, 330000]);
  near(h.s, 1.2931, 'S'); near(h.d, 5.112170705601056, 'D');
  assert.deepEqual([g.st, g.step, g.due - T0], [1, 1, 10 * MIN]);
  near(g.s, 2.3065, 'S'); near(g.d, 2.118103970459016, 'D');
  assert.equal(e.st, undefined);
  assert.deepEqual([e.ivl, e.due - T0], [8, 8 * DAY]);
  near(e.s, 8.2956, 'S'); near(e.d, 1, 'D');
  assert.deepEqual([a, h, g, e].map((x) => ivLabel(x.due - T0)), ['1m', '6m', '10m', '8d']);
});

test('good at each due: 10 minutes, then 2, 11 and 46 days (SL-F05 to F08)', () => {
  near(c1.s, 2.3065, 'S'); near(c1.d, 2.118103970459016, 'D');
  assert.equal(c2.st, undefined);
  assert.equal(c2.ivl, 2);
  assert.equal(c2.due, Date.parse('2026-01-17T12:10:00Z'));
  near(c2.s, 2.3065, 'S'); near(c2.d, 2.111214235785395, 'D');
  const c3 = sched(c2, 3, c2.due), c4 = sched(c3, 3, c3.due);
  assert.deepEqual([c3.ivl, c4.ivl], [11, 46]);
  near(c3.s, 10.971048263078135, 'S'); near(c3.d, 2.1043313908464483, 'D');
  near(c4.s, 46.316858440073425, 'S'); near(c4.d, 2.0974554287524403, 'D');
  assert.equal(c4.due, Date.parse('2026-03-15T12:10:00Z'));
});

test('from SL-F06 at its due: again relearns in 10m, hard 8, good 11, easy 19 days (SL-F09 to F12)', () => {
  const now = c2.due, [a, h, g, e] = [1, 2, 3, 4].map((k) => sched(c2, k, now));
  assert.deepEqual([a.st, a.step, a.lapses, a.due], [3, 0, 1, now + 600000]);
  near(a.s, 0.6077016626638644, 'S'); near(a.d, 7.392238132342694, 'D');
  assert.deepEqual([h.ivl, g.ivl, e.ivl], [8, 11, 19]);
  near(h.s, 7.517359325415191, 'S'); near(h.d, 4.748284761594571, 'D');
  near(g.s, 10.971048263078135, 'S');
  near(e.s, 18.534332441919037, 'S'); near(e.d, 1, 'D');
  assert.deepEqual([a, h, g, e].map((x) => ivLabel(x.due - now)), ['10m', '8d', '11d', '19d']);
  assert.ok(a.s < c2.s); // SL-P09: the lapse lowers S
});

test('relearning: good comes back in 1 day, again stays 10m with one lapse, hard is 15m (SL-F13, L01, L02)', () => {
  const r = sched(c2, 1, c2.due), now = r.due;
  const g = sched(r, 3, now);
  assert.deepEqual([g.st, g.step, g.ivl, g.lapses], [undefined, undefined, 1, 1]);
  near(g.s, 0.6597976257475758, 'S'); near(g.d, 7.38007426350719, 'D');
  assert.equal(ivLabel(g.due - now), '1d');
  const a = sched(r, 1, now);
  assert.deepEqual([a.st, a.step, a.lapses, a.due - now], [3, 0, 1, 10 * MIN]);
  const h = sched(r, 2, now);
  assert.deepEqual([h.st, h.due - now], [3, 15 * MIN]);
});

test('learning step 2: again goes back to 1m, hard stays at 10m', () => {
  const a = sched(c1, 1, c1.due), h = sched(c1, 2, c1.due);
  assert.deepEqual([a.st, a.step, a.due - c1.due], [1, 0, MIN]);
  assert.deepEqual([h.st, h.step, h.due - c1.due], [1, 1, 10 * MIN]);
});

test('easy four times, 20 agains, and an overdue good (SL-F14, F15, F16)', () => {
  let c = null, t = T0;
  const ivls = [], ss = [];
  for (let k = 0; k < 4; k++) { c = sched(c, 4, t); ivls.push(c.ivl); ss.push(c.s); near(c.d, 1, 'D'); t = c.due; }
  assert.deepEqual(ivls, [8, 66, 397, 1875]);
  near(ss[1], 65.62422616189994, 'S'); near(ss[2], 396.7750233497581, 'S'); near(ss[3], 1874.9169554074524, 'S');
  c = null; t = T0;
  for (let k = 0; k < 20; k++) { c = sched(c, 1, t); assert.equal(c.due - t, MIN); t = c.due; }
  near(c.s, 0.001, 'S'); near(c.d, 9.977995705867041, 'D');
  const late = sched(c2, 3, Date.parse('2026-01-27T12:10:00Z'));
  assert.equal(late.ivl, 27);
  near(late.s, 27.097391374722992, 'S');
});

test('properties: replay is identical, again < hard < good < easy, S and D stay in range, 36500 days at most', () => {
  const hist = [3, 3, 1, 2, 4, 3, 1, 3];
  const play = () => { let c = null, t = T0; for (const g of hist) { c = sched(c, g, t); t = c.due; } return plain(c); };
  assert.deepEqual(play(), play()); // SL-P01
  for (const [c, now] of [[null, T0], [c2, c2.due]]) {
    const d = [1, 2, 3, 4].map((g) => sched(c, g, now).due);
    assert.ok(d[0] < d[1] && d[1] < d[2] && d[2] < d[3], `SL-P02 ${d}`);
  }
  let seed = 7, c = null, t = T0;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 300; k++) { // SL-P04
    c = sched(c, 1 + Math.floor(rnd() * 4), t);
    assert.ok(Number.isFinite(c.s) && c.s >= 0.001 && c.d >= 1 && c.d <= 10, `step ${k}: ${c.s} ${c.d}`);
    t = c.due + Math.floor(rnd() * 3 * DAY);
  }
  const big = sched({ s: 36400, d: 5, last: T0, ivl: 36400, due: T0 + 36400 * DAY }, 4, T0 + 3000 * DAY);
  assert.equal(big.ivl, 36500);
});

test('a preview writes nothing: the card handed in is unchanged', () => {
  for (const c of [c1, c2, sched(c2, 1, c2.due)]) {
    const copy = plain(c);
    for (const g of [1, 2, 3, 4]) sched(c, g, c.due);
    assert.deepEqual(plain(c), copy);
  }
});

test('interval labels are one unit, the way Anki prints them, and say it in words for screen readers', () => {
  // The unit comes from the exact gap, then the amount is rounded. Each row ends and starts on a unit change.
  const H = 36e5, MO = 365 * DAY / 12, Y = 365 * DAY;
  const cases = [[30e3, '<1m'], [MIN - 1, '<1m'], [MIN, '1m'], [5.5 * MIN, '6m'], [10 * MIN, '10m'], [15 * MIN, '15m'], [59.4 * MIN, '59m'], [59.5 * MIN, '60m'], [59.6 * MIN, '60m'], [H - 1, '60m'],
    [H, '1h'], [89 * MIN, '1h'], [90 * MIN, '2h'], [3 * H, '3h'], [23.4 * H, '23h'], [23.5 * H, '24h'], [23.6 * H, '24h'], [DAY - 1, '24h'],
    [DAY, '1d'], [35 * H, '1d'], [36 * H, '2d'], [4 * DAY, '4d'], [29.5 * DAY, '30d'], [30 * DAY, '30d'], [MO - 1, '30d'],
    [MO, '1mo'], [31 * DAY, '1mo'], [45 * DAY, '1mo'], [46 * DAY, '2mo'], [120 * DAY, '4mo'], [364 * DAY, '12mo'], [Y - 1, '12mo'],
    [Y, '1y'], [383 * DAY, '1y'], [383.25 * DAY, '1.1y'], [397 * DAY, '1.1y'], [438 * DAY, '1.2y'], [1875 * DAY, '5.1y'], [36500 * DAY, '100y+'],
    // SL-F19, the label boundaries in the QA kit's study-logic-tests.md.
    [59 * MIN, '59m'], [60 * MIN, '1h'], [23 * H, '23h'], [24 * H, '1d'], [1.4 * DAY, '1d'], [1.5 * DAY, '2d'], [29 * DAY, '29d'],
    [11 * MO, '11mo'], [11.5 * MO, '12mo'], [365 * DAY, '1y']];
  for (const [ms, want] of cases) assert.equal(ivLabel(ms), want, `${ms} ms`);
  assert.deepEqual([30e3, MIN, 5.5 * MIN, 59.5 * MIN, H, 23.5 * H, DAY, 30 * DAY, 45 * DAY, 364 * DAY, Y, 438 * DAY, 36500 * DAY].map(ivSay),
    ['less than a minute', '1 minute', '6 minutes', '60 minutes', '1 hour', '24 hours', '1 day', '30 days', '1 month', '12 months', '1 year', '1.2 years', 'more than 100 years']);
  // The spoken label always carries the same number and unit as the printed one.
  const UNIT = { m: 'minute', h: 'hour', d: 'day', mo: 'month', y: 'year' };
  for (const [ms] of cases) { const m = ivLabel(ms).match(/^([\d.]+)(mo|m|h|d|y)$/); if (m) assert.equal(ivSay(ms), `${m[1]} ${UNIT[m[2]]}${m[1] === '1' ? '' : 's'}`, `${ms} ms`); }
});

test('a grade stores its rating and a log of the last 12 reviews', () => {
  for (const g of [1, 2, 3, 4]) {
    const k = keep(null, sched(null, g, T0), g);
    assert.equal(k.g, g);
    assert.deepEqual(k.log.at(-1), [T0, g, 1]);
  }
  let c = null, t = T0;
  for (let k = 0; k < 20; k++) { c = keep(c, sched(c, 3, t), 3); t = c.due; }
  assert.equal(c.log.length, 12);
  assert.equal(keep({ star: true }, sched(null, 3, T0), 3).star, true);
});

test('the page has the review chip, undo, the grade bar and the review end panel, and keeps the two buttons', () => {
  const page = cardsHtml({ title: 't', cards: [{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }] }, 'n');
  for (const id of ['rvChip', 'rvN', 'undo', 'sbar', 'showA', 'grades', 'rvB', 'sr', 'btns', 'againIn', 'gotIn']) assert.match(page, new RegExp(`id="${id}"`), id);
  assert.deepEqual([...page.matchAll(/<button class="grade" type="button" data-g="(\d)"/g)].map((m) => m[1]), ['1', '2', '3', '4']);
  assert.doesNotMatch(page, new RegExp('[\\u2013\\u2014]'));
});

test('the two-grade paths store a rating too: know it is good (3), a miss is again (1)', () => {
  assert.match(html, /function spaced\(n,ok\)\{const was=S\[n\]\|\|\{\},g=ok\?3:1;S\[n\]=keep\(/);
});

test('undo puts back the state from before and marks the review undone; 10 deep', () => {
  const was = keep(c1, c2, 3), r = keep(was, sched(was, 1, c2.due), 1);
  assert.equal(r.lapses, 1);
  assert.equal(r.st, 3);
  const u = unkeep(was, r.last);
  const { log, ...rest } = u, { log: log0, ...rest0 } = was;
  assert.deepEqual(rest, rest0); // every field but the log is the state from before
  assert.equal(u.lapses, undefined);
  assert.equal(u.st, undefined);
  assert.deepEqual(log.at(-1), [r.last, 0]);
  assert.ok(!log.some(([t, g]) => t === r.last && g > 0));
  assert.deepEqual(log.slice(0, -1), log0);
  const fresh = unkeep(null, T0);
  assert.equal(fresh.s, undefined);
  assert.deepEqual(fresh.log, [[T0, 0]]);
  // 11 grades, then 10 undos each put back the state from before that grade; the 11th undo has nothing.
  const U = [], states = [];
  let c = null, t = T0;
  for (let k = 0; k < 11; k++) { const before = c && plain(c), g = 1 + (k % 4); c = keep(before, sched(before, g, t), g); pushU(U, { was: before, t, g }); states.push(before); t = c.due; }
  for (let k = 10; k >= 1; k--) {
    const e = U.pop();
    const back = unkeep(e.was, e.t), { log: _l, ...b } = back, { log: _m, ...s } = states[k];
    assert.deepEqual(b, s);
  }
  assert.equal(U.pop(), undefined);
  // Grade, undo, grade hard: the log holds the mark and only the new rating.
  const g1 = keep(null, sched(null, 3, T0), 3), un = unkeep(null, g1.last), g2 = keep(un, sched(un, 2, T0 + 1000), 2);
  assert.deepEqual(g2.log, [[T0, 0], [T0 + 1000, 2, 1]]);
  // The two-grade paths log k 0, and an exam date's limit rides along.
  assert.deepEqual(keep(null, sched(null, 3, T0), 3, 0, 6).log, [[T0, 3, 0, 6]]);
});
