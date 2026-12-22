// The help pages at /guides (src/guides.js), through the real Worker: found by search engines, no script, and an unknown
// slug is a 404.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './fakes.mjs';
import { GUIDES } from '../src/guides.js';

const O = 'https://cramdeck.example';

test('each guide has its own title, description and canonical address, the date it was checked, and no script', async () => {
  const { req } = await world();
  assert.deepEqual(GUIDES.map((g) => g.slug), ['export-quizlet-set', 'quizlet-to-anki', 'knowt-to-anki']);
  const titles = new Set(), descs = new Set();
  for (const path of ['/guides', ...GUIDES.map((g) => `/guides/${g.slug}`)]) {
    const r = await req(path), h = await r.text();
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(r.headers.get('x-robots-tag'), null, path);
    assert.doesNotMatch(r.headers.get('content-security-policy'), /script-src/);
    assert.doesNotMatch(h, /<script|noindex|[\u2013\u2014]/, path);
    assert.ok(h.includes(`<link rel="canonical" href="${O}${path}">`), path);
    titles.add(h.match(/<title>([^<]+)</)[1]); descs.add(h.match(/<meta name="description" content="([^"]+)"/)[1]);
    if (path !== '/guides') {
      assert.match(h, /checked December 2026/, path);
      assert.match(h, /href="\/new\?(paste|upload)=1"/, path);
    }
  }
  assert.equal(titles.size, 4);
  assert.equal(descs.size, 4);
});

test('the guides are in the sitemap, allowed by robots.txt, listed at /guides and linked from the footer', async () => {
  const { req } = await world();
  const map = await (await req('/sitemap.xml')).text(), list = await (await req('/guides')).text();
  assert.ok(map.includes(`<loc>${O}/guides</loc>`));
  for (const g of GUIDES) {
    assert.ok(map.includes(`<loc>${O}/guides/${g.slug}</loc>`), g.slug);
    assert.ok(list.includes(`href="/guides/${g.slug}"`), g.slug);
  }
  assert.doesNotMatch(await (await req('/robots.txt')).text(), /Disallow: \/guides/);
  for (const path of ['/', '/community']) assert.match(await (await req(path)).text(), /<footer[^]*href="\/guides"/, path);
});

test('an unknown guide is a 404', async () => {
  const { req } = await world();
  for (const p of ['/guides/nope', '/guides/constructor', '/guides/', '/guides/quizlet-to-anki/x', '/guides/Quizlet-To-Anki']) assert.equal((await req(p)).status, 404, p);
});
