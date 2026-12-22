// Fixes from the 2026-11-24 review: a reset that sticks, progress that follows its card through an edit, deleting an
// account only when its public data went too, the shared card parser, and a Google account's own time zone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A } from './fakes.mjs';
import { remapCards } from '../src/studysync.js';
import { parseCards, PARSE_JS } from '../src/cards.js';

const json = (w, path, body) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify(body) });

test('reset progress sticks: older reviews from any device are dropped, stars stay', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }, { front: 'dna', back: 'genes' }] });
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const prog = `${new URL(made.url).pathname}/progress`;
  const old = Date.now() - 864e5;
  await json(w, prog, { o: u, prog: { 0: { s: 5, d: 5, last: old, ivl: 4, due: old + 4 * 864e5, star: true }, 1: { s: 3, d: 5, last: old, ivl: 2, due: old } } });
  let r = await (await json(w, prog, { o: u, prog: { 0: { star: true }, 1: {} }, reset: Date.now() })).json();
  assert.deepEqual(r.cards, { 0: { star: true }, 1: {} });
  // A second device still holding the old progress can't bring it back; a review after the reset counts.
  const now = Date.now() + 5;
  r = await (await json(w, prog, { o: u, prog: { 0: { s: 5, d: 5, last: old, ivl: 4, due: old }, 1: { s: 1, d: 6, last: now, ivl: 1, due: now } } })).json();
  assert.deepEqual(r.cards, { 0: { star: true }, 1: { s: 1, d: 6, last: now, ivl: 1, due: now } });
});

test('an edit moves each card\'s progress with its term and drops removed cards', () => {
  const was = [{ front: 'a' }, { front: 'b' }, { front: 'c' }, { front: 'b' }];
  const now = [{ front: 'c' }, { front: 'b' }, { front: 'new' }, { front: 'b' }];
  assert.deepEqual(remapCards({ 0: { s: 1 }, 1: { s: 2 }, 2: { s: 3 }, 3: { s: 4 } }, was, now), { 0: { s: 3 }, 1: { s: 2 }, 3: { s: 4 } });
});

test('one card parser: tab first, quoted CSV, the earliest separator, only real Anki headers skipped', () => {
  const text = ['#separator:tab', 'on - off\tswitch', '"osmosis","water moving, toward more solute"', '"hello","say: hi"', 'term: a - b',
    '#1 cause: smoking', '<b>y</b>&nbsp;z - plain'].join('\n');
  assert.deepEqual(parseCards(text).map((c) => [c.front, c.back]), [['on - off', 'switch'], ['osmosis', 'water moving, toward more solute'],
    ['hello', 'say: hi'], ['term', 'a - b'], ['#1 cause', 'smoking'], ['y z', 'plain']]);
  assert.equal(parseCards(Array.from({ length: 310 }, (_, k) => `t${k} - d`).join('\n')).length, 300);
  // The editor runs the same code in the browser.
  const browser = new Function(`${PARSE_JS};return parseCards`)();
  assert.deepEqual(browser(text, 1e9), parseCards(text));
});

test('a Google account keeps the time zone its browser reports; a bad one is refused', async () => {
  const w = await world();
  const rae = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  assert.deepEqual(await (await json(w, '/prefs', { u: rae, tz: 'America/Los_Angeles' })).json(), { tz: 'America/Los_Angeles' });
  assert.deepEqual(await (await json(w, '/prefs', { u: rae, tz: 'Mars/Base' })).json(), { tz: 'America/Los_Angeles' });
});

test('logging out clears the offline copy on this browser', async () => {
  const w = await world();
  assert.equal((await w.post('/logout', {})).headers.get('clear-site-data'), '"cache", "storage"');
});
