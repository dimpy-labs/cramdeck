// No swearing and no profane names on Cramdeck (Ethan, 2026-11-18: "Make sure dimpy doesnt use any profantinies and
// doesnt accept any during the name onboarding proess"): the word lists Cramdeck checks profile names, crew names and
// published decks against.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badName, SWEAR, unswear } from '../src/profanity.js';

test('profane and joke names are turned down; real names that only look close pass', () => {
  for (const n of ['fuck', 'Sh1t', 'f.u.c.k', 's h i t', 'Bitch', 'nigga', 'Hitler', 'Ben Dover', 'Mike Hunt', 'big shit', 'Ass'])
    assert.ok(badName(n), n);
  for (const n of ['Dick', 'Dick Cummings', 'Hancock', 'Shital', 'Shitanshu', 'Assefa', 'Coon', 'Van Dyke', 'Niggemann', 'Cass', 'Bass',
    'Hellen', 'Dickson', 'Fukuda', 'Cockburn', 'Sexton', 'Butts', 'Rae', 'José', "Mary-Kate O'Neil"])
    assert.ok(!badName(n), n);
});

test('swear words are found as whole words only, and cut from text', () => {
  for (const t of ['that class is a pass', 'hello', 'a shell script', 'Hancock Hall at 3']) assert.ok(!SWEAR.test(t), t);
  for (const t of ['shit', 'fuck this class', 'what the hell']) assert.ok(SWEAR.test(t), t);
  assert.equal(unswear('ugh that sucks.\n\nwhat the hell, go to bed'), 'ugh that sucks.\n\nwhat the, go to bed');
});
