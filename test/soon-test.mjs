import test from 'node:test';
import assert from 'node:assert/strict';
import soon from '../src/soon.js';

test('the coming soon Worker: the name, one line and "coming soon"; no sign-in, the icon, and everything else goes home', async () => {
  const get = (p, method = 'GET') => soon.fetch(new Request(`https://cramdeck.fyi${p}`, { method }), { PUBLIC_URL: 'https://cramdeck.fyi' });
  const home = await get('/');
  assert.equal(home.status, 200);
  const h = await home.text();
  assert.match(h, /know it by exam day\.<\/h1><p class="soon">coming soon<\/p>/);
  assert.doesNotMatch(h, /spaced review|mitochondria|walk in ready/); // less info (Ethan, 2026-11-23)
  assert.doesNotMatch(h, /dimpyonboarding|signin|href="\/privacy"/);
  assert.equal(home.headers.get('set-cookie'), null);
  assert.match(h, /rel="icon" href="\/favicon\.svg"/);
  assert.match(h, /property="og:image" content="https:\/\/cramdeck\.fyi\/og-image\.png"/);
  assert.equal((await get('/favicon.svg')).headers.get('content-type'), 'image/svg+xml; charset=utf-8');
  assert.equal((await get('/favicon.ico')).headers.get('content-type'), 'image/x-icon');
  assert.equal((await get('/apple-touch-icon.png')).headers.get('content-type'), 'image/png');
  assert.equal((await get('/og-image.png')).headers.get('content-type'), 'image/png');
  assert.equal((await get('/img/study-icon.png')).headers.get('content-type'), 'image/png');
  for (const p of ['/study', '/dimpyonboarding', '/community', '/privacy']) assert.equal((await get(p)).headers.get('location'), 'https://cramdeck.fyi/', p);
  assert.equal((await get('/', 'POST')).status, 405);
});
