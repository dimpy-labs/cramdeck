import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIndex } from './fakes.mjs';
import { teachBack, TEACH_SYSTEM } from '../src/teach.js';
import { putPage } from '../src/cards.js';

const env = async () => {
  const DB = fakeIndex();
  DB.db.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT)');
  const e = { DB };
  const id = await putPage(e, 'cards', { title: 'Bio', cards: [{ front: 'osmosis', back: 'water moving toward more solute' }] });
  return { e, id };
};

test('teach it back: off until switched on; graded by the AI with the card as data; 5 a week on Free', async () => {
  const { e, id } = await env();
  let asked;
  const llm = async (m) => { asked = m; return { content: '{"score":1,"feedback":"you have the direction right. say it is water, not salt, that moves."}' }; };
  assert.deepEqual(await teachBack(e, llm, { id, n: 0, text: 'salt moves to where there is more water' }, { on: false, paid: true }), { ok: false, why: 'off' });
  const r = await teachBack(e, llm, { id, n: 0, text: 'salt moves to where there is more water' }, { on: true, paid: true });
  assert.deepEqual(r, { ok: true, score: 1, feedback: 'you have the direction right. say it is water, not salt, that moves.' });
  assert.equal(asked[0].content, TEACH_SYSTEM);
  assert.deepEqual(JSON.parse(asked[1].content), { card: { term: 'osmosis', definition: 'water moving toward more solute' }, explanation: 'salt moves to where there is more water' });
  assert.equal(e.NO_TRAIN, true);
  for (let k = 0; k < 5; k++) assert.equal((await teachBack(e, llm, { id, n: 0, text: 'water moves toward solute' }, { on: true, paid: false })).ok, true);
  assert.equal((await teachBack(e, llm, { id, n: 0, text: 'water moves toward solute' }, { on: true, paid: false })).why, 'week');
  assert.equal((await teachBack(e, async () => ({ content: 'not json' }), { id, n: 0, text: 'water moves toward solute' }, { on: true, paid: true })).why, 'ai');
});
