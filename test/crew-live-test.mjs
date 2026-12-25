// A crew's live round (src/crew-live.js) through the real Worker and its room object, with stand-in sockets: who may open
// one, one deck together, the shared bar, both endings, time, coming back after a lost connection or an eviction, a member
// leaving mid-round, hostile messages, the crew's goal counted once, and everything wiped after the last person goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, fakeCtx, A, B } from './fakes.mjs';
import { addDeck, setGoal, getGoal } from '../src/crews.js';
import { CrewRound, choicesFor, playable, CLOSE, ROUND_MS, COUNTDOWN, EACH, liveSocket } from '../src/crew-live.js';
import { report, cardKey } from '../src/crew-cards.js';

const C = 'c'.repeat(32), D = 'd'.repeat(32), MIN = 60000;
const deckOf = (n, w = 'cell') => ({ title: `${w}s`, cards: Array.from({ length: n }, (_, i) => ({ front: `${w} ${i + 1}?`, back: `the ${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${i} part` })) });

// A crew of Rae (the maker), Sam and Lee with one deck, and Kim outside it. The clock is moved by hand.
async function crewWorld(t, set = deckOf(12)) {
  const w = await world(), db = w.env.INDEX, real = Date.now;
  let shift = 0;
  Date.now = () => real() + shift;
  t.after(() => { Date.now = real; });
  const people = {};
  for (const [k, uid, name] of [['rae', A, 'Rae'], ['sam', B, 'Sam'], ['lee', C, 'Lee'], ['kim', D, 'Kim']]) {
    const u = new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u'), cookie = `__Host-o=${u}`;
    people[k] = { uid, name, cookie, get: (p) => w.req(p, { headers: { cookie } }), post: (p, f) => w.post(p, f, cookie) };
  }
  const { rae, sam, lee } = people;
  const id = (await rae.post('/crews', { act: 'make', name: 'Bio 101' })).headers.get('location').match(/[0-9a-f]{12}/)[0];
  const code = db.db.prepare('SELECT code FROM crews').get().code;
  for (const p of [sam, lee]) await p.post('/crews', { act: 'join', code });
  await addDeck(db, id, A, 'set1', set);
  const deck = db.db.prepare('SELECT id FROM crew_decks').get().id;
  const room = () => w.rounds.get(id), sql = (q, ...a) => room().ctx.storage.sql.exec(q, ...a).toArray();
  const open = (p, headers = {}) => w.req(`/crews/${id}/live/ws`, { headers: { cookie: p.cookie, upgrade: 'websocket', origin: 'https://cramdeck.example', ...headers } });
  // One page: what it was told last of each kind, and what it can press.
  const join = async (p) => {
    const r = await open(p);
    assert.equal(r.status, 101);
    const s = r.webSocket, last = (k) => s.got.findLast((m) => m.t === k);
    const page = { s, last, uid: p.uid, raw: (x) => room().webSocketMessage(s.near, x), say: (m) => page.raw(JSON.stringify(m)), q: () => s.got.findLast((m) => m.q)?.q,
      close: () => { s.near.readyState = 3; return room().webSocketClose(s.near, 1006, '', false); },
      // The right choice, read from the room (the page is never told).
      right: () => { const q = JSON.parse(sql('SELECT q FROM players WHERE uid = ?', p.uid)[0].q); return q.o.indexOf(q.n); },
      hit: async (ok = true) => { shift += 1500; const k = page.right(), n = page.q().opts.length; await page.say({ a: 'answer', id: page.q().id, c: ok ? k : (k + 1) % n }); } };
    return page;
  };
  const evict = () => { const old = room(); w.rounds.set(id, new CrewRound(old.ctx, w.env)); };
  const start = async (p) => { await p.say({ a: 'start', deck }); shift += COUNTDOWN; };
  return { w, db, ...people, id, deck, room, sql, open, join, evict, start, wait: (ms) => { shift += ms; }, ping: (...ps) => ps.forEach((p) => { p.s.near.pinged = new Date(Date.now()); }) };
}

test('only a signed-in member, from our own page, can open the room or its socket', async (t) => {
  const { w, rae, kim, id, open } = await crewWorld(t);
  assert.equal((await w.req(`/crews/${id}/live`)).headers.get('location'), '/dimpyonboarding');
  const out = await kim.get(`/crews/${id}/live`);
  assert.equal(out.status, 404);
  assert.match(await out.text(), /Only members can open a crew/);
  const page = await rae.get(`/crews/${id}/live`), html = await page.text();
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /connect-src 'self' wss:\/\/cramdeck\.example;/);
  assert.match(html, new RegExp(`data-url="https://cramdeck\\.example/crews/join/[A-Z]{6}"`));
  assert.doesNotMatch(html, new RegExp(A));
  assert.equal((await open(kim)).status, 403);
  assert.equal((await open({ cookie: '' })).status, 403);
  assert.equal((await open(rae, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await open(rae, { origin: 'null' })).status, 403);
  assert.equal((await w.req(`/crews/${id}/live/ws`, { headers: { cookie: rae.cookie, upgrade: 'websocket' } })).status, 403); // no Origin
  assert.equal((await rae.get(`/crews/${id}/live/ws`)).status, 426);
  assert.equal((await rae.post(`/crews/${id}/live`, {})).status, 404);
  assert.equal(w.rounds.get(id)?.ctx.getWebSockets().length || 0, 0);
});

test('the room itself refuses someone who is not a member, whatever the Worker thought', async (t) => {
  const { w, id, rae, join, room } = await crewWorld(t);
  await join(rae);
  const r = await liveSocket(new Request(`https://cramdeck.example/crews/${id}/live/ws`, { headers: { upgrade: 'websocket', origin: 'https://cramdeck.example' } }), w.env, id, D);
  assert.equal(r.status, 403);
  assert.deepEqual(room().names(), ['Rae']);
});

test('opening sockets is limited by account', async (t) => {
  const { w, rae, open } = await crewWorld(t);
  const keys = [];
  w.env.SIGNIN_LIMIT = { limit: async ({ key }) => { keys.push(key); return { success: false }; } };
  assert.equal((await open(rae)).status, 429);
  assert.deepEqual(keys, [`crew:${A}`]);
});

test('three players: names in the room, own questions, one bar, everyone wins, no id and no answer sent', async (t) => {
  const { rae, sam, lee, id, deck, join, start, sql } = await crewWorld(t);
  assert.match(await (await sam.get(`/crews/${id}`)).text(), new RegExp(`<a class="go" href="/crews/${id}/live">play together</a>`));
  const [r, s, l] = [await join(rae), await join(sam), await join(lee)];
  assert.match(await (await sam.get(`/crews/${id}`)).text(), /\/live">join the round<\/a>/);
  assert.deepEqual(r.last('here').here, ['Rae', 'Sam', 'Lee']);
  assert.deepEqual(l.last('state').decks.map((d) => [d.id, d.n]), [[deck, 12]]);
  await s.say({ a: 'pick', deck });
  assert.equal(r.last('deck').deck.title, 'cells');
  await start(s); // not the maker
  for (const p of [r, s, l]) {
    const st = p.last('state');
    assert.deepEqual([st.phase, st.target, st.done, st.q.opts.length], ['play', 30, 0, 4]);
    assert.ok(st.left > ROUND_MS && st.go <= COUNTDOWN);
    assert.deepEqual(Object.keys(st.q).sort(), ['ask', 'id', 'opts']);
  }
  for (let k = 0; k < 9; k++) for (const p of [r, s, l]) await p.hit();
  assert.equal(l.last('bar').done, 27);
  await r.hit(); await r.hit();
  assert.equal(sql('SELECT count(*) AS n FROM players')[0].n, 3);
  await s.hit();
  for (const p of [r, s, l]) assert.deepEqual([p.last('state').phase, p.last('state').last.won, p.last('state').last.done], ['wait', true, 30]);
  // Nothing of the questions stays, and nobody's page ever heard an id, a name next to a number, or the right answer early.
  assert.equal(sql('SELECT count(*) AS n FROM players')[0].n, 0);
  assert.deepEqual(sql("SELECT k FROM room WHERE k IN ('cards', 'order')"), []);
  const all = JSON.stringify([r, s, l].map((p) => p.s.got));
  for (const u of [A, B, C]) assert.ok(!all.includes(u));
  for (const m of [r, s, l].flatMap((p) => p.s.got)) if (m.q) assert.ok(!('n' in m.q) && !('o' in m.q));
});

test('a miss shows the right answer, fills nothing, and that card comes back 2 to 5 cards later', async (t) => {
  const { rae, join, start, sql } = await crewWorld(t);
  const r = await join(rae);
  await start(r);
  const n = JSON.parse(sql('SELECT q FROM players')[0].q).n, right = r.right();
  await r.hit(false);
  assert.deepEqual([r.last('mark').ok, r.last('mark').right], [false, right]);
  assert.equal(r.last('bar'), undefined);
  let k = 1;
  while (JSON.parse(sql('SELECT q FROM players')[0].q).n !== n) { await r.hit(); k++; }
  assert.ok(k >= 2 && k <= 5, `after ${k}`);
});

test('time up: so close, by the alarm, or by the first message when the alarm is late; then play again', async (t) => {
  const { rae, sam, join, start, room, wait, ping } = await crewWorld(t);
  const r = await join(rae), s = await join(sam);
  await start(r); await r.hit();
  assert.ok(Math.abs(room().ctx.storage.alarm - (Date.now() - 1500 + ROUND_MS)) < 500); // the alarm is set for the end
  await room().alarm(); // an early or repeated alarm ends nothing
  assert.equal(room().room.phase, 'play');
  wait(ROUND_MS); ping(r, s);
  await room().alarm();
  assert.deepEqual([s.last('state').phase, s.last('state').last.won, s.last('state').last.done, s.last('state').last.target], ['wait', false, 1, 20]);
  await start(s);
  assert.deepEqual([r.last('state').phase, r.last('state').done, r.last('state').last], ['play', 0, null]);
  wait(ROUND_MS + 10);
  const before = r.s.got.length;
  await r.say({ a: 'answer', id: r.q().id, c: r.right() }); // too late to count
  assert.deepEqual([r.last('state').phase, r.last('state').last.done], ['wait', 0]);
  assert.ok(!r.s.got.slice(before).some((m) => m.t === 'mark' || m.t === 'bar'));
});

test('one player alone, and people who come later do not raise the goal', async (t) => {
  const { rae, sam, join, start } = await crewWorld(t);
  const r = await join(rae);
  await start(r);
  assert.equal(r.last('state').target, EACH);
  const s = await join(sam);
  assert.deepEqual([s.last('state').phase, s.last('state').target, s.last('state').q.opts.length], ['play', EACH, 4]);
  await s.hit(); await s.hit();
  for (let k = 0; k < 8; k++) await r.hit();
  assert.equal(s.last('state').last.won, true);
});

test('an eviction mid-round loses nothing: same question, same bar, same end', async (t) => {
  const { rae, sam, join, start, evict, room, db, id, wait } = await crewWorld(t);
  await setGoal(db, id, A, '100');
  const r = await join(rae), s = await join(sam);
  await start(r); await r.hit(); await s.hit();
  const q = r.q();
  evict();
  await r.say({ a: 'sync' });
  assert.deepEqual(r.last('state').q, q);
  assert.equal(r.last('state').done, 2);
  await r.hit();
  assert.equal(s.last('bar').done, 3);
  evict();
  wait(ROUND_MS);
  await room().alarm();
  assert.equal(s.last('state').last.done, 3);
  assert.equal((await getGoal(db, id)).done, 3);
});

test('a lost connection comes back to the same question; a second tab replaces the first', async (t) => {
  const { rae, sam, join, start, room } = await crewWorld(t);
  const r = await join(rae), s = await join(sam);
  await start(r); await r.hit();
  const q = r.q();
  await r.close();
  assert.deepEqual(s.last('here').here, ['Sam']);
  const r2 = await join(rae);
  assert.deepEqual([r2.q(), r2.last('state').done], [q, 1]);
  const r3 = await join(rae);
  assert.equal(r2.s.code, CLOSE.moved);
  assert.deepEqual(room().names(), ['Sam', 'Rae']);
  const n = r3.s.got.length;
  await r2.say({ a: 'answer', id: q.id, c: r3.right() }); // the old tab is deaf and dumb
  assert.equal(r3.s.got.length, n);
  assert.equal(room().room.done, 1);
  // Two tabs opened at the same moment: exactly one stays, the newest.
  const [a, b] = await Promise.all([join(sam), join(sam)]);
  // Which of the two gets to the room first is up to the machine, so they are put in the order they got there.
  const order = (...l) => l.sort((x, y) => room().who(x.s.near).at - room().who(y.s.near).at).map((x) => x.s.code);
  assert.deepEqual([...order(a, b), s.s.code], [CLOSE.moved, null, CLOSE.moved]);
  // The older of two is checked last: it still gives way to the newer one.
  const real = room().crewNow.bind(room());
  let slow = 40;
  room().crewNow = async (c) => { const ms = slow; slow = 0; const now = await real(c); await new Promise((x) => setTimeout(x, ms)); return now; };
  const two = await Promise.all([join(sam), join(sam)]);
  assert.deepEqual([...order(...two), room().names()], [CLOSE.moved, null, ['Rae', 'Sam']]);
});

test('two people press start at once: one round, with the first one\'s deck', async (t) => {
  const { rae, sam, join, room, db, id, deck } = await crewWorld(t);
  await addDeck(db, id, B, 'set2', deckOf(5, 'atom'));
  const other = db.db.prepare("SELECT id FROM crew_decks WHERE set_id = 'set2'").get().id;
  const r = await join(rae), s = await join(sam);
  await Promise.all([r.say({ a: 'start', deck }), s.say({ a: 'start', deck: other })]);
  const rid = room().room.rid;
  await s.say({ a: 'start', deck: other }); await r.say({ a: 'pick', deck: other });
  assert.deepEqual([room().room.rid, room().room.deck.id, s.last('state').deck.id], [rid, deck, deck]);
  assert.equal(r.s.got.filter((m) => m.t === 'state' && m.phase === 'play').length, 1);
});

test('decks a round cannot use: under 4 cards, all one answer, taken out, another crew\'s, nonsense', async (t) => {
  const { rae, join, db, id, room, deck } = await crewWorld(t);
  await addDeck(db, id, A, 'few', deckOf(3));
  await addDeck(db, id, A, 'same', { title: 'same', cards: ['a', 'b', 'c', 'd'].map((x) => ({ front: x, back: 'Yes ' })) });
  await addDeck(db, id, A, 'theirs', deckOf(6));
  const of = (x) => db.db.prepare('SELECT id FROM crew_decks WHERE set_id = ?').get(x).id;
  const few = of('few'), same = of('same'), theirs = of('theirs');
  db.db.prepare('UPDATE crew_decks SET crew = ? WHERE id = ?').run('f'.repeat(12), theirs);
  const r = await join(rae);
  assert.ok(!r.last('state').decks.some((d) => d.id === few || d.id === theirs));
  for (const [d, why] of [[few, 'gone'], [same, 'same'], [theirs, 'gone'], ['x', 'gone'], [{ a: 1 }, 'gone'], [undefined, 'gone']]) {
    r.s.got.length = 0;
    await r.say({ a: 'start', deck: d });
    assert.equal(r.last('no').why, why);
  }
  db.db.prepare('DELETE FROM crew_decks WHERE id = ?').run(deck);
  await r.say({ a: 'start', deck });
  assert.equal(r.last('no').why, 'gone');
  assert.ok(!r.last('here').decks.some((d) => d.id === deck)); // the page's list is made right
  assert.equal(room().room.phase, 'wait');
});

test('a deck taken out or changed mid-round: the round goes on as it started, and a deck that is gone counts for nothing', async (t) => {
  const { rae, sam, join, start, db, id, room, wait } = await crewWorld(t);
  await setGoal(db, id, A, '100');
  const r = await join(rae), s = await join(sam);
  await start(r); await r.hit();
  db.db.prepare('DELETE FROM crew_decks').run();
  await s.hit();
  assert.equal(r.last('bar').done, 2);
  wait(ROUND_MS);
  await room().alarm();
  assert.equal((await getGoal(db, id)).done, 0);
});

test('choices: four cards, the same answer twice, the same question twice, signs, formulas', () => {
  const c = (front, back) => ({ front, back });
  const four = [c('1', 'heart'), c('2', 'lung'), c('3', 'liver'), c('4', 'skin')];
  for (let n = 0; n < 4; n++) assert.deepEqual(choicesFor(four, n).sort(), [0, 1, 2, 3]);
  // Two cards with one answer: it is never offered beside itself, so three choices.
  const dup = [c('1', 'heart'), c('2', ' Heart'), c('3', 'liver'), c('4', 'skin')];
  for (let k = 0; k < 30; k++) { const o = choicesFor(dup, 0); assert.ok(!o.includes(1) && o.length === 3); assert.equal(choicesFor(dup, 2).filter((x) => x < 2).length, 1); }
  // Two answers to one question: both are right, so they never stand together.
  const twice = [c('a base', 'adenine'), c('A  base', 'thymine'), c('x', 'liver'), c('y', 'skin')];
  for (let k = 0; k < 30; k++) assert.ok(!choicesFor(twice, 0).includes(1));
  // Numbers and formulas that only differ in a sign are different answers.
  const signs = [c('a', '-1'), c('b', '1'), c('c', '$x^2$'), c('d', '$x_2$')];
  for (let n = 0; n < 4; n++) assert.equal(choicesFor(signs, n).length, 4);
  // An answer inside another one is offered only when nothing better is left.
  const near = [c('1', 'cell'), c('2', 'the cell'), c('3', 'lung'), c('4', 'skin'), c('5', 'liver')];
  for (let k = 0; k < 30; k++) assert.ok(!choicesFor(near, 0).includes(1));
  assert.deepEqual(playable([c('1', 'yes'), c('2', 'yes'), c('3', 'yes'), c('4', 'no')]), [0, 1, 2, 3]);
  assert.deepEqual(playable([c('1', 'yes'), c('2', 'yes'), c('3', 'YES'), c('4', 'yes ')]), []);
  assert.deepEqual(playable([c('q', 'a'), c('q', 'b'), c('q', 'c'), c('q', 'd')]), []);
});

test('exactly 4 cards last the whole round, never the same card twice running', async (t) => {
  const { rae, sam, join, start, sql } = await crewWorld(t, deckOf(4));
  const r = await join(rae), s = await join(sam);
  await start(r);
  let was = null;
  for (let k = 0; k < 19; k++) {
    const n = JSON.parse(sql('SELECT q FROM players WHERE uid = ?', A)[0].q).n;
    assert.notEqual(n, was); was = n;
    await r.hit(k % 5 !== 2 || k > 14);
  }
  assert.ok(s.last('bar').done >= 15);
});

test('formulas arrive drawn, everything else as text the page does not read as HTML', async (t) => {
  const { rae, join, start } = await crewWorld(t, { title: 'x', cards: [{ front: '$x^2$', back: '<img src=x onerror=alert(1)>' }, { front: '<b>b</b>', back: '$\\frac{1}{2}$ <i>' }, { front: 'c', back: 'three' }, { front: 'd', back: 'four' }] });
  const r = await join(rae);
  await start(r);
  const sides = r.q().opts.concat(r.q().ask);
  assert.equal(sides.find((x) => x.t.includes('<img')).h, undefined);
  const half = sides.find((x) => x.t.includes('frac')).h;
  assert.match(half, /class="katex/);
  assert.match(half, /&lt;i&gt;$/);
});

test('hostile messages: junk, wrong shapes, old and repeated answers, too fast, too long, too many', async (t) => {
  const { rae, sam, join, start, room, wait } = await crewWorld(t);
  const r = await join(rae), s = await join(sam);
  await start(r);
  for (const x of ['', 'null', '[]', '7', '{', '{"a":"finish"}', '{"a":"__proto__"}', '{"a":"answer"}']) await r.raw(x);
  const id = r.q().id, right = r.right();
  wait(BURST_WAIT);
  for (const [i, c] of [[id, -1], [id, 4], [id, 1.5], [id, '0'], [id, null], [id + 1, right], [String(id), right]]) await r.say({ a: 'answer', id: i, c });
  assert.equal(room().room.done, 0);
  assert.equal(r.last('mark'), undefined);
  await r.say({ a: 'answer', id, c: right });
  await r.say({ a: 'answer', id, c: right }); // a double press
  assert.equal(room().room.done, 1);
  await r.say({ a: 'answer', id: r.q().id, c: r.right() }); // faster than anyone can read
  assert.equal(room().room.done, 1);
  assert.ok(r.last('q').wait > 0);
  assert.equal(r.last('q').q.id, r.q().id);
  await s.raw('x'.repeat(201));
  assert.equal(s.s.code, CLOSE.big);
  const s2 = await join(sam);
  await s2.raw(new ArrayBuffer(8));
  assert.equal(s2.s.code, CLOSE.big);
  const s3 = await join(sam);
  for (let k = 0; k < 25; k++) await s3.raw('{}');
  assert.equal(s3.s.code, CLOSE.fast);
  assert.deepEqual(room().names(), ['Rae']);
});
const BURST_WAIT = 5001;

test('leaving, being removed and deleting an account close that person\'s socket at once; ending the crew closes all', async (t) => {
  const { w, rae, sam, lee, id, db, join, start, room, sql } = await crewWorld(t);
  await setGoal(db, id, A, '100');
  const r = await join(rae), s = await join(sam), l = await join(lee);
  await start(r); await s.hit(); await l.hit();
  await sam.post(`/crews/${id}`, { act: 'leave' });
  assert.equal(s.s.code, CLOSE.out);
  assert.equal(sql('SELECT count(*) AS n FROM players WHERE uid = ?', B)[0].n, 0);
  await s.raw('{"a":"sync"}');
  assert.deepEqual([r.last('here').here, room().room.target, room().room.done], [['Rae', 'Lee'], 30, 2]); // the round goes on as it was
  await w.fromDimpy('wipe', { uid: C });
  assert.equal(l.s.code, CLOSE.out);
  const at = db.db.prepare('SELECT count(*) AS n FROM crew_members').get().n;
  assert.equal(at, 1);
  await sam.post('/crews', { act: 'join', code: db.db.prepare('SELECT code FROM crews').get().code });
  const s2 = await join(sam);
  await rae.post(`/crews/${id}`, { act: 'remove', at: String(db.db.prepare('SELECT at FROM crew_members WHERE uid = ?').get(B).at) });
  assert.equal(s2.s.code, CLOSE.out);
  await rae.post(`/crews/${id}`, { act: 'end', sure: 'yes' });
  assert.equal(r.s.code, CLOSE.out);
  assert.equal(room().has(), false); // nothing left of the room
  assert.equal(room().ctx.storage.alarm, null);
});

test('someone removed while the Worker could not tell the room: out at the next start and the next alarm', async (t) => {
  const { rae, sam, lee, db, join, start, room, ping } = await crewWorld(t);
  const r = await join(rae), s = await join(sam), l = await join(lee);
  db.db.prepare('DELETE FROM crew_members WHERE uid = ?').run(B);
  await start(r);
  assert.deepEqual([s.s.code, r.last('state').target], [CLOSE.out, 20]);
  db.db.prepare('DELETE FROM crew_members WHERE uid = ?').run(C);
  ping(r, l);
  await room().alarm();
  assert.equal(l.s.code, CLOSE.out);
});

test('removed at the very moment of joining: the socket does not stay', async (t) => {
  const { w, rae, sam, id, db, join, room } = await crewWorld(t);
  await join(rae);
  // The room has read the members already when the removal lands and the Worker's call comes in.
  const real = room().crewNow.bind(room());
  let first = true;
  room().crewNow = async (c) => { const now = await real(c); if (first) { first = false; db.db.prepare('DELETE FROM crew_members WHERE uid = ?').run(B); await w.env.ROUND.get(id).check(id); } return now; };
  const r = await w.req(`/crews/${id}/live/ws`, { headers: { cookie: sam.cookie, upgrade: 'websocket', origin: 'https://cramdeck.example' } });
  assert.deepEqual(room().names(), ['Rae']);
  assert.equal(r.webSocket?.code ?? CLOSE.out, CLOSE.out);
});

test('the end counts once, each card once, only for people still in the crew, also when the alarm runs twice', async (t) => {
  const { rae, sam, lee, db, id, deck, join, start, room, wait } = await crewWorld(t, deckOf(4));
  await setGoal(db, id, A, '100');
  const r = await join(rae), s = await join(sam), l = await join(lee);
  await start(r);
  for (let k = 0; k < 9; k++) await r.hit(); // 4 different cards, some twice
  await s.hit(); await s.hit(); await l.hit();
  assert.equal((await getGoal(db, id)).done, 0); // not before the end
  await lee.post(`/crews/${id}`, { act: 'leave' });
  wait(ROUND_MS);
  await Promise.all([room().alarm(), room().alarm(), r.say({ a: 'sync' })]);
  await room().alarm();
  assert.equal((await getGoal(db, id)).done, 6);
  assert.deepEqual(db.db.prepare('SELECT uid, deck, n FROM crew_counts ORDER BY uid').all().map((x) => ({ ...x })), [{ uid: A, deck, n: 4 }, { uid: B, deck, n: 2 }]);
});

test('the database down at the end: the room still ends, and nothing is tried twice', async (t) => {
  const { w, rae, db, id, join, start, room, wait } = await crewWorld(t);
  await setGoal(db, id, A, '100');
  const r = await join(rae);
  await start(r); await r.hit();
  const real = w.env.INDEX, err = console.error;
  let tries = 0;
  w.env.INDEX = { prepare: () => { throw new Error('down'); }, batch: async () => { tries++; throw new Error('down'); } };
  console.error = () => { tries++; };
  wait(ROUND_MS);
  await room().alarm();
  w.env.INDEX = real; console.error = err;
  assert.equal(r.last('state').phase, 'wait');
  assert.equal(tries, 1);
  await room().alarm();
  assert.equal((await getGoal(db, id)).done, 0);
});

test('more than 50 right cards are all counted, in sends the goal takes', async (t) => {
  const { rae, sam, lee, db, id, join, start, room, wait } = await crewWorld(t, deckOf(80));
  await setGoal(db, id, A, '500');
  const r = await join(rae); await join(sam); await join(lee);
  await start(r);
  room().save({ target: 500 });
  for (let k = 0; k < 60; k++) await r.hit();
  const n = new Set(JSON.parse(room().sql('SELECT ok FROM players WHERE uid = ?', A)[0].ok)).size;
  assert.equal(n, 60);
  wait(ROUND_MS);
  await room().alarm();
  assert.equal((await getGoal(db, id)).done, 60);
});

test('a phone that went to sleep does not raise the goal, and is closed in time', async (t) => {
  const { rae, sam, join, start, room, wait, ping } = await crewWorld(t);
  const r = await join(rae), s = await join(sam);
  wait(80000); ping(r);
  await start(r);
  assert.deepEqual([s.s.code, r.last('state').target], [CLOSE.dead, 10]);
  const s2 = await join(sam); // awake again: back in, the goal as it was
  assert.deepEqual([s2.last('state').phase, s2.last('state').target], ['play', 10]);
  wait(ROUND_MS); ping(r);
  await room().alarm();
  assert.equal(s2.s.code, CLOSE.dead);
  assert.deepEqual(r.last('here').here, ['Rae']);
});

test('everything is wiped 10 minutes after the last person goes, not before, and not while someone is here', async (t) => {
  const { rae, sam, id, join, start, room, wait, ping } = await crewWorld(t);
  const r = await join(rae), s = await join(sam);
  await start(r); await r.hit();
  await r.close(); await s.close();
  wait(ROUND_MS);
  await room().alarm(); // the round ends with nobody there
  assert.equal(room().room.phase, 'wait');
  const due = room().ctx.storage.alarm - Date.now();
  assert.ok(due > 6 * MIN && due <= 10 * MIN);
  const r2 = await join(rae);
  assert.equal(r2.last('state').last.won, false);
  wait(20 * MIN); ping(r2);
  await room().alarm();
  assert.ok(room().has());
  await r2.close();
  wait(9 * MIN); await room().alarm();
  assert.ok(room().has());
  wait(MIN + 1); await room().alarm();
  assert.equal(room().has(), false);
  assert.equal(room().ctx.storage.alarm, null);
  // Looking at an empty room makes nothing.
  assert.match(await (await rae.get(`/crews/${id}`)).text(), />play together<\/a>/);
  assert.equal(room().has(), false);
  assert.equal((await join(sam)).last('state').last, null);
});

test('connections that die without a word are still wiped on time', async (t) => {
  const { rae, join, room, wait } = await crewWorld(t);
  await join(rae);
  wait(5 * MIN); await room().alarm();
  assert.deepEqual(room().names(), []);
  assert.ok(room().has());
  wait(5 * MIN); await room().alarm();
  assert.equal(room().has(), false);
});

test('a page closed while the room was still checking it leaves nothing behind', async (t) => {
  const { w, rae, id, open, room } = await crewWorld(t);
  const o = w.env.ROUND.get(id), real = o.crewNow.bind(o);
  o.crewNow = async (c) => { const now = await real(c), [ws] = o.ctx.getWebSockets(); ws.readyState = 3; await o.webSocketClose(ws); return now; };
  await open(rae);
  assert.equal(room().has(), false);
});

test('the crew page has the button only when there is something to play', async (t) => {
  const { w, rae, id, db } = await crewWorld(t, deckOf(3));
  assert.doesNotMatch(await (await rae.get(`/crews/${id}`)).text(), /\/live"/);
  await addDeck(db, id, A, 'more', deckOf(4));
  assert.match(await (await rae.get(`/crews/${id}`)).text(), /\/live">play together/);
  w.env.ROUND = { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error('down'); } }) };
  assert.equal((await rae.get(`/crews/${id}`)).status, 200); // the room being down does not take the page with it
});

test('a room nobody opened answers without keeping anything', async () => {
  const ctx = fakeCtx('x'), o = new CrewRound(ctx, {});
  assert.deepEqual(await (await o.fetch(new Request('https://round/status', { headers: { 'x-crew': 'x' } }))).json(), { on: false });
  await o.fetch(new Request('https://round/check', { headers: { 'x-crew': 'x' } }));
  await o.alarm();
  assert.equal(o.has(), false);
  assert.equal((await o.fetch(new Request('https://round/join', { headers: { 'x-crew': 'x', 'x-uid': A } }))).status, 404);
});

test('a round covers the cards got right and keeps the misses, a card missed and then right as both, and once', async (t) => {
  const { rae, sam, db, id, join, start, room, sql, wait } = await crewWorld(t, deckOf(12));
  const r = await join(rae), s = await join(sam);
  await start(r);
  const first = JSON.parse(sql('SELECT q FROM players WHERE uid = ?', A)[0].q).n;
  await r.hit(false); // missed, then right when it comes back
  for (let k = 0; k < 8; k++) await r.hit();
  await s.hit(false);
  const p = (u) => { const x = sql('SELECT ok, miss FROM players WHERE uid = ?', u)[0]; return [JSON.parse(x.ok), JSON.parse(x.miss)]; };
  const [ok, miss] = p(A), [, samMiss] = p(B);
  assert.ok(ok.includes(first)); assert.deepEqual(miss, [first]); assert.equal(samMiss.length, 1);
  wait(ROUND_MS);
  await room().alarm(); await room().alarm();
  const n = (q, ...a) => db.db.prepare(q).get(...a).n;
  assert.equal(n('SELECT count(*) AS n FROM crew_cover'), ok.length);
  assert.equal(n('SELECT count(*) AS n FROM crew_misses WHERE uid = ?', A), 1);
  assert.equal(n('SELECT count(*) AS n FROM crew_misses WHERE uid = ?', B), 1);
  assert.equal(sql('SELECT count(*) AS n FROM owed')[0].n, 0);
});

test('a deck changed during a round: cards still in it are covered or missed, changed ones are not', async (t) => {
  const { rae, sam, db, id, join, start, room, wait } = await crewWorld(t, deckOf(12));
  await setGoal(db, id, A, '500');
  const r = await join(rae); await join(sam);
  await start(r); await r.hit(); await r.hit(false); await r.hit();
  const [gone, kept] = JSON.parse(room().sql('SELECT ok FROM players WHERE uid = ?', A)[0].ok), now = deckOf(12);
  now.cards[gone] = { front: 'new', back: 'words' }; now.cards.reverse();
  wait(10); await addDeck(db, id, A, 'set1', now);
  wait(ROUND_MS); await room().alarm();
  assert.equal((await getGoal(db, id)).done, 2);
  assert.deepEqual(db.db.prepare('SELECT card FROM crew_cover').all().map((x) => x.card), [cardKey(deckOf(12).cards[kept])]);
  assert.equal(db.db.prepare('SELECT count(*) AS n FROM crew_misses').get().n, 1);
});

test('the same set added again keeps its version, so a page or round already open still counts; other cards move it', async (t) => {
  const { db, id, deck } = await crewWorld(t, deckOf(12)), at = () => db.db.prepare('SELECT at FROM crew_decks').get().at, was = at();
  await addDeck(db, id, A, 'set1', deckOf(12)); assert.equal(at(), was);
  await report(db, { crew: id, uid: A, deck, at: was, ok: [0], miss: [] });
  assert.equal(db.db.prepare('SELECT count(*) AS n FROM crew_cover').get().n, 1);
  await addDeck(db, id, A, 'set1', deckOf(13)); assert.ok(at() > was);
});

test('logging out closes that account\'s open round and nobody else\'s', async (t) => {
  const { rae, sam, w, join } = await crewWorld(t);
  const r = await join(rae), s = await join(sam);
  await w.post('/logout', {}, sam.cookie);
  assert.equal(s.s.code, CLOSE.logout); assert.equal(r.s.near.readyState, 1);
  await s.say({ a: 'start', deck: 'x' });
  assert.equal(r.last('state').phase, 'wait');
});

test('an old sign-in that logs out again closes nothing: the round of the new one stays', async (t) => {
  const { w, sam, join, room } = await crewWorld(t);
  await w.post('/logout', {}, sam.cookie);
  const u = new URL((await w.fromDimpy('link', { uid: sam.uid, name: 'Sam' })).url).searchParams.get('u'), again = { ...sam, cookie: `__Host-o=${u}` };
  const s = await join(again);
  await w.post('/logout', {}, sam.cookie);
  assert.equal(s.s.near.readyState, 1); assert.deepEqual(room().names(), ['Sam']);
  await w.post('/logout', {}, again.cookie);
  assert.equal(s.s.code, CLOSE.logout);
});

test('a big round saves a few people at a time and the alarm does the rest, each once', async (t) => {
  const { db, id, deck, rae, join, room, sql } = await crewWorld(t);
  await setGoal(db, id, A, '500'); await join(rae);
  const uids = Array.from({ length: 11 }, (_, k) => k.toString(16).repeat(32));
  for (const u of uids) {
    db.db.prepare("INSERT OR IGNORE INTO crew_members (crew, uid, name, at) VALUES (?, ?, 'x', 1)").run(id, u);
    sql('INSERT OR REPLACE INTO owed (uid, deck, ok, miss) VALUES (?, ?, ?, ?)', u, deck, JSON.stringify(deckOf(2).cards.map(cardKey)), '[]');
  }
  const left = [];
  for (let k = 0; k < 4; k++) { await room().alarm(); left.push(sql('SELECT count(*) AS n FROM owed')[0].n); }
  assert.deepEqual(left, [7, 3, 0, 0]);
  assert.equal((await getGoal(db, id)).done, 22);
});

test('a username is the name in the room, and its first letter, not the @, stands for it', async (t) => {
  const { db, rae, sam, join, room, id } = await crewWorld(t);
  db.db.prepare('INSERT INTO usernames (name, uid, at) VALUES (?, ?, 1)').run('sammy', B);
  await join(rae); await join(sam);
  assert.deepEqual(room().names().sort(), ['@sammy', 'Rae']);
  assert.match(await (await rae.get(`/crews/${id}/live`)).text(), /replace\(\/\^@\//);
});
