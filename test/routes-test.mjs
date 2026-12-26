// Cramdeck's pages through the real Worker and each account's own object: a set's own link opens only for its owner,
// the study page only with the owner's token, and deleting a set kills its links. Dimpy is faked behind the binding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world, A, B, signIn } from './fakes.mjs';

// A Dimpy member with one set Dimpy made in a text, and their study link.
async function member(cards = [{ front: 'atp', back: 'energy' }], title = 'Bio') {
  const w = await world();
  w.dimpy.answers.member = () => ({ name: 'Rae', tz: 'America/New_York', paid: true });
  const made = cards ? await w.fromDimpy('cards', { uid: A, title, cards, name: 'Rae' }) : null;
  const link = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url);
  const u = link.searchParams.get('u'), jar = `__Host-o=${u}`;
  return { ...w, made, link, u, jar, home: (p = '/study') => w.req(p, { headers: { cookie: jar } }) };
}

test('Dimpy calls in only through the RPC entrypoint, only with a member id and a known op; the kill switch stops it', async () => {
  const w = await world();
  // No public path: the old /dimpy/<op> address is a 404 from the internet.
  for (const op of ['link', 'cards', 'wipe']) assert.equal((await w.req(`/dimpy/${op}`, { method: 'POST', body: JSON.stringify({ uid: A }) })).status, 404, op);
  const { existsSync, readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8'), /export class CramdeckInternal extends WorkerEntrypoint \{\n[^]*?ask\(op, body\) \{ return fromDimpy\(cleanEnv\(this\.env\), op, body\); \}/);
  const prodToml = new URL('../wrangler.toml', import.meta.url);
  const toml = readFileSync(existsSync(prodToml) ? prodToml : new URL('../wrangler.example.toml', import.meta.url), 'utf8');
  assert.match(toml, /^main = "src\/worker\.js"$/m);
  if (existsSync(prodToml)) assert.match(toml, /binding = "DIMPY"\nservice = "dimpy-api"\nentrypoint = "DimpyInternal"/);
  assert.equal(await w.fromDimpy('google', { uid: A }), null); // a page op, not Dimpy's
  assert.equal(await w.fromDimpy('link', { uid: 'x' }), null);
  assert.equal(await w.fromDimpy('link', null), null);
  const { fromDimpy } = await import('../src/index.js');
  assert.equal(await fromDimpy({ ...w.env, PAUSED: '1' }, 'link', { uid: A }), null);
  assert.match((await w.fromDimpy('link', { uid: A })).url, /^https:\/\/cramdeck\.example\/study\?u=a{32}\.\d+\.[0-9a-f]{32}\.[0-9a-f]{32}$/);
});

test('a set Dimpy makes: its link opens only for its owner; a changed one opens nothing', async () => {
  const { req, post, made } = await member();
  assert.equal(made.ok, true);
  assert.equal(made.n, 1);
  const url = new URL(made.url);
  // Ethan, 2026-11-19: "Yes, owner only". Bare, the set's own link is private; with the owner's token it opens and
  // leaves a cookie after its confirm, which opens it bare after; another account's token doesn't.
  assert.equal((await req(url.pathname)).status, 403);
  const c = await req(url.pathname + url.search);
  assert.equal(c.status, 200);
  assert.equal(c.headers.get('set-cookie'), null);
  const r = await signIn({ post }, url.searchParams.get('o'), url.pathname);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), url.pathname);
  const jar = r.headers.get('set-cookie');
  assert.match(jar, /^__Host-o=[^;]+; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/);
  const p = await req(url.pathname, { headers: { cookie: jar.split(';')[0] } });
  assert.equal(p.status, 200);
  const other = url.searchParams.get('o').replace(A, B);
  assert.equal((await req(`${url.pathname}?o=${encodeURIComponent(other)}`)).status, 403);
  const nonce = p.headers.get('content-security-policy').match(/'nonce-([0-9a-f]+)'/)[1];
  const html = await p.text();
  assert.match(html, new RegExp(`<script nonce="${nonce}">`));
  assert.match(html, /"front":"atp"/);
  assert.equal((await req(url.pathname.replace(/.$/, (c) => (c === '0' ? '1' : '0')))).status, 404);
});

test('Dimpy adding to a set: by name, never in a turn with outside content, and a name that matches nothing says so', async () => {
  const { fromDimpy } = await member();
  assert.deepEqual(await fromDimpy('cards', { uid: A, cards: [{ front: '', back: 'x' }] }), { ok: false, why: 'no_cards' });
  assert.deepEqual(await fromDimpy('cards', { uid: A, update: 'chem', cards: [{ front: 'a', back: 'b' }] }), { ok: false, why: 'no_match', sets: ['Bio'] });
  assert.deepEqual(await fromDimpy('cards', { uid: A, update: 'bio', tainted: true, cards: [{ front: 'a', back: 'b' }] }), { ok: false, why: 'tainted' });
  const r = await fromDimpy('cards', { uid: A, update: 'my bio cards', cards: [{ front: 'dna', back: 'genes' }] });
  assert.equal(r.update, true);
  assert.equal(r.added, 1);
  assert.equal(r.n, 2);
  assert.equal(r.title, 'Bio');
});

test('the study page: owner only; make a set by typing it, edit it, delete it; parsing takes Quizlet-style tabs and dashes', async () => {
  const { parseCards } = await import('../src/cards.js');
  assert.deepEqual(parseCards('mitochondria\tmakes ATP\nribosome - builds proteins\nnucleus: holds DNA\njust a line\n'), [
    { front: 'mitochondria', back: 'makes ATP' }, { front: 'ribosome', back: 'builds proteins' }, { front: 'nucleus', back: 'holds DNA' }]);
  const { req, post: form, u, dimpy, home } = await member(null);
  const page = await home();
  assert.equal(page.status, 200);
  const first = await page.text();
  assert.match(first, /rae's study sets[\s\S]*make your first set/);
  assert.doesNotMatch(first, /text dimpy to make a set|href="sms:/); // Ethan, 2026-11-23: removed
  assert.deepEqual(dimpy.calls.at(-1), { op: 'member', uid: A }); // the plan and time zone come from Dimpy
  assert.equal((await req(`/study?u=${encodeURIComponent(u.replace(A, B))}`)).status, 404);
  const post = (fields) => form('/study', { u, ...fields });
  assert.equal((await post({ act: 'cards_new', v: '', title: 'Bio ch 3', text: 'mitochondria - makes ATP\nribosome - builds proteins' })).status, 303);
  let html = await (await home()).text();
  assert.match(html, /Bio ch 3<\/a><span class="pct">0%<\/span><\/div>[^]*?<div class="meta"><span>0 of 2 known<\/span><span>0 due<\/span><span>2 new<\/span><\/div>\n<div class="sub">not studied yet<\/div>/); // real numbers
  assert.match(html, /<div class="row"><a class="b1 sm" href="https:\/\/cramdeck\.example\/set\/[0-9a-f]{8}\?m=last">study<\/a>/);
  const id = html.match(/data-more="([0-9a-f]{24})"/)[1];
  await post({ act: 'cards_edit', v: id, title: 'Bio ch 3', text: 'mitochondria - makes ATP' });
  html = await (await home()).text();
  assert.match(html, /<span>0 of 1 known<\/span>/);
  await post({ act: 'cards_edit', v: id, title: 'Bio ch 3', text: 'x - y', del: '1' });
  assert.match(await (await home()).text(), /make your first set/);
  // A form from anywhere else is refused. The browser's own Sec-Fetch-Site decides when it sends one: these pages use
  // referrer-policy no-referrer, under which a real form post carries "Origin: null".
  const from = (headers) => req('/study', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams({ u, act: 'cards_new', title: 'x', text: 'a - b' }) });
  assert.equal((await from({ origin: 'https://evil.example' })).status, 403);
  assert.equal((await from({ origin: 'null' })).status, 403);
  assert.equal((await from({ origin: 'null', 'sec-fetch-site': 'same-origin' })).status, 303);
  assert.equal((await from({ origin: 'https://cramdeck.example', 'sec-fetch-site': 'cross-site' })).status, 403);
});

test('a set opened from the study page syncs progress between devices; anyone else is refused; Dimpy sees how it is going', async () => {
  const { req, made, u: o, fromDimpy } = await member([{ front: 'atp', back: 'energy' }, { front: 'dna', back: 'genes' }]);
  const set = new URL(made.url).pathname;
  const sync = (body) => req(`${set}/progress`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify(body) });
  // Phone: card 0 reviewed. Laptop: card 1 reviewed, and an older review of card 0.
  let r = await (await sync({ o, prog: { 0: { s: 2.3, d: 5, last: 2000, ivl: 2, due: 9e12 } }, exam: '2026-12-08' })).json();
  assert.deepEqual(Object.keys(r.cards), ['0']);
  r = await (await sync({ o, prog: { 0: { s: 0.2, d: 7, last: 1000, ivl: 0, due: 1000 }, 1: { s: 2.3, d: 5, last: 3000, ivl: 2, due: 9e12, star: true } } })).json();
  assert.equal(r.cards[0].last, 2000); // the newer review won
  assert.equal(r.cards[1].star, true);
  assert.equal(r.exam, '2026-12-08');
  assert.equal((await sync({ prog: {} })).status, 403); // a friend with only the share link
  assert.equal((await sync({ o: o.replace(A, B), prog: {} })).status, 403);
  assert.match((await fromDimpy('line', { uid: A })).line, /"Bio" 2 cards, 2 known, 0 due, last studied/);
  assert.deepEqual(await fromDimpy('line', { uid: B }), { line: '' }); // no account, nothing to say
});

test('the cards-due text: afternoons only, once a day, only for a set studied in the last two weeks and not today', async () => {
  const { syncProgress, studyNudge } = await import('../src/studysync.js');
  const cards = Array.from({ length: 8 }, (_, k) => ({ front: `t${k}`, back: `d${k}` }));
  const { objects, made } = await member(cards, 'Orgo');
  const id = made.id;
  const acct = objects.get(A);
  const { sqlDB } = await import('../src/account.js');
  const e = { ...acct.env, DB: sqlDB(acct.ctx.storage), USER_ID: A, TIMEZONE: 'America/New_York', STUDY_LINK: async () => 'https://cramdeck.example/study?u=tok' };
  const yesterday = Date.parse('2026-12-01T20:00:00Z'), afternoon = Date.parse('2026-12-02T21:00:00Z'), morning = Date.parse('2026-12-02T14:00:00Z');
  assert.equal(await studyNudge(e, afternoon), null); // never studied: no nag
  await syncProgress(e, id, Object.fromEntries(cards.map((_, k) => [k, { s: 1, d: 5, last: yesterday, ivl: 1, due: yesterday + 3600000 }])));
  assert.equal(await studyNudge(e, morning), null);
  assert.match(await studyNudge(e, afternoon), /^8 cards due in orgo today, about 3 minutes\n\nhttps:\/\/cramdeck\.example\/cards\/a{32}\./);
  assert.equal(await studyNudge(e, afternoon + 3600000), null); // once a day
  assert.equal(await studyNudge(e, afternoon + 20 * 86400000), null); // dropped it two weeks ago: quiet
});

test('the day before the exam: one text with how ready they are and the link; exam mode in Dimpy sets the date', async () => {
  const { syncProgress, studyNudge, studyStats } = await import('../src/studysync.js');
  const { objects, made, fromDimpy } = await member([{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }], 'Orgo');
  assert.deepEqual(await fromDimpy('exam', { uid: A, ref: 'orgo', date: '2026-12-08' }), { id: made.id, title: 'Orgo' });
  assert.equal(await fromDimpy('exam', { uid: A, ref: 'physics', date: '2026-12-08' }), null);
  assert.match((await fromDimpy('own', { uid: A, id: made.id })).url, /^https:\/\/cramdeck\.example\/cards\/a{32}\.[0-9a-f]{24}\.[0-9a-f]{32}\?o=/);
  const acct = objects.get(A);
  const { sqlDB } = await import('../src/account.js');
  const e = { ...acct.env, DB: sqlDB(acct.ctx.storage), USER_ID: A, TIMEZONE: 'America/New_York', STUDY_LINK: async () => 'https://cramdeck.example/study?u=tok' };
  const studied = Date.parse('2026-12-06T20:00:00Z'), eve = Date.parse('2026-12-07T21:00:00Z');
  await syncProgress(e, made.id, { 0: { s: 20, d: 5, last: studied, ivl: 3, due: studied + 3 * 864e5 } });
  const [st] = await studyStats(e, eve);
  assert.equal(st.exam, '2026-12-08');
  assert.ok(st.ready > 40 && st.ready < 50, String(st.ready)); // one card well known, one never studied
  assert.match(await studyNudge(e, eve), new RegExp(`^orgo is tomorrow and you're about ${st.ready}% ready\\. 15 minutes on your weakest cards tonight`));
  assert.equal(await studyNudge(e, eve + 3600000), null);
});

test('install to home screen: the manifest opens their own study page; the worker script only handles study pages', async () => {
  const { req, home } = await member(null);
  const html = await (await home()).text();
  assert.match(html, /<link rel="manifest" href="\/study\.webmanifest">/);
  const plain = await (await req('/study.webmanifest')).text(), m = JSON.parse(plain);
  assert.equal(m.start_url, '/study');
  assert.equal(m.display, 'standalone');
  assert.equal(await (await req('/study.webmanifest?u=https://evil.example')).text(), plain);
  const sw = await (await req('/sw.js')).text();
  assert.match(sw, /e\.request\.method!=='GET'\|\|!mine\(u\)/); // never caches progress posts or other pages
  assert.doesNotMatch(sw, /progress/);
});

test('the card-by-card editor: cards arrive as JSON, are cleaned, and a set is deleted from its own button', async () => {
  const { post: form, u, home } = await member(null);
  const post = (fields) => form('/study', { u, ...fields });
  await post({ act: 'cards_new', v: '', title: 'Chem', cards: JSON.stringify([{ front: 'water', back: '$\\ce{H2O}$' }, { front: 'term - with dash', back: 'kept whole' }, { front: '', back: 'dropped' }]) });
  const html = await (await home()).text();
  const sets = JSON.parse(html.match(/<script type="application\/json" id="sets">([^<]*)<\/script>/)[1]);
  const ed = await (await home(`/study/edit/${sets[0].id}`)).text();
  assert.deepEqual(JSON.parse(ed.match(/<script type="application\/json" id="set">([^<]*)<\/script>/)[1]).cards, [{ front: 'water', back: '$\\ce{H2O}$' }, { front: 'term - with dash', back: 'kept whole' }]);
  await post({ act: 'delete', v: `cards:${sets[0].id}` });
  assert.match(await (await home()).text(), /make your first set/);
});

test('the front page, robots and sitemap for Google; signed in, the front page sends you to your sets; anything else is a 404', async () => {
  const { req } = await world();
  const home = await req('/');
  const html = await home.text();
  assert.match(html, /href="\/dimpyonboarding"><svg class="dimpy"[^]*?<\/svg>log in with dimpy/);
  assert.match(html, /free and open source[^]*href="https:\/\/github\.com\/dimpy-labs\/cramdeck"/);
  assert.match(html, /href="https:\/\/github\.com\/dimpy-labs\/cramdeck"[^>]*>open source<\/a>/);
  // What is free today, with its real limits and no promise about later.
  const free = html.slice(html.indexOf('id="h-oss"'), html.indexOf('view on github'));
  assert.match(free, /cost nothing today[^]*40 sets of up to 300 cards/);
  assert.doesNotMatch(free, /unlimited|forever|always/);
  const back = await req('/', { headers: { cookie: '__Host-o=x' } });
  assert.equal(back.status, 303);
  assert.equal(back.headers.get('location'), '/study');
  for (const p of ['/admin/run', '/linq', '/calendar', '/connections', '/playlist/x']) assert.equal((await req(p)).status, 404, p);
  assert.equal(await (await req('/robots.txt')).text(), 'User-agent: *\nAllow: /\nDisallow: /address\n\nSitemap: https://cramdeck.example/sitemap.xml\n');
  const map = await (await req('/sitemap.xml')).text();
  for (const path of ['/', '/community', '/connect', '/privacy', '/terms']) assert.ok(map.includes(`<loc>https://cramdeck.example${path}</loc>`), path);
  assert.match(await (await req('/')).text(), /<link rel="canonical" href="https:\/\/cramdeck\.example\/">/);
  const { worker, env } = await world({ PAUSED: '1' });
  assert.equal((await worker.fetch(new Request('https://cramdeck.example/'), env)).status, 503); // the kill switch
});

test('www and plain http go to the one https address, path and query kept; /favicon.ico is the icon', async () => {
  const { worker, env, req } = await world();
  const at = (u, init) => worker.fetch(new Request(u, init), env);
  for (const from of ['http://cramdeck.example', 'https://www.cramdeck.example', 'http://www.cramdeck.example']) for (const method of ['GET', 'HEAD', 'POST']) {
    const r = await at(`${from}/community?q=bio`, { method });
    assert.equal(r.status, 308, from);
    assert.equal(r.headers.get('location'), 'https://cramdeck.example/community?q=bio', from);
  }
  assert.equal((await at('http://www.cramdeck.example//evil.example/x')).headers.get('location'), 'https://cramdeck.example//evil.example/x');
  assert.equal((await req('/')).status, 200);
  const local = await world({ PUBLIC_URL: 'http://localhost:8787' });
  assert.equal((await local.worker.fetch(new Request('http://localhost:8787/'), local.env)).status, 200); // self-hosted on http: no loop
  const fav = await req('/favicon.ico');
  assert.equal(fav.status, 200);
  assert.equal(fav.headers.get('content-type'), 'image/png');
});

test('search engines may list the public pages and published decks, and nothing private', async () => {
  const { req, env } = await world();
  const put = env.INDEX.db.prepare('INSERT INTO library (id, owner, set_id, title, subject, n, author, cards, at, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  put.run('aaaaaaaaaaaa', 'o', 's1', 'Cells', 'bio', 1, 'Rae', JSON.stringify([{ front: 'ribosome', back: 'builds proteins' }]), 1, 0);
  put.run('bbbbbbbbbbbb', 'o', 's2', 'Hidden', 'bio', 1, 'Rae', '[]', 2, 1);
  const map = await (await req('/sitemap.xml')).text();
  assert.ok(map.includes('/community/aaaaaaaaaaaa'));
  assert.ok(!map.includes('bbbbbbbbbbbb'));
  for (const path of ['/community', '/community/aaaaaaaaaaaa', '/connect', '/privacy', '/terms']) {
    const r = await req(path), html = await r.text();
    assert.equal(r.status, 200, path);
    assert.equal(r.headers.get('x-robots-tag'), null, path);
    assert.doesNotMatch(html, /name="robots" content="noindex/, path);
    assert.ok(html.includes(`<link rel="canonical" href="https://cramdeck.example${path}">`), path);
  }
  for (const path of ['/community/study.aaaaaaaaaaaa', '/signin/clerk', '/address', '/nothing']) {
    const r = await req(path);
    assert.ok(r.headers.get('x-robots-tag')?.includes('noindex') || r.status === 404, path);
  }
  const how = await (await req('/connect')).text();
  assert.match(how, /https:\/\/cramdeck\.example\/mcp/);
  assert.match(how, /meetdimpy@outlook\.com/);
});

test('every answer asks for https and no type guessing', async () => {
  const { req } = await world();
  for (const p of ['/', '/community', '/nothing', '/import.js']) {
    const r = await req(p);
    assert.equal(r.headers.get('strict-transport-security'), 'max-age=31536000', p);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
  }
});

test('the Cramdeck app icon is served as a real PNG at both sizes', async () => {
  const { req } = await world();
  for (const [p, n] of [['/img/study-icon.png', 180], ['/img/study-icon-512.png', 512]]) {
    const b = new Uint8Array(await (await req(p)).arrayBuffer());
    assert.deepEqual([...b.slice(1, 4)].map((c) => String.fromCharCode(c)).join(''), 'PNG');
    assert.equal((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], n); // width from the PNG header
  }
});

test('sharing a set: a link that lasts the time picked, stops when stopped, and dies with the set; its end date cannot be changed', async () => {
  const { readShareLink, readShortLink, shareLink } = await import('../src/cards.js');
  const { req, post: form, u, env, state, home } = await member(null);
  const post = (fields) => form('/study', { u, ...fields });
  await post({ act: 'cards_new', v: '', title: 'Bio ch 3', text: 'mitochondria - the powerhouse of the cell' });
  const id = JSON.parse(await state(A, 'cardss'))[0].id;
  assert.equal((await post({ act: 'share', v: `cards:${id}`, days: '1' })).status, 303);
  const html = await (await home('/me')).text();
  // The link copied is short; the record behind it is what "stop sharing", its end and deleting the set act on.
  const path = html.match(/data-copy="https:\/\/cramdeck\.example(\/s\/[a-z0-9]{10})"/)[1];
  assert.match(html, /<h2>shared links<\/h2>[^]*?works until/);
  const rows = async () => (await env.INDEX.prepare('SELECT code, until FROM share_links').all()).results;
  const [row] = await rows();
  assert.equal(path, `/s/${row.code}`);
  assert.ok(row.until > Date.now() && row.until <= Date.now() + 86400000);
  assert.equal((await req(path)).status, 200);
  assert.equal(await readShortLink(env.INDEX, row.code, row.until + 1), null); // a day later: gone
  const rec = JSON.parse(await state(A, 'shares'))[0];
  const long = new URL(await shareLink(env, A, id, rec.sh, rec.until)).pathname.slice(7);
  assert.equal((await readShareLink(env, long)).id, id);
  assert.equal(await readShareLink(env, long.replace(`.${rec.until}.`, '.0.')), null); // "no end date" can't be written in
  assert.equal((await post({ act: 'unshare', v: rec.sh })).status, 303);
  assert.equal((await req(path)).status, 404); // stopped
  assert.equal((await rows()).length, 0);
  assert.match(await (await home('/study')).text(), /name="days" value="30" checked/); // preselected
  await post({ act: 'share', v: `cards:${id}`, days: '0' });
  const path2 = (await (await home('/me')).text()).match(/data-copy="https:\/\/cramdeck\.example(\/s\/[a-z0-9]{10})"/)[1];
  assert.equal((await rows())[0].until, 0);
  assert.equal((await req(path2)).status, 200);
  await post({ act: 'delete', v: `cards:${id}` });
  assert.equal((await req(path2)).status, 404); // the set is gone, and so is the link
  assert.equal((await rows()).length, 0);
});

test('share in one press: the link as JSON, the same live link when pressed again, only from this site', async () => {
  const { req, u, env, state, home, post: form } = await member(null);
  await form('/study', { u, act: 'cards_new', v: '', title: 'Bio ch 3', text: 'mitochondria - the powerhouse of the cell' });
  const id = JSON.parse(await state(A, 'cardss'))[0].id;
  const press = (days, more = {}, v = `cards:${id}`) => req('/study', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', 'sec-fetch-site': 'same-origin', ...more }, body: new URLSearchParams({ u, act: 'share', v, days }) });
  const { url } = await (await press('7')).json();
  assert.match(url, /^https:\/\/cramdeck\.example\/s\/[a-z0-9]{10}$/); // the share link, with no token in it
  assert.equal((await req(new URL(url).pathname)).status, 200);
  assert.equal((await (await press('7')).json()).url, url);
  assert.notEqual((await (await press('30')).json()).url, url);
  const forever = (await (await press('0')).json()).url;
  assert.equal((await (await press('0')).json()).url, forever);
  assert.equal(JSON.parse(await state(A, 'shares')).length, 3);
  // Stopped: the next press makes a new one.
  await form('/study', { u, act: 'unshare', v: JSON.parse(await state(A, 'shares')).find((s) => url.endsWith(s.code)).sh });
  assert.notEqual((await (await press('7')).json()).url, url);
  assert.equal((await press('7', { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await press('7', {}, 'cards:' + '0'.repeat(24))).status, 404);
  assert.match(await (await home('/me')).text(), /data-send="[^"]+" data-title="Bio ch 3" data-n="1" hidden/);
});

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';
// A shared set, its owner, a second student, and a fetch that waits for what the Worker leaves for after the answer.
async function sharedSet() {
  const w = await world();
  const tok = async (uid, name) => new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }], name: 'Rae' });
  const rae = `__Host-o=${await tok(A, 'Rae')}`, sam = `__Host-o=${await tok(B, 'Sam')}`;
  await w.post('/study', { u: rae.slice(9), act: 'share', v: `cards:${made.id}`, days: '7' });
  const code = w.env.INDEX.db.prepare('SELECT code FROM share_links').get().code;
  const hit = async (path, { ua = PHONE, cookie, method, body } = {}) => {
    const later = [];
    const r = await w.worker.fetch(new Request(`https://cramdeck.example${path}`, { method, headers: { ...(ua ? { 'user-agent': ua } : {}), ...(cookie ? { cookie } : {}), ...(body ? { 'sec-fetch-site': 'same-origin' } : {}) }, body: body && JSON.stringify(body) }), w.env, { waitUntil: (p) => later.push(p) });
    await Promise.all(later);
    return r;
  };
  const save = (cookie, from = code) => hit('/merge', { method: 'POST', cookie, body: { src: made.id, from, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }], prog: {} } });
  const me = async () => (await hit('/me', { cookie: rae })).text();
  return { w, made, rae, sam, code, hit, save, me };
}

test('a share link counts its opens and saves: not the owner, bots or a HEAD request, and a save once per copy', async () => {
  const { w, rae, sam, code, hit, save, me } = await sharedSet();
  const row = () => ({ ...w.env.INDEX.db.prepare('SELECT opens, saves FROM share_links').get() });
  assert.doesNotMatch(await me(), /opened|saved \d/); // nothing at zero
  await hit(`/s/${code}`, { cookie: rae });
  await hit(`/s/${code}`, { method: 'HEAD' });
  for (const ua of ['', 'facebookexternalhit/1.1 Facebot Twitterbot/1.0', 'WhatsApp/2.24', 'Mozilla/5.0 (compatible; Discordbot/2.0)', 'Slackbot-LinkExpanding 1.0', 'Mozilla/5.0 (Windows NT 6.1) SkypeUriPreview Preview/0.5', 'curl/8.9']) assert.equal((await hit(`/s/${code}`, { ua })).status, 200);
  assert.deepEqual(row(), { opens: 0, saves: 0 });
  await hit(`/s/${code}`);
  assert.match(await me(), /<br>opened 1 time<\/small>/);
  await hit(`/s/${code}`, { cookie: sam });
  await hit(`/s/${code}`, { ua: 'Mozilla/5.0 (Linux; Android 14; CUBOT KINGKONG) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' });
  assert.deepEqual(row(), { opens: 3, saves: 0 });
  assert.equal((await (await save(rae)).json()).ok, true); // the owner's own set
  assert.equal((await (await save(sam, 'zzzzzzzzzz')).json()).ok, true); // no such link: saved, not counted
  assert.deepEqual(row(), { opens: 3, saves: 0 });
  const copy = JSON.parse(await w.state(B, 'cardss'))[0].id;
  await w.post('/study', { u: sam.slice(9), act: 'delete', v: `cards:${copy}` });
  await save(sam); await save(sam); // the second lands on the same copy
  assert.deepEqual(row(), { opens: 3, saves: 1 });
  assert.match(await me(), /<br>opened 3 times, saved 1 time<\/small>/);
  // Nothing about who, and the totals go with the link.
  assert.deepEqual(w.env.INDEX.db.prepare('SELECT * FROM share_links').columns().map((c) => c.name), ['code', 'owner', 'set_id', 'sh', 'until', 'opens', 'saves']);
  await w.post('/study', { u: rae.slice(9), act: 'unshare', v: JSON.parse(await w.state(A, 'shares'))[0].sh });
  assert.equal(row().opens, undefined);
});

test('a database without the count columns, or a count that hangs: links open, save, list and share as before', async () => {
  const { w, made, rae, sam, code, hit, save, me } = await sharedSet();
  for (const c of ['opens', 'saves']) w.env.INDEX.db.exec(`ALTER TABLE share_links DROP COLUMN ${c}`);
  assert.equal((await hit(`/s/${code}`)).status, 200);
  assert.equal((await (await save(sam)).json()).ok, true);
  await w.post('/study', { u: rae.slice(9), act: 'share', v: `cards:${made.id}`, days: '1' });
  assert.equal(((await me()).match(/data-copy="[^"]*\/s\//g) || []).length, 2);
  // The two lines in index.sql bring an older table up to date.
  for (const [, sql] of readFileSync(new URL('../index.sql', import.meta.url), 'utf8').matchAll(/^-- +(ALTER TABLE share_links .*;)$/gm)) w.env.INDEX.db.exec(sql);
  await hit(`/s/${code}`);
  assert.match(await me(), /<br>opened 1 time<\/small>/);
  const real = w.env.INDEX.prepare;
  w.env.INDEX.prepare = (q) => (/^UPDATE share_links/.test(q) ? { bind: () => ({ run: () => new Promise(() => {}) }) } : real(q));
  const r = await w.worker.fetch(new Request(`https://cramdeck.example/s/${code}`, { headers: { 'user-agent': PHONE } }), w.env, { waitUntil() {} });
  assert.equal(r.status, 200); // the page never waits for the count
});

test('deleting a member from Dimpy wipes their account: sets, links and study page', async () => {
  const { req, made, link, fromDimpy, state } = await member();
  assert.deepEqual(await fromDimpy('wipe', { uid: A }), { deleted: true });
  assert.equal(await state(A, 'kind'), null);
  assert.equal((await req(new URL(made.url).pathname + new URL(made.url).search)).status, 404); // the set is gone
  assert.equal((await req(link.pathname + link.search)).status, 404);
});

test('a set has a short address that opens only for its owner; the long one still works and shows the short one', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }], name: 'Rae' });
  const u = new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const other = new URL((await w.fromDimpy('link', { uid: B, name: 'Sam' })).url).searchParams.get('u');
  const short = `/set/${made.id.slice(0, 8)}`, mine = { headers: { cookie: `__Host-o=${u}` } };
  const page = await w.req(`${short}?m=learn`, mine);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, new RegExp(`"sid":"${made.id}"`)); // progress on the device is still kept under the set's own id
  assert.match(html, new RegExp(`"short":"${short}"`));
  assert.match(html, /"api":"\/cards\/a{32}\./);
  assert.match(html, new RegExp(`name="back" value="${short}"`));
  assert.equal((await w.req(short)).status, 403);
  assert.equal((await w.req(short, { headers: { cookie: `__Host-o=${other}` } })).status, 404);
  assert.equal((await w.req('/set/00000000', mine)).status, 404);
  assert.match(await (await w.req(new URL(made.url).pathname, mine)).text(), new RegExp(`"short":"${short}"`));
});

test('HEAD answers like the page itself, with no body, and counts nothing', async () => {
  const w = await world();
  for (const p of ['/', '/new', '/community', '/connect', '/guides', '/privacy', '/robots.txt', '/nope']) {
    const g = await w.req(p), h = await w.req(p, { method: 'HEAD' });
    assert.equal(h.status, g.status, p);
    assert.equal(h.headers.get('content-type'), g.headers.get('content-type'), p);
    assert.equal(await h.text(), '', p);
  }
  assert.equal((await w.req('/crews', { method: 'HEAD' })).headers.get('location'), (await w.req('/crews')).headers.get('location'));
});

test('the front page links to every guide', async () => {
  const w = await world(), html = await (await w.req('/')).text(), { GUIDES } = await import('../src/guides.js');
  for (const g of GUIDES) assert.ok(html.includes(`<a href="/guides/${g.slug}">`), g.slug);
});
