// The help pages at /guides (src/guides.js), through the real Worker: found by search engines, a script only on the ones
// with a tool, and an unknown slug is a 404. What the tools do in a browser is in scripts/smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, CLERK_KEYS, mockClerkSignIn } from './fakes.mjs';
import { GUIDES } from '../src/guides.js';
import { perDay, PROMPT } from '../src/guidetools.js';
import { makeImporter } from '../src/importer.js';
import { parseCards, ANKI_JS } from '../src/cards.js';


const O = 'https://cramdeck.example';

test('each guide has its own title, description and canonical address, the date it was checked, and a script only with a tool', async () => {
  const { req } = await world();
  assert.deepEqual(GUIDES.map((g) => g.slug), ['flashcards-per-day', 'powerpoint-to-flashcards', 'flashcards-with-claude-or-chatgpt', 'free-quizlet-learn-alternative', 'print-flashcards-front-and-back', 'pdf-to-anki', 'export-quizlet-set', 'quizlet-to-anki', 'knowt-to-anki']);
  const titles = new Set(), descs = new Set();
  for (const path of ['/guides', ...GUIDES.map((g) => `/guides/${g.slug}`)]) {
    const r = await req(path), h = await r.text();
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(r.headers.get('x-robots-tag'), null, path);
    const tool = GUIDES.find((g) => path.endsWith(`/${g.slug}`))?.tool, csp = r.headers.get('content-security-policy');
    if (tool) {
      const n = csp.match(/script-src 'nonce-([0-9a-f]+)'/)[1];
      assert.equal(h.split('<script').length, 2, path);
      assert.ok(h.includes(`<script nonce="${n}">`), path);
      assert.equal(csp.includes("'wasm-unsafe-eval'"), Boolean(tool.reads), path);
    } else { assert.doesNotMatch(csp, /script-src/); assert.doesNotMatch(h, /<script/, path); }
    assert.doesNotMatch(h, /noindex|[\u2013\u2014]/, path);
    assert.ok(h.includes(`<link rel="canonical" href="${O}${path}">`), path);
    titles.add(h.match(/<title>([^<]+)</)[1]); descs.add(h.match(/<meta name="description" content="([^"]+)"/)[1]);
    if (path !== '/guides') {
      assert.match(h, /checked December 2026/, path);
      assert.match(h, tool === GUIDES[0].tool ? /id="cA" href="\/new"/ : /href="\/new\?(paste=1|upload=1|from=file)"/, path);
    }
  }
  assert.equal(titles.size, GUIDES.length + 1);
  assert.equal(descs.size, GUIDES.length + 1);
});

test('the learn guide keeps the set in this browser for a visitor, and sends it to the editor for someone signed in', async () => {
  const w = await world(CLERK_KEYS), u = (await mockClerkSignIn(w, 'user_lrn', 'Lee')).u, path = '/guides/free-quizlet-learn-alternative';
  const out = await (await w.req(path)).text(), inn = await (await w.req(path, { headers: { cookie: `__Host-o=${u}` } })).text();
  assert.match(out, /putOwn\(id/); assert.doesNotMatch(out, /onclick=give/);
  assert.match(inn, /onclick=give/); assert.doesNotMatch(inn, /putOwn|holdFor/);
});

test('the file for Anki has its two header lines, one card a line, and math in Anki\'s own marks', async () => {
  let blob, name;
  const a = { click() { name = this.download; } };
  new Function('document', 'URL', 'Blob', 'setTimeout', `${ANKI_JS};ankiFile('Bio: ch 1',[{front:'a\\tb',back:'one\\ntwo'},{front:'area',back:'$x^2$'}])`)(
    { createElement: () => a }, { createObjectURL: (b) => { blob = b; return 'blob:x'; }, revokeObjectURL() {} }, Blob, () => {});
  assert.equal(name, 'Bio ch 1.txt');
  assert.equal(await blob.text(), '#separator:tab\n#html:false\na b\tone two\narea\t\\(x^2\\)\n');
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

test('how many a day: today counts, exam day does not, days off are taken out, rounded up', () => {
  assert.deepEqual(perDay(120, '2027-01-04', '2027-01-18'), { left: 14, days: 14, per: 9 });
  assert.deepEqual(perDay(120, '2027-01-04', '2027-01-18', [0, 6]), { left: 14, days: 10, per: 12 });
  assert.deepEqual(perDay(5, '2027-01-04', '2027-01-05'), { left: 1, days: 1, per: 5 });
  assert.deepEqual(perDay(5, '2027-01-09', '2027-01-10', [6]), { left: 1, days: 0, per: 0 });
  assert.equal(perDay(5, '2027-01-04', '2027-01-04').left, 0);
  assert.equal(perDay(100, '2027-03-13', '2027-03-15').left, 2); // over the clock change
});

test('cards come out by the rules the PowerPoint and AI guides describe', () => {
  const im = makeImporter(), slide = (title, lines) => im.toCards([{ kind: 'slide', title, lines, extra: ['say this out loud'] }]);
  assert.deepEqual(slide('Key terms', ['osmosis - water moving across a membrane']).cards.map((c) => [c.front, c.back]), [['osmosis', 'water moving across a membrane']]);
  const r = slide('Mitochondria', ['Makes most of the ATP', 'Has two membranes']);
  assert.equal(r.cards.length, 1); assert.equal(r.cards[0].front, 'Mitochondria'); assert.deepEqual(r.left, ['say this out loud']);
  assert.deepEqual(slide('Dates', ['1914\twar begins', '1918\twar ends']).cards.map((c) => c.front), ['1914', '1918']);
  const html = GUIDES.find((g) => g.slug === 'flashcards-with-claude-or-chatgpt').body('https://x.example/mcp'), example = html.match(/<pre>([^<]+)<\/pre>/)[1];
  assert.deepEqual(parseCards(example).map((c) => [c.chapter, c.front]), [['active transport', 'active transport'], ['active transport', 'sodium potassium pump']]);
  assert.match(PROMPT, /term - definition/);
});

test('the exam date and days off go with a new set, signed in too, and bad ones are dropped', async () => {
  const w = await world(CLERK_KEYS), u = (await mockClerkSignIn(w, 'user_cal', 'Cal')).u, cookie = `__Host-o=${u}`;
  const to = async (q) => (await w.req(`/new${q}`, { headers: { cookie } })).headers.get('location');
  assert.equal(await to('?exam=2027-01-20&off=06'), '/study/new?exam=2027-01-20&off=06');
  assert.equal(await to('?from=file'), '/study/new?from=file');
  assert.equal(await to('?paste=quizlet'), '/study/new?paste=quizlet');
  assert.equal(await to('?exam=%22%3E&off=9&from=x'), '/study/new');
  const save = (f) => w.req('/study', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', cookie }, body: new URLSearchParams({ u, act: 'cards_new', v: '', title: 'Bio', cards: JSON.stringify([{ front: 'a', back: 'b' }]), ...f }) });
  await save({ exam: '2027-01-20', off: '06' });
  const id = (await (await w.req('/study', { headers: { cookie } })).text()).match(/data-more="([0-9a-f]{24})"/)[1];
  const page = await (await w.req(`/set/${id.slice(0, 8)}`, { headers: { cookie } })).text(), o = page.match(/"api":"([^"]+)"/)[1];
  assert.match(page, /"exam":"2027-01-20"/);
  const j = await (await w.req(`${o}/progress`, { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', cookie }, body: JSON.stringify({ o: u, prog: {} }) })).json();
  assert.deepEqual(j.plan.days, [0, 1, 1, 1, 1, 1, 0]);
  // The set page's first sync brings a newer plan that has a goal and no days yet. The days stay; turning one on sticks.
  const sync = async (plan) => (await (await w.req(`${o}/progress`, { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', cookie }, body: JSON.stringify({ o: u, prog: {}, plan }) })).json()).plan;
  assert.deepEqual((await sync({ at: Date.now() + 1000, goal: 1 })).days, [0, 1, 1, 1, 1, 1, 0]);
  assert.deepEqual((await sync({ at: Date.now() + 2000, days: [1, 1, 1, 1, 1, 1, 1] })).days, [1, 1, 1, 1, 1, 1, 1]);
});

test('a set of 300 long cards saves whole, signed in', async () => {
  const w = await world(CLERK_KEYS), u = (await mockClerkSignIn(w, 'user_big', 'Big')).u, cookie = `__Host-o=${u}`;
  const cards = JSON.stringify(Array.from({ length: 300 }, (_, k) => ({ front: `term ${k}`, back: '\u6c34 water; '.repeat(60) })));
  await w.req('/study', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', cookie }, body: new URLSearchParams({ u, act: 'cards_new', v: '', title: 'Big', cards }) });
  const home = await (await w.req('/study', { headers: { cookie } })).text(), id = home.match(/data-more="([0-9a-f]{24})"/)?.[1];
  assert.ok(id, 'the set was not saved');
  const page = await (await w.req(`/set/${id.slice(0, 8)}`, { headers: { cookie } })).text();
  assert.equal(page.match(/"front":"term \d+"/g).length, 300);
});
