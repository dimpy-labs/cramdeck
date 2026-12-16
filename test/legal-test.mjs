import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world } from './fakes.mjs';
import { PRIVACY, TERMS } from '../src/legaltext.js';
import { mdHtml } from '../src/legal.js';

const draft = (name) => readFileSync(new URL(`../legal/Active/${name} 2026-11-19 (Draft)/${name}.md`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('the pages show the drafts as they are in legal/Active (run npm run legal after editing them)', () => {
  assert.equal(PRIVACY, draft('Cramdeck Privacy Policy'));
  assert.equal(TERMS, draft('Cramdeck Terms of Service'));
});

test('/privacy and /terms answer, with every section, the tables, and the blanks marked', async () => {
  const { req } = await world();
  const p = await req('/privacy');
  assert.equal(p.status, 200);
  const h = await p.text();
  assert.equal((h.match(/<h2 /g) || []).length, 10);
  assert.equal((h.match(/<table>/g) || []).length, 2);
  // The mailing address is a link to /address, never in the page (Ethan, 2026-11-24).
  assert.match(h, /<a href="\/address" rel="nofollow">mailing address<\/a>/);
  assert.doesNotMatch(h, /MAILING ADDRESS/);
  assert.match(h, /Sachdeva Ventures L\.L\.C\. d\/b\/a Dimpy Labs<br>/);
  assert.match(h, /href="\/dimpyonboarding">sign in</);
  const t = await (await req('/terms')).text();
  assert.equal((t.match(/<h2 /g) || []).length, 12);
  assert.match(t, /meetdimpy@outlook\.com/);
  assert.doesNotMatch(t, /<mark>\[/);
  assert.doesNotMatch(h, /<mark>\[/);
  assert.match(await (await req('/')).text(), /href="\/privacy">privacy<\/a><a href="\/terms">terms<\/a>/); // the footer
});

test('the markdown is escaped, so nothing in a draft can run', () => {
  assert.equal(mdHtml('a <script> & **b**'), '<p>a &lt;script&gt; &amp; <b>b</b></p>');
  assert.equal(mdHtml('- one\n  more\n- two'), '<ul><li>one more</li><li>two</li></ul>');
});

test('/address shows the mailing address only after a real press of its button, never to a plain visit', async () => {
  const { addressToken, addressOk } = await import('../src/legal.js');
  const { req, post, env } = await world({ MAILING_ADDRESS: '1 Test Way | Suite 2 | Testville, NJ 00000' });
  const r = await req('/address');
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive, nosnippet');
  const page = await r.text();
  assert.doesNotMatch(page, /Test Way/); // a plain visit: the button only
  const [, t, s] = page.match(/name="t" value="(\d+)"><input type="hidden" name="s" value="([0-9a-f]+)"/);
  assert.doesNotMatch(await (await post('/address', { t, s })).text(), /Test Way/); // pressed too fast
  const ok = await addressToken(env.STATE_KEY, Date.now() - 5000);
  assert.match(await (await post('/address', { t: String(ok.t), s: ok.s })).text(), /Dimpy Labs<br>1 Test Way<br>Suite 2<br>Testville, NJ 00000<\/p>/);
  assert.doesNotMatch(await (await post('/address', { t: String(ok.t), s: 'f'.repeat(32) })).text(), /Test Way/); // forged
  assert.equal(await addressOk(env.STATE_KEY, Date.now() - 700000, (await addressToken(env.STATE_KEY, Date.now() - 700000)).s), false); // too old
  assert.match(await (await req('/robots.txt')).text(), /Disallow: \/address/);
});

test('/address with no mailing address set is a card that says to email Dimpy Labs', async () => {
  const { req } = await world();
  const h = await (await req('/address')).text();
  assert.match(h, /contact dimpy labs[^]*href="mailto:meetdimpy@outlook\.com/);
  assert.doesNotMatch(h, /MAILING ADDRESS|<form method="post" action="\/address"/);
});
