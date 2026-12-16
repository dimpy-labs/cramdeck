// The five ideas from the study site teardown (Ethan, 2026-11-24: "Build all 5"): the streak (server), and that the
// pages carry the streak chip, the paste preview, the back-in labels, the round-end next step and the exam plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { streakOf } from '../src/studysync.js';
import { studyHomeHtml } from '../src/studyhome.js';
import { cardsHtml } from '../src/cards.js';
import { world, A } from './fakes.mjs';

const days = (...d) => new Set(d);

test('a streak counts days in a row, waits for today, and one missed day is covered by the free freeze', () => {
  assert.equal(streakOf(days(), '2026-11-24').n, 0);
  assert.deepEqual(streakOf(days('2026-11-22', '2026-11-23', '2026-11-24'), '2026-11-24'), { n: 3, today: true, froze: false, week: [false, false, false, false, true, true, true] });
  // Not studied yet today: yesterday's streak still stands.
  assert.equal(streakOf(days('2026-11-22', '2026-11-23'), '2026-11-24').n, 2);
  // One missed day (the 22nd) is frozen; a second one inside the same week ends it.
  const r = streakOf(days('2026-11-18', '2026-11-20', '2026-11-21', '2026-11-23', '2026-11-24'), '2026-11-24');
  assert.equal(r.n, 4);
  assert.equal(r.froze, true);
  // Two days missed in a row: no freeze covers that.
  assert.equal(streakOf(days('2026-11-20', '2026-11-21'), '2026-11-24').n, 0);
});

test('studying records the hour, and the study home gets the streak', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }] });
  const u = new URL((await w.fromDimpy('link', { uid: A })).url).searchParams.get('u');
  const home = async () => (await w.req('/study', { headers: { cookie: `__Host-o=${u}` } })).text();
  assert.doesNotMatch(await home(), /id="streakBtn"/);
  const now = Date.now();
  const r = await w.req(`${new URL(made.url).pathname}/progress`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify({ o: u, prog: { 0: { s: 3, d: 5, last: now, ivl: 3, due: now + 3 * 864e5 } } }) });
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(await w.state(A, 'study_hours')).length, 1);
  assert.match(await home(), /id="streakBtn"[^>]*><b>1 <small>day in a row/);
});

test('the study home shows the streak tile and its details, and the editor has the paste preview', async () => {
  const { editorHtml } = await import('../src/studyhome.js');
  assert.match(editorHtml({}, 'u', 'n'), /id="prev"/);
  const h = studyHomeHtml({ name: 'Rae', today: '2026-11-24', sets: [{ id: 'a'.repeat(24), title: 'Bio', n: 2, url: 'https://x/cards/t', cards: [] }], streak: { n: 7, today: false, froze: true, week: [true, true, false, true, true, true, true] } }, 'u', 'n');
  assert.match(h, /id="streakBtn"[^>]*><b>7 <small>days in a row/);
  assert.match(h, /<h2 id="skH">7 day streak<\/h2>/);
  assert.match(h, /a week straight\. nice\. study any set today to keep it going\./);
  assert.match(h, /your free freeze covered it/);
  assert.doesNotMatch(studyHomeHtml({ today: '2026-11-24', sets: [], streak: { n: 0, week: [] } }, 'u', 'n'), /id="streakBtn"/);
});

test('the set page has back-in labels, a next step after a round and the exam plan', () => {
  const h = cardsHtml({ title: 't', exam: '2030-01-01', cards: [{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }] }, 'n');
  for (const id of ['againIn', 'gotIn', 'nextMode', 'planPanel', 'catch', 'days', 'finalChip']) assert.match(h, new RegExp(`id="${id}"`));
  assert.match(h, /back in '\+v\+' days/);
});
