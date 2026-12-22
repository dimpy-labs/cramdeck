import test from 'node:test';
import assert from 'node:assert/strict';
import { mathHtml, withMath, katexAsset } from '../src/math.js';

test('math and chemistry render; the text around them is escaped; links and raw HTML never render', () => {
  assert.equal(mathHtml('no math here'), null);
  const h = mathHtml(String.raw`area <b>is</b> $\pi r^2$`);
  assert.match(h, /^area &lt;b&gt;is&lt;\/b&gt; <span class="katex">/);
  assert.match(mathHtml(String.raw`$\ce{H2O}$`), /class="katex"/);
  assert.doesNotMatch(mathHtml(String.raw`$\href{javascript:alert(1)}{x}$`), /<a[\s>]|href=/);
  assert.doesNotMatch(mathHtml(String.raw`$\htmlId{x}{y}$ <img src=x onerror=1>`), /<img/);
  const { deck, math } = withMath({ title: 't', cards: [{ front: 'a', back: '$x$' }, { front: 'b', back: 'c' }] });
  assert.equal(math, true);
  assert.ok(deck.cards[0].bh && !deck.cards[0].fh && !deck.cards[1].bh);
});

test('only KaTeX\'s own stylesheet and fonts pass through', async () => {
  const asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); return new Response('x'); };
  assert.equal(await katexAsset('../../secret'), null);
  assert.equal(await katexAsset('fonts/evil.js'), null);
  const r = await katexAsset('fonts/KaTeX_Main-Regular.woff2');
  assert.equal(r.headers.get('content-type'), 'font/woff2');
  assert.deepEqual(asked, ['https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/fonts/KaTeX_Main-Regular.woff2']);
});
