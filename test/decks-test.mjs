// The starter decks in decks/: every file has the right shape, fits the card limits in src/cards.js, and its cards can
// be told apart in a multiple choice test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cleanCards } from '../src/cards.js';
import { mathHtml } from '../src/math.js';

const dir = new URL('../decks/', import.meta.url);
// The public copy of the code ships without the decks.
const files = !existsSync(dir) ? [] : readdirSync(dir).filter((f) => f.endsWith('.json'));
const norm = (t) => t.normalize('NFKD').toLowerCase().replace(/\s+/g, ' ').replace(/[.?!]+$/, '').trim();
const dups = (l) => l.filter((x, i) => l.indexOf(x) !== i);

test('there are starter decks', { skip: !existsSync(dir) }, () => assert.ok(files.length));

for (const f of files) test(`starter deck ${f}`, () => {
  const text = readFileSync(new URL(f, dir), 'utf8');
  const d = JSON.parse(text);
  assert.match(f, /^[a-z0-9]+(-[a-z0-9]+)*\.json$/);
  assert.deepEqual(Object.keys(d).sort(), ['cards', 'chapters', 'checked', 'sources', 'subject', 'title']);
  assert.ok(d.title.trim() && d.title.length <= 80, 'title is 1 to 80 characters');
  assert.ok(d.subject.trim() && d.subject.length <= 40, 'subject is 1 to 40 characters');
  assert.match(d.checked, /^\d{4}-\d\d-\d\d$/);
  assert.ok(d.sources.length && d.sources.every((u) => new URL(u).protocol === 'https:'), 'sources are https links');
  assert.doesNotMatch(text, /[\u2013\u2014]/, 'no em or en dashes');

  assert.ok(d.cards.length >= 30 && d.cards.length <= 60, `30 to 60 cards, not ${d.cards.length}`);
  // cleanCards is what a deck goes through on its way in: nothing may be cut, trimmed or dropped.
  assert.deepEqual(cleanCards(d.cards), d.cards);
  assert.deepEqual(dups(d.cards.map((c) => norm(c.front))), [], 'no front twice');
  assert.deepEqual(dups(d.cards.map((c) => norm(c.back))), [], 'no back twice');
  for (const c of d.cards) for (const t of [c.front, c.back]) assert.doesNotMatch(mathHtml(t) || '', /katex-error/, t);

  assert.ok(d.chapters.length >= 3 && d.chapters.length <= 6, '3 to 6 chapters');
  // The chapters the cards name, in card order, are the listed ones: none missing, none split in two.
  assert.deepEqual(d.cards.map((c) => c.chapter).filter((c, i, l) => c !== l[i - 1]), d.chapters);
});
