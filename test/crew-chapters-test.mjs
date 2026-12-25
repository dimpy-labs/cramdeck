// Split the chapters (src/crew-chapters.js), through the real Worker and D1 on SQLite: who may do what, presses at the
// same moment, taking over while the claimer adds their set, a deck or its set going, leaving, and hostile input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B } from './fakes.mjs';
import { addChapters, claim, fill, giveBack, readNames, takeOver, getChapters, MAX_CHAPTERS } from '../src/crew-chapters.js';
import { MAX_DECKS } from '../src/crews.js';

const IDS = [A, B, 'c'.repeat(32), 'd'.repeat(32)];
async function crewOf(names = ['Rae', 'Sam', 'Lee'], { extra = {}, chapters = 'Cells\nGenetics\nEvolution', joined = names.length } = {}) {
  const w = await world(extra), sql = w.env.INDEX.db, who = {};
  for (const [k, name] of names.entries()) {
    const u = new URL((await w.fromDimpy('link', { uid: IDS[k], name })).url).searchParams.get('u'), cookie = `__Host-o=${u}`;
    who[name] = { uid: IDS[k], cookie, get: async (p) => w.req(p, { headers: { cookie } }), post: (p, f) => w.post(p, f, cookie),
      set: async (title) => { await w.post('/study', { u, act: 'cards_new', v: '', title, cards: JSON.stringify([{ front: `${title} a`, back: 'x' }, { front: `${title} b`, back: 'y' }]) }, cookie); return JSON.parse(await w.state(IDS[k], 'cardss'))[0].id; },
      drop: (id) => w.post('/study', { u, act: 'delete', v: `cards:${id}` }, cookie) };
  }
  const path = (await who.Rae.post('/crews', { act: 'make', name: 'Bio' })).headers.get('location').split('?')[0], crew = path.split('/').pop();
  const code = sql.prepare('SELECT code FROM crews').get().code;
  for (const name of names.slice(1, joined)) await who[name].post('/crews', { act: 'join', code });
  if (chapters) await who.Rae.post(path, { act: 'chap_add', chapters });
  const ch = (name) => sql.prepare('SELECT * FROM crew_chapters WHERE name = ?').get(name);
  const press = async (m, act, name, more = {}) => (await m.post(path, { act: `chap_${act}`, chapter: ch(name)?.id || '', ...more })).headers.get('location');
  const text = async (m, q = '') => (await m.get(path + q)).text();
  // One chapter's row as this member sees it, tags out.
  const row = async (m, name, q) => { const h = (await text(m, q)).match(new RegExp(`<li class="r ch[^>]*id="ch-${ch(name).id}"[^]*?</li>`))[0]; return h.replace(/<option[^]*?<\/option>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); };
  const names_ = () => sql.prepare('SELECT name FROM crew_chapters ORDER BY pos').all().map((r) => r.name);
  const n = (t) => sql.prepare(`SELECT count(*) AS n FROM ${t}`).get().n;
  return { w, sql, db: w.env.INDEX, who, path, crew, code, ch, press, text, row, names: names_, n };
}

test('chapters: the maker lists them; claim, add a set, study; every state reads right for each member', async () => {
  const { who: { Rae, Sam, Lee }, press, row, text, path, ch, w } = await crewOf(['Rae', 'Sam', 'Lee'], { chapters: '' });
  assert.match(await text(Rae), /split the chapters/);
  assert.doesNotMatch(await text(Sam), /id="chapters"|split the chapters/); // nothing for a member yet
  assert.equal((await Rae.post(path, { act: 'chap_add', chapters: ' Cells \r\n\r\nGenetics\ncells\n' })).headers.get('location'), `${path}#chapters`);
  assert.match(await text(Sam), /0 of 2 have a deck/);
  assert.match(await row(Sam, 'Cells'), /^Cells no one is making this yet i'll make it : Cells send this to someone/);
  assert.doesNotMatch(await text(Sam), /change chapters/);
  assert.equal(await press(Sam, 'claim', 'Cells'), `${path}?c=${ch('Cells').id}#ch-${ch('Cells').id}`);
  assert.match(await row(Sam, 'Cells'), /you're making this one make a set : Cells give it back/);
  assert.match(await text(Sam), new RegExp(`href="/study/new\\?back=${path}">make a set<`));
  assert.match(await row(Lee, 'Cells'), /Sam is making this one take it over/);
  const set = await Sam.set('Cell bits');
  assert.match(await row(Sam, 'Cells'), /add your set/);
  await press(Sam, 'fill', 'Cells', { set });
  for (const m of [Rae, Sam, Lee]) assert.match(await row(m, 'Cells'), /^Cells Cell bits · 2 cards · added by Sam study : Cells$/);
  assert.match(await text(Lee), /1 of 2 has a deck/);
  assert.equal((await Lee.get(`${path}/study.${ch('Cells').deck}`)).status, 200);
  assert.deepEqual(w.dimpy.calls.filter((c) => c.op === 'crew_note').map((c) => c.uid).sort(), [A, Lee.uid]); // like any new deck
  const h = await text(Lee);
  for (const id of IDS) assert.ok(!h.includes(id));
});

test('chapters: only the maker adds or takes out, only members press, other sites are refused', async () => {
  const { who: { Rae, Sam, Lee }, w, press, path, names, ch, text } = await crewOf(['Rae', 'Sam', 'Lee'], { joined: 2 });
  await Sam.post(path, { act: 'chap_add', chapters: 'Mine' });
  await press(Sam, 'drop', 'Cells', { sure: 'yes' });
  await press(Rae, 'drop', 'Cells'); // not confirmed
  assert.deepEqual(names(), ['Cells', 'Genetics', 'Evolution']);
  for (const act of ['claim', 'take', 'give', 'fill', 'add', 'drop']) assert.equal((await Lee.post(path, { act: `chap_${act}`, chapter: ch('Cells').id, chapters: 'x', sure: 'yes' })).status, 404);
  assert.equal((await w.req(path, { method: 'POST', headers: { cookie: Sam.cookie, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site', 'content-type': 'application/x-www-form-urlencoded' }, body: `act=chap_claim&chapter=${ch('Cells').id}` })).status, 403);
  assert.equal(ch('Cells').uid, null);
  // Another crew's maker can't reach these through their own crew.
  const other = (await Lee.post('/crews', { act: 'make', name: 'Chem' })).headers.get('location').split('?')[0], id = ch('Cells').id;
  for (const act of ['claim', 'take', 'drop']) await Lee.post(other, { act: `chap_${act}`, chapter: id, sure: 'yes' });
  assert.equal(ch('Cells').uid, null);
  assert.match(await press(Rae, 'drop', 'Genetics', { sure: 'yes' }), /ch=out#ch-edit$/);
  assert.deepEqual(names(), ['Cells', 'Evolution']);
  assert.match(await text(Rae, '?ch=out'), /<details class="gset" open>[^]*chapter taken out\./);
});

test('chapters: membership is checked in the statement itself, not only by the page', async () => {
  const { db, crew, ch } = await crewOf(['Rae', 'Sam', 'Lee'], { joined: 2 });
  const lee = IDS[2];
  await claim(db, crew, lee, ch('Cells').id); assert.equal(ch('Cells').uid, null);
  await claim(db, crew, B, ch('Cells').id);
  await takeOver(db, crew, lee, ch('Cells').id, String(ch('Cells').rev)); assert.equal(ch('Cells').uid, B);
  await addChapters(db, crew, B, 'x'); assert.equal(ch('x'), undefined);
});

test('chapters: what can be typed', async () => {
  assert.deepEqual(readNames('a\r\nb\rc\nA\n  \n\u200b\n\u202ed\u0000 e'), { names: ['a', 'b', 'c', 'd e'] });
  assert.deepEqual([readNames(null), readNames('\n \u200b'), readNames('\u200d')], [{ why: 'empty' }, { why: 'empty' }, { why: 'empty' }]);
  assert.deepEqual([readNames('x'.repeat(81)), readNames('😀'.repeat(80)).names.length, readNames('ok\nfuck this')], [{ why: 'long' }, 1, { why: 'words' }]);
  const { who: { Rae }, path, names, text, sql, ch } = await crewOf(['Rae'], { chapters: '' });
  const add = async (chapters) => (await Rae.post(path, { act: 'chap_add', chapters })).headers.get('location').match(/ch=(\w+)/)?.[1];
  const list = (n, p = 'c') => Array.from({ length: n }, (_, k) => `${p}${k + 1}`).join('\n');
  assert.equal(await add('ok\nfuck this'), 'words'); assert.equal(await add(list(31)), 'many'); assert.equal(await add(''), 'empty');
  assert.deepEqual(names(), []); // all of a list or none
  assert.match(await text(Rae, '?ch=many'), /a crew can have 30 chapters at most\./);
  assert.equal(await add('<img src=x onerror=alert(1)>"\'\n第一章'.concat('\n', '漢'.repeat(80))), undefined);
  assert.equal(names().at(-1), '漢'.repeat(80));
  assert.doesNotMatch(await text(Rae), /<img src=x/);
  sql.exec('DELETE FROM crew_chapters');
  assert.equal(await add(Array.from({ length: 30 }, (_, k) => '漢'.repeat(78) + (k + 10)).join('\r\n')), undefined); // the longest list there is
  assert.equal(names().length, 30);
  assert.equal(await add('one more'), 'many'); assert.doesNotMatch(await text(Rae), /id="ch-names"/);
  sql.exec('DELETE FROM crew_chapters');
  await add(list(28)); assert.equal(await add('C1\nc2'), 'same'); assert.equal(await add('c1\nnew\nnew2\nnew3'), 'many');
  assert.equal(await add('c1\nnew\nnew2'), undefined);
  assert.deepEqual(names().slice(-3), ['c28', 'new', 'new2']);
  assert.match(await text(Rae, '?ch=constructor&c=__proto__'), /30 have a deck/); // no such message: nothing is said
  assert.ok(ch('new').pos < ch('new2').pos);
});

test('chapters: lists added at the same moment never pass 30', async () => {
  const { db, crew, n } = await crewOf(['Rae'], { chapters: '' });
  const r = await Promise.all([1, 2, 3, 4].map((k) => addChapters(db, crew, A, Array.from({ length: 12 }, (_, j) => `${k}.${j}`).join('\n'))));
  assert.equal(n('crew_chapters'), 24); assert.equal(r.filter((x) => x.why === 'many').length, 2); assert.equal(MAX_CHAPTERS, 30);
});

test('chapters: two claims at once, the first wins and the other is told; a double press says nothing', async () => {
  const { who: { Sam, Lee }, press, ch, row, text } = await crewOf();
  const [a, b] = await Promise.all([press(Sam, 'claim', 'Cells'), press(Lee, 'claim', 'Cells')]);
  const won = ch('Cells').uid === Sam.uid;
  assert.deepEqual([/ch=taken/.test(a), /ch=taken/.test(b)], [!won, won]);
  const [winner, loser, to] = won ? [Sam, Lee, b] : [Lee, Sam, a];
  assert.match(await row(loser, 'Cells', to.match(/\?[^#]*/)[0]), /is making this one someone else has this chapter now\. take it over/);
  assert.doesNotMatch(await press(winner, 'claim', 'Cells'), /ch=/);
  await press(winner, 'claim', 'Genetics'); await press(winner, 'claim', 'Evolution'); // several is fine
  assert.equal(((await text(winner)).match(/you're making this one/g) || []).length, 3);
});

test('chapters: taking over goes by who the page named', async () => {
  const { who: { Rae, Sam, Lee }, press, ch } = await crewOf();
  await press(Sam, 'claim', 'Cells');
  const seen = String(ch('Cells').rev); // Rae's and Lee's pages both say Sam
  assert.doesNotMatch(await press(Lee, 'take', 'Cells', { rev: seen }), /ch=/); assert.equal(ch('Cells').uid, Lee.uid);
  assert.doesNotMatch(await press(Lee, 'take', 'Cells', { rev: seen }), /ch=/); // pressed twice
  assert.match(await press(Rae, 'take', 'Cells', { rev: seen }), /ch=taken/); assert.equal(ch('Cells').uid, Lee.uid);
  for (const rev of ['', '-1', 'x', '1e9', '99999999999']) assert.match(await press(Rae, 'take', 'Cells', { rev }), /ch=taken/);
  await press(Sam, 'give', 'Cells'); assert.equal(ch('Cells').uid, Lee.uid); // not Sam's to give any more
  await press(Lee, 'give', 'Cells'); assert.equal(ch('Cells').uid, null);
  assert.doesNotMatch(await press(Rae, 'take', 'Cells', { rev: seen }), /ch=/); assert.equal(ch('Cells').uid, Rae.uid); // open by then
});

test('chapters: taken over while the claimer is adding their set', async () => {
  const { who: { Sam, Lee }, db, crew, press, ch, n, row } = await crewOf();
  const set = await Sam.set('Mine'), cards = { title: 'Mine', cards: [{ front: 'a', back: 'b' }] };
  // Before the press arrives: nothing is added.
  await press(Sam, 'claim', 'Cells'); await press(Lee, 'take', 'Cells', { rev: String(ch('Cells').rev) });
  assert.match(await press(Sam, 'fill', 'Cells', { set }), /ch=taken/); assert.equal(n('crew_decks'), 0);
  // While the set is being read, and again right after it went in: Lee keeps the chapter, Sam's set is an ordinary deck.
  for (const at of ['load', 'tell']) {
    await press(Lee, 'give', 'Cells'); await press(Sam, 'claim', 'Cells');
    const take = () => takeOver(db, crew, Lee.uid, ch('Cells').id, String(ch('Cells').rev)), told = [];
    const r = await fill(db, crew, Sam.uid, ch('Cells').id, `s-${at}`, { load: async () => { if (at === 'load') await take(); return cards; }, tell: async (t) => { told.push(t); if (at === 'tell') assert.equal((await take()).why, 'filled'); } });
    assert.deepEqual([r, told], [at === 'load' ? { why: 'late' } : {}, ['Mine']]);
    assert.equal(ch('Cells').uid, at === 'load' ? Lee.uid : null);
  }
  assert.match(await row(Lee, 'Cells'), /Mine · 1 card · added by Sam/); // the second time Sam's deck was in first
  // Lee, still on an old page, can't replace what is there, and the chapter given back meanwhile can be filled.
  assert.match(await press(Lee, 'fill', 'Cells', { set: await Lee.set('Late') }), /ch=filled/);
  assert.equal((await claim(db, crew, Lee.uid, ch('Cells').id)).why, 'filled');
  assert.equal(n('crew_decks'), 2);
  await giveBack(db, crew, Sam.uid, ch('Genetics').id);
  assert.doesNotMatch(await press(Sam, 'fill', 'Genetics', { set }), /ch=/); assert.ok(ch('Genetics').deck);
  assert.doesNotMatch(await press(Sam, 'fill', 'Genetics', { set }), /ch=/); // pressed twice
});

test('chapters: a set fills two, and both open again when the deck is taken out or its set is deleted', async () => {
  const { who: { Rae, Sam, Lee }, press, path, ch, row, n, text } = await crewOf();
  for (const how of ['remove', 'delete']) {
    const set = await Sam.set('Both');
    for (const c of ['Cells', 'Genetics']) { await press(Sam, 'claim', c); await press(Sam, 'fill', c, { set }); }
    assert.equal(n('crew_decks'), 1); assert.equal(ch('Cells').deck, ch('Genetics').deck);
    assert.match(await text(Lee), /2 of 3 have a deck/);
    await (how === 'remove' ? Rae.post(path, { act: 'remove_deck', deck: ch('Cells').deck }) : Sam.drop(set));
    for (const c of ['Cells', 'Genetics']) assert.match(await row(Lee, c), /no one is making this yet/);
    assert.deepEqual([ch('Cells').deck, ch('Genetics').deck, ch('Cells').uid], [null, null, null]); // cleaned up, no old claim back
    await press(Lee, 'claim', 'Cells'); assert.equal(ch('Cells').uid, Lee.uid); await press(Lee, 'give', 'Cells');
  }
  // Claimed in the moment before anyone opened the page: the dead deck does not block it.
  const set = await Sam.set('Again'); await press(Sam, 'claim', 'Cells'); await press(Sam, 'fill', 'Cells', { set });
  await Sam.drop(set); await press(Lee, 'claim', 'Cells');
  assert.deepEqual([ch('Cells').uid, ch('Cells').deck], [Lee.uid, null]);
});

test('chapters: leaving, removal, a deleted account and ending the crew', async () => {
  const { who: { Rae, Sam, Lee }, w, sql, press, path, ch, row, n, code } = await crewOf();
  await press(Sam, 'claim', 'Cells'); await press(Sam, 'claim', 'Genetics'); await press(Sam, 'fill', 'Genetics', { set: await Sam.set('Mine') }); await press(Lee, 'claim', 'Evolution');
  await Sam.post(path, { act: 'leave' });
  assert.equal(ch('Cells').uid, null);
  for (const c of ['Cells', 'Genetics']) assert.match(await row(Lee, c), /no one is making this yet/);
  assert.match(await row(Rae, 'Evolution'), /Lee is making this one/); // only the leaver's
  await Sam.post('/crews', { act: 'join', code }); assert.match(await row(Sam, 'Cells'), /no one is making/); // back, with nothing
  await press(Sam, 'claim', 'Cells');
  await Rae.post(path, { act: 'remove', at: String(sql.prepare('SELECT at FROM crew_members WHERE uid = ?').get(Sam.uid).at) }); assert.equal(ch('Cells').uid, null);
  await w.fromDimpy('wipe', { uid: Lee.uid }); assert.equal(ch('Evolution').uid, null);
  // A claim left behind by any other way is never shown and never blocks.
  sql.prepare('UPDATE crew_chapters SET uid = ? WHERE name = ?').run('e'.repeat(32), 'Cells');
  assert.match(await row(Rae, 'Cells'), /no one is making/); await press(Rae, 'claim', 'Cells'); assert.equal(ch('Cells').uid, Rae.uid);
  await Rae.post(path, { act: 'end', sure: 'yes' }); assert.equal(n('crew_chapters'), 0);
});

test('chapters: a full crew, a set that is not theirs, a chapter taken out, and too many presses', async () => {
  let ok = true;
  const { who: { Rae, Sam }, db, sql, crew, path, press, ch, n, text } = await crewOf(['Rae', 'Sam'], { extra: { SIGNIN_LIMIT: { limit: async () => ({ success: ok }) } } });
  const set = await Sam.set('Mine'), id = ch('Cells').id;
  await press(Sam, 'claim', 'Cells');
  for (const bad of ['', 'nope', await Rae.set('Hers')]) assert.match(await press(Sam, 'fill', 'Cells', { set: bad }), /ch=set/);
  for (let k = 0; k < MAX_DECKS; k++) sql.prepare('INSERT INTO crew_decks (id, crew, owner, set_id, title, cards, n, at) VALUES (?, ?, ?, ?, ?, ?, 1, 0)').run(`d${k}`, crew, A, `s${k}`, 't', '[]');
  const full = await press(Sam, 'fill', 'Cells', { set });
  assert.match(full, /ch=decks/); assert.match(await text(Sam, full.match(/\?[^#]*/)[0]), /this crew has 60 decks already/); assert.equal(ch('Cells').uid, B);
  sql.exec('DELETE FROM crew_decks');
  await press(Rae, 'drop', 'Cells', { sure: 'yes' });
  for (const act of ['claim', 'take', 'fill']) assert.match((await Sam.post(path, { act: `chap_${act}`, chapter: id, set })).headers.get('location'), /ch=gone/);
  assert.equal(n('crew_decks'), 0); assert.match(await text(Sam, `?ch=gone&c=${id}`), /that chapter was taken out\./);
  sql.exec('DELETE FROM crew_chapters'); assert.match(await text(Sam, `?ch=gone&c=${id}`), /that chapter was taken out\./); // even with no list left
  assert.match((await Sam.post(path, { act: 'chap_claim', chapter: "x' OR 1=1" })).headers.get('location'), /ch=gone#ch-edit$/);
  await Rae.post(path, { act: 'chap_add', chapters: 'New' });
  ok = false;
  assert.match(await press(Sam, 'claim', 'New'), /ch=slow/); assert.equal(ch('New').uid, null);
  assert.match((await Rae.post(path, { act: 'chap_add', chapters: 'Newer' })).headers.get('location'), /ch=slow/); assert.equal(ch('Newer'), undefined);
  assert.equal((await getChapters(db, crew, A)).length, 1);
});

test('chapters: a long list shows theirs and the next open ones first, in order, each once', async () => {
  const { who: { Rae, Sam }, press, text } = await crewOf(['Rae', 'Sam'], { chapters: Array.from({ length: 30 }, (_, k) => `ch ${k + 1}.`).join('\n') });
  await press(Rae, 'claim', 'ch 1.'); await press(Sam, 'claim', 'ch 20.');
  const h = await text(Sam), names = (x) => [...x.matchAll(/<li class="r ch[^]*?<b>(.*?)<\/b>/g)].map((m) => m[1]);
  const [top, rest] = h.split('<details class="more-ch">');
  assert.deepEqual(names(top), ['ch 2.', 'ch 3.', 'ch 4.', 'ch 5.', 'ch 20.']);
  assert.equal(names(rest).length, 25); assert.match(rest, /show the other 25/);
  const id = h.match(/id="ch-([0-9a-f]{12})" tabindex="-1">(?:(?!<\/li>)[^])*<b>ch 1\.</)[1];
  assert.match(await text(Sam, `?c=${id}&ch=taken`), /<details class="more-ch" open>/); // the row just pressed is never hidden
});

test('chapters: the page script runs under the page policy, and making a set comes back to the crew', async () => {
  const { who: { Rae, Sam }, path, w } = await crewOf(['Rae', 'Sam']);
  const r = await Sam.get(path), h = await r.text(), all = [...h.matchAll(/<script nonce="(\w+)">([^]*?)<\/script>/g)];
  assert.equal(all.length, 2);
  for (const [, n, code] of all) { assert.ok(r.headers.get('content-security-policy').includes(`'nonce-${n}'`)); assert.doesNotThrow(() => new Function(code)); }
  assert.match(await (await Rae.get(`/study/new?back=${path}`)).text(), new RegExp(`name="back" value="${path}"`));
  const save = async (back, title = 'New') => (await w.post('/study', { u: Rae.cookie.slice(9), act: 'cards_new', v: '', title, back, cards: '[{"front":"a","back":"b"}]' }, Rae.cookie)).headers.get('location');
  assert.equal(await save(path), path);
  for (const bad of ['https://evil.example', '//evil.example', `${path}/../../x`, `${path}?act=1`]) assert.equal(await save(bad), '/study');
});

test('chapters: a page left open cannot put a second set in the crew for a chapter that has one', async () => {
  const { who: { Sam }, press, n, row } = await crewOf(), one = await Sam.set('One'), two = await Sam.set('Two');
  await press(Sam, 'claim', 'Cells');
  assert.doesNotMatch(await press(Sam, 'fill', 'Cells', { set: one }), /ch=/);
  assert.match(await press(Sam, 'fill', 'Cells', { set: two }), /ch=filled/);
  assert.equal(n('crew_decks'), 1); assert.match(await row(Sam, 'Cells'), /One/);
  assert.doesNotMatch(await press(Sam, 'fill', 'Cells', { set: one }), /ch=/); // the same press twice says nothing
});

test('a chapter shows usernames: who is making it, and whose deck it is', async () => {
  const { who: { Rae, Sam }, sql, press, row } = await crewOf(['Rae', 'Sam']);
  sql.prepare('INSERT INTO usernames (name, uid, at) VALUES (?, ?, 1)').run('sammy', Sam.uid);
  await press(Sam, 'claim', 'Cells');
  assert.match(await row(Rae, 'Cells'), /@sammy is making this one/);
  await press(Sam, 'fill', 'Cells', { set: await Sam.set('Cell bits') });
  assert.match(await row(Rae, 'Cells'), /@sammy/); assert.doesNotMatch(await row(Rae, 'Cells'), /\bSam\b/);
});
