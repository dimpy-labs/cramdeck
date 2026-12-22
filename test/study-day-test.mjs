// The study day is the calendar day on their own clock, starting at midnight, through clock changes and in any time
// zone (Ethan, 2026-11-24).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { studyDay, streakOf } from '../src/studysync.js';

const NY = 'America/New_York', day = (iso, tz = NY) => studyDay(Date.parse(iso), tz);

test('the study day turns at midnight', () => {
  assert.equal(day('2027-01-16T04:59:59Z'), '2027-01-15'); // 11:59:59 PM
  assert.equal(day('2027-01-16T05:00:00Z'), '2027-01-16'); // midnight
  assert.equal(day('2027-01-16T06:00:00Z'), '2027-01-16'); // 1 AM is the new day
  assert.equal(day('2027-01-16T08:59:00Z'), '2027-01-16'); // 3:59 AM
});

test('clock changes: the skipped and the repeated hour stay in one day, and midnight comes once', () => {
  assert.equal(day('2027-03-14T04:59:00Z'), '2027-03-13'); // 11:59 PM EST
  for (const t of ['2027-03-14T05:00:00Z', '2027-03-14T06:59:00Z', '2027-03-14T07:00:00Z', '2027-03-15T03:59:00Z']) assert.equal(day(t), '2027-03-14', t); // 3 AM EDT follows 1:59 AM EST
  assert.equal(day('2027-03-15T04:00:00Z'), '2027-03-15'); // midnight EDT
  for (const t of ['2027-11-07T04:00:00Z', '2027-11-07T05:30:00Z', '2027-11-07T06:30:00Z', '2027-11-08T04:59:00Z']) assert.equal(day(t), '2027-11-07', t); // 1:30 AM twice
  assert.equal(day('2027-11-08T05:00:00Z'), '2027-11-08'); // midnight EST
});

test('another time zone follows its own midnight', () => {
  assert.equal(day('2027-01-15T14:59:00Z', 'Asia/Tokyo'), '2027-01-15');
  assert.equal(day('2027-01-15T15:00:00Z', 'Asia/Tokyo'), '2027-01-16');
});

test('a 1 AM session counts for the new day in the streak', () => {
  const hours = ['2027-01-14T15:00:00Z', '2027-01-16T06:00:00Z'].map((t) => Math.floor(Date.parse(t) / 36e5)); // 10 AM on the 14th, 1 AM on the 16th
  const days = new Set(hours.map((h) => studyDay(h * 36e5, NY)));
  const s = streakOf(days, day('2027-01-16T15:00:00Z'));
  assert.equal(s.today, true); // the 1 AM session is today
  assert.equal(s.n, 2); // the 14th and the 16th; the missed 15th is covered by the free freeze
  assert.equal(s.froze, true);
});
