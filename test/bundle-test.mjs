// Pages get some functions printed into them as text. Wrangler builds the Worker into one file first and renames names
// that two files share, so those printed scripts are only right if they survive that build. The other tests run the
// source files directly and cannot see it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as esbuild from 'esbuild';
import katex from 'katex';
import { mathHtml } from '../src/math.js';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const built = await esbuild.build({
  stdin: {
    resolveDir: root,
    contents: `export { default as app } from './src/worker.js';
      export { FSRS_JS } from './src/fsrs.js';
      export { SHARE_JS } from './src/frame.js';
      export { PARSE_JS, DEVICE_JS } from './src/cards.js';
      export { CALC } from './src/guidetools.js';`,
  },
  bundle: true, format: 'esm', keepNames: true, write: false, platform: 'neutral', mainFields: ['module', 'main'],
  plugins: [{ name: 'workers', setup(b) {
    b.onResolve({ filter: /^cloudflare:/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export class DurableObject {} export class WorkerEntrypoint {}' }));
  } }],
});
const { FSRS_JS, PARSE_JS, DEVICE_JS, SHARE_JS, CALC } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].contents).toString('base64')}`);

test('the scheduler printed into the set page runs after the build', () => {
  const { review, sched } = new Function(`${FSRS_JS}\nreturn { review, sched };`)();
  const now = Date.parse('2026-12-01T12:00:00Z');
  for (const g of [1, 2, 3, 4]) {
    const first = sched(null, g, now);
    assert.ok(first.due > now);
    assert.ok(sched(first, g, now + 3 * 864e5).due > now);
  }
  const known = review(null, 3, now);
  assert.equal(known.due, now + known.ivl * 864e5);
  assert.ok(review(known, 1, now + 864e5).s > 0);
});

test('the sum printed into the calculator guide runs after the build', () => {
  const perDay = new Function(`${CALC.js.slice(0, CALC.js.indexOf('const $='))}\nreturn perDay;`)();
  assert.deepEqual(perDay(120, '2027-01-04', '2027-01-18', [0, 6]), { left: 14, days: 10, per: 12 });
});

test('the card parser printed into the editor runs after the build', () => {
  const parse = new Function(`const __name=(f)=>f;${PARSE_JS}\nreturn parseCards;`)();
  assert.deepEqual(parse('## Cells\nATP, energy\n"Ribosome","builds proteins"\n<b>Osmosis</b>\twater'), [
    { front: 'ATP', back: 'energy', chapter: 'Cells' },
    { front: 'Ribosome', back: 'builds proteins', chapter: 'Cells' },
    { front: 'Osmosis', back: 'water', chapter: 'Cells' },
  ]);
});

test('the math code printed into a browser-kept set draws the same math after the build', () => {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const render = new Function(`${DEVICE_JS}\nreturn renderMath;`)();
  for (const t of ['plain', 'area <b>is</b> $\\pi r^2$', '$$x$$ and \\(y\\)', '$\\ce{H2O}$']) assert.equal(render(katex, esc, t), mathHtml(t));
});

// One press on share (src/frame.js SHARE_JS), after the build, in a stand-in browser. share: what the share sheet does.
async function pressShare({ share, copy = async () => {} }) {
  const said = [], sent = [], copied = [], asked = [];
  const nav = { clipboard: { writeText: async (t) => { await copy(); copied.push(t); } }, ...(share ? { share: async (d) => { sent.push(d); await share(sent.length); } } : {}) };
  const toast = (t, ms, act, fn) => said.push({ t, act, fn });
  const { shareLink, shareText } = new Function('navigator', 'toast', 'prompt', 'document', `${SHARE_JS}\nreturn { shareLink, shareText };`)(nav, toast, (m, v) => asked.push(v), { querySelector: () => ({ focus() {} }) });
  await shareLink('https://x.example/s/abc', shareText('bio 101, chapter 3', 32));
  return { said, sent, copied, asked };
}
const fails = (name) => async () => { throw Object.assign(new Error(name), { name }); };

test('share opens the share sheet with the link and a ready line; closing it says nothing', async () => {
  for (const share of [async () => {}, fails('AbortError')]) {
    const r = await pressShare({ share });
    assert.deepEqual(r.sent, [{ text: 'bio 101, chapter 3: 32 flashcards, free to study, no sign-up', url: 'https://x.example/s/abc' }]);
    assert.deepEqual([r.said, r.copied], [[], []]);
  }
});

test('share with the press used up offers one "send it" button; with no share sheet the link is copied', async () => {
  const late = await pressShare({ share: async (n) => { if (n === 1) await fails('NotAllowedError')(); } });
  assert.deepEqual([late.said.length, late.said[0].act, late.copied], [1, 'send it', []]);
  await late.said[0].fn();
  assert.deepEqual([late.sent.length, late.said.length], [2, 1]);
  // A browser that never allows it: the second press copies instead of asking for ever.
  const never = await pressShare({ share: fails('NotAllowedError') });
  await never.said[0].fn();
  assert.deepEqual([never.said[1].t, never.copied], ['link copied', ['https://x.example/s/abc']]);
  const none = await pressShare({});
  assert.deepEqual([none.said[0].t, none.copied], ['link copied', ['https://x.example/s/abc']]);
  const noCopy = await pressShare({ copy: fails('NotAllowedError') });
  assert.equal(noCopy.said[0].act, 'copy it');
  await noCopy.said[0].fn();
  assert.deepEqual(noCopy.asked, ['https://x.example/s/abc']);
});
