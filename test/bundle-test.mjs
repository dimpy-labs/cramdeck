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
      export { PARSE_JS, DEVICE_JS } from './src/cards.js';`,
  },
  bundle: true, format: 'esm', keepNames: true, write: false, platform: 'neutral', mainFields: ['module', 'main'],
  plugins: [{ name: 'workers', setup(b) {
    b.onResolve({ filter: /^cloudflare:/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export class DurableObject {} export class WorkerEntrypoint {}' }));
  } }],
});
const { FSRS_JS, PARSE_JS, DEVICE_JS } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].contents).toString('base64')}`);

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
