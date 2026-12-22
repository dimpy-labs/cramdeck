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

test('a count of one takes the singular word', async () => {
  const set = { id: 'a'.repeat(24), title: 'Bio', n: 1, due: 1, url: 'https://x/cards/t', cards: [] };
  const home = studyHomeHtml({ today: '2026-11-24', sets: [set], streak: { n: 0, week: [] } }, 'u', 'n');
  assert.match(home, /card to study today, about 1 minute(?!s)/);
  assert.match(home, /<span>card known across your sets<\/span>/);
  assert.match(studyHomeHtml({ today: '2026-11-24', sets: [{ ...set, n: 9, due: 9 }], streak: { n: 0, week: [] } }, 'u', 'n'), /about 3 minutes/);
  const h = cardsHtml({ title: 't', origin: 'https://x', cards: [{ front: 'a', back: 'b' }] }, 'n');
  assert.match(h, /content="1 flashcard, free/);
  // These two are written by the page's own script.
  assert.match(h, /cards\.length\+' question'\+\(cards\.length===1\?'':'s'\)/);
  assert.equal(h.split("left+' pair'+(left===1?'':'s')").length, 3);
  const { crewHtml } = await import('../src/crewshtml.js');
  const crew = { id: 'abc123', name: 'orgo', code: 'xyz', owner: 'u1' };
  assert.match(crewHtml({ crew, members: [{ uid: 'u1', name: 'Rae' }], decks: [{ id: 'd1', title: 'Bio', n: 1, by: 'Rae', owner: 'u1' }] }, { me: 'u1', link: 'https://x/j' }), /<small>1 card · added by Rae</);
});
