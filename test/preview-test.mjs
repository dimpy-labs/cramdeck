// What a texted Cramdeck link shows in a messaging app: the picture, a title and one line, read without a cookie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, A } from './fakes.mjs';

const og = (h, k) => (h.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)">`, 'g')) || []).map((m) => m.match(/content="([^"]*)"/)[1]);
const PIC = 'https://cramdeck.example/img/preview.png';
const shows = (h, title, desc) => {
  assert.deepEqual([og(h, 'og:title'), og(h, 'og:description'), og(h, 'og:image'), og(h, 'twitter:card')], [[title], [desc], [PIC], ['summary_large_image']]);
  assert.deepEqual([og(h, 'og:image:width'), og(h, 'og:image:height'), og(h, 'og:image:alt').length], [['1200'], ['630'], 1]);
  assert.ok(h.indexOf('og:image') < h.indexOf('<style>')); // some apps read only the start of a page
};
const CARDS = Array.from({ length: 32 }, (_, i) => ({ front: `cell ${i}`, back: `part ${i}` }));

test('the preview picture is a 1200x630 PNG under 150 KB, and robots.txt lets apps fetch it and the pages', async () => {
  const { req } = await world();
  const r = await req('/img/preview.png'), b = Buffer.from(await r.arrayBuffer());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1200, 630]);
  assert.ok(b.length < 150000);
  assert.deepEqual((await (await req('/robots.txt')).text()).match(/^Disallow: .*$/gm), ['Disallow: /address']);
});

test('the front page, /new and the community page show the picture', async () => {
  const { req } = await world();
  shows(await (await req('/')).text(), 'cramdeck', 'flashcards, learn, match and practice tests.');
  shows(await (await req('/new')).text(), 'make a flashcard set', 'type, paste or upload your notes and study right away. free, no sign-up.');
  shows(await (await req('/community')).text(), 'cramdeck community', 'Free flashcard decks for college classes. Search a class or topic, study any deck, or save a copy.');
});

test('a shared, published or crew link says what it is; a private set, its own link or a crew deck says nothing', async () => {
  const w = await world(), { req, env } = w;
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u'), cookie = `__Host-o=${u}`;
  const post = (path, f) => w.post(path, { u, ...f }, cookie);
  await post('/study', { act: 'cards_new', v: '', title: 'Bio "101" & <cells>', cards: JSON.stringify(CARDS) });
  const id = JSON.parse(await w.state(A, 'cardss'))[0].id, title = 'Bio &quot;101&quot; &amp; &lt;cells&gt;', line = '32 flashcards, free to study, no sign-up';

  const shut = await req(`/set/${id.slice(0, 8)}`), sh = await shut.text();
  assert.equal(shut.status, 403);
  assert.doesNotMatch(sh, /cells|property="og:/);
  const mine = await req(`/set/${id.slice(0, 8)}`, { headers: { cookie } });
  assert.equal(mine.status, 200);
  assert.doesNotMatch(await mine.text(), /property="og:/);

  await post('/study', { act: 'share', v: `cards:${id}`, days: '1' });
  const code = env.INDEX.db.prepare('SELECT code FROM share_links').get().code;
  const shared = await req(`/s/${code}`);
  assert.match(shared.headers.get('x-robots-tag'), /noindex/);
  shows(await shared.text(), title, line);

  await post('/study', { act: 'publish', v: id, subject: 'Bio' });
  const deck = env.INDEX.db.prepare('SELECT id FROM library').get().id;
  for (const p of [`/community/${deck}`, `/community/study.${deck}`]) shows(await (await req(p)).text(), title, line);

  const crew = (await post('/crews', { act: 'make', name: 'Bio <crew>' })).headers.get('location').split('?')[0];
  await post(crew, { act: 'add_deck', set: id });
  const row = env.INDEX.db.prepare('SELECT code FROM crews').get(), cd = env.INDEX.db.prepare('SELECT id FROM crew_decks').get().id;
  const join = await req(`/crews/join/${row.code}`), jh = await join.text();
  assert.match(join.headers.get('x-robots-tag'), /noindex/);
  assert.match(jh, /<h1>join Bio &lt;crew&gt;<\/h1>/); // the page itself names the crew to anyone with the link
  shows(jh, 'join Bio &lt;crew&gt;', 'a study crew on cramdeck, for sharing flashcard decks');
  assert.deepEqual(og(jh, 'og:url'), [`https://cramdeck.example/crews/join/${row.code}`]);
  assert.doesNotMatch(jh, /cells/);
  for (const p of [crew, `${crew}/study.${cd}`]) assert.equal((await req(p)).headers.get('location'), '/dimpyonboarding', p);
});
