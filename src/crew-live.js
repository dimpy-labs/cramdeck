// A crew's live round (Ethan, 2026-12-22: "I like everything but 4"): members play one deck at the same time and fill one
// shared bar. /crews/<id>/live is the page. CrewRound is a Durable Object, one per crew, that holds the room: who is here,
// the deck, everyone's questions and the time. No scores: nobody is shown a number about one person, their own included.
// - The Worker checks the sign-in, the Origin and the membership before a socket opens, and the object checks the
//   membership again itself. Leaving, removal, ending the crew and deleting an account call roundCheck, which makes the
//   object compare everyone connected with the crew's members and close the rest.
// - Sockets use the hibernation API, so the object may leave memory at any time. All that matters is in its SQLite
//   storage or attached to the socket. One alarm does the end of a round, a look every 5 minutes, and the wipe.
// - The right answer never goes out before an answer. No account id ever goes out.
import { cleanEnv } from './crypto.js';
import { esc } from './frame.js';
import { page, MASCOT } from './community.js';
import { pageHeaders } from './cards.js';
import { cardHtml } from './math.js';
import { reportKeys, cardKey } from './crew-cards.js';
import { countCards, getDeck, MAX_MEMBERS, MAX_BATCH } from './crews.js';
import { NAMED, shown } from './usernames.js';

export const ROUND_MS = 180000, COUNTDOWN = 3000, EACH = 10, MIN_CARDS = 4;
const SETTLE = 4; // people whose cards are saved in one run
const WIPE = 600000, LOOK = 300000; // wiped this long after the last person went; how often the alarm looks while anyone is here
const HERE = 70000, DEAD = 150000; // a page pings every 20 seconds: how old a ping may be to count at the start, and to stay
// How soon after an answer the next one is taken: the page shows what was right first, and nobody reads a card faster.
const AFTER_RIGHT = 1100, AFTER_MISS = 1400;
const MAX_MSG = 200, BURST = 20, BURST_MS = 5000; // the longest message, and how many a socket may send in 5 seconds
// Why a socket was closed. The page knows these numbers.
export const CLOSE = { moved: 4001, out: 4003, logout: 4004, fast: 4008, big: 4009, dead: 4010, paused: 4013 };

// ---- questions -----------------------------------------------------------------------------------------------------

const mix = (a) => { for (let x = a.length - 1; x > 0; x--) { const y = Math.floor(Math.random() * (x + 1)); [a[x], a[y]] = [a[y], a[x]]; } return a; };
// The same text to a reader, signs kept (so -1 and 1 differ), and the study page's looser "same answer" (norm in src/cards.js).
const same = (t) => String(t).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const loose = (t) => String(t).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/^(the|a|an) /, '').trim();

// The cards whose answers can stand beside card n's as wrong ones: a different answer, and not a card that asks the same
// thing. First those nobody could call right too, closest in length and words. The rest only when there are too few.
export function choicesFor(cards, n) {
  const me = cards[n], ask = same(me.front), key = same(me.back), na = loose(me.back), words = new Set(na.split(' '));
  const good = [], spare = [], used = new Set([key]);
  cards.forEach((c, x) => {
    if (x === n || same(c.front) === ask || same(c.back) === key) return;
    const b = loose(c.back);
    if (na && b && b !== na && !na.includes(b) && !b.includes(na)) good.push([x, -Math.abs(b.length - na.length) / Math.max(na.length, 1) + b.split(' ').filter((w) => words.has(w)).length * 0.15 + Math.random() * 0.3]);
    else spare.push(x);
  });
  const out = [];
  for (const x of [...good.sort((p, r) => r[1] - p[1]).map(([x]) => x), ...mix(spare)]) {
    const k = same(cards[x].back);
    if (used.has(k)) continue;
    used.add(k); out.push(x);
    if (out.length === 3) break;
  }
  return mix([...out, n]);
}
// The cards that can be asked: those with at least one wrong answer to offer.
export function playable(cards) {
  const k = cards.map((c) => [same(c.front), same(c.back)]);
  return k.flatMap(([f, b], n) => (k.some(([g, d]) => g !== f && d !== b) ? [n] : []));
}

// ---- the room ------------------------------------------------------------------------------------------------------

export class CrewRound {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = cleanEnv(env);
    this.sent = new WeakMap(); // socket: how many messages lately. Losing it to hibernation takes 10 quiet seconds.
    this.html = new Map(); // drawn formulas of this round's cards
    // A page's "ping" is answered without waking the object, and the runtime keeps when it came.
    if (typeof WebSocketRequestResponsePair !== 'undefined') ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // ---- storage. A crew that never played has none, and none is made just to look.
  sql(q, ...a) { return this.ctx.storage.sql.exec(q, ...a).toArray(); }
  has() { return this.tables || (this.tables = this.sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'room'").length > 0); }
  make() {
    if (this.has()) return;
    this.sql('CREATE TABLE IF NOT EXISTS room (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    // One row per person in the round: q is their question on screen, ready is when an answer to it is taken.
    this.sql('CREATE TABLE IF NOT EXISTS players (uid TEXT PRIMARY KEY, queue TEXT NOT NULL, q TEXT NOT NULL, ready INTEGER NOT NULL, ok TEXT NOT NULL, miss TEXT NOT NULL)');
    // What a round that ended still has to add to the crew: the cards each person got right and missed (their codes, cardKey), for its goal, its covered cards and its tough cards.
    this.sql('CREATE TABLE IF NOT EXISTS owed (uid TEXT PRIMARY KEY, deck TEXT NOT NULL, ok TEXT NOT NULL, miss TEXT NOT NULL)');
    this.tables = true;
  }
  read(k) { const r = this.has() && this.sql('SELECT v FROM room WHERE k = ?', k)[0]; return r ? JSON.parse(r.v) : null; }
  write(k, v) { this.sql('INSERT INTO room (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v)); }
  // phase wait or play; deck { id, title }; done of target; ends; rid names the round; last is how the one before ended.
  get room() { return this.kept || (this.kept = this.read('room') || { phase: 'wait', deck: null, done: 0, target: 0, ends: 0, rid: '', last: null, seen: Date.now() }); }
  save(change) { this.kept = { ...this.room, ...change }; this.write('room', this.kept); }
  get cards() { return this.deckCards || (this.deckCards = this.read('cards') || []); }
  async wipe() {
    await this.ctx.storage.deleteAll();
    this.tables = false; this.kept = null; this.deckCards = null; this.html.clear();
  }

  // ---- sockets. Each carries { uid, name, at, ok }: at orders one person's sockets, ok once the object checked them.
  sockets(uid) { return (uid ? this.ctx.getWebSockets(uid) : this.ctx.getWebSockets()).filter((ws) => ws.readyState === 1); }
  who(ws) { try { return ws.deserializeAttachment() || {}; } catch { return {}; } }
  lastSeen(ws) { return Math.max(this.who(ws).at || 0, Number(this.ctx.getWebSocketAutoResponseTimestamp(ws)) || 0); }
  here(not) { return this.sockets().filter((ws) => ws !== not && this.who(ws).ok).sort((a, b) => this.who(a).at - this.who(b).at); }
  names(not) { return this.here(not).map((ws) => this.who(ws).name); }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch { /* it just closed */ } }
  all(m, not) { for (const ws of this.here(not)) this.send(ws, m); }
  // The page is told in a message first: a browser reports a close only when the whole connection has ended.
  drop(ws, code, why) { this.send(ws, { t: 'bye', code }); ws.serializeAttachment({ ...this.who(ws), ok: false }); try { ws.close(code, why); } catch { /* closed already */ } }

  async fetch(req) {
    const path = new URL(req.url).pathname, crew = req.headers.get('x-crew'), uid = req.headers.get('x-uid');
    if (path === '/status') return Response.json({ on: this.here().some((ws) => Date.now() - this.lastSeen(ws) < HERE) });
    if (path === '/logout') { this.sockets(uid || '-').forEach((ws) => this.drop(ws, CLOSE.logout, 'logged out')); return Response.json({ ok: true }); }
    if (path === '/check') { await this.check(crew); return Response.json({ ok: true }); }
    if (path === '/join' && req.headers.get('upgrade') === 'websocket' && crew && uid) return this.join(crew, uid);
    return new Response(null, { status: 404 });
  }

  // The crew's members and the decks a round can use, as they are now.
  async crewNow(crew) {
    const db = this.env.INDEX;
    const [m, d] = await Promise.all([
      db.prepare(`SELECT m.uid, ${shown('m.name')} AS name FROM crew_members m ${NAMED('m.uid')} WHERE m.crew = ?`).bind(crew).all(),
      db.prepare('SELECT id, title, n FROM crew_decks WHERE crew = ? AND n >= ? ORDER BY at DESC').bind(crew, MIN_CARDS).all(),
    ]);
    return { members: new Map(m.results.map((x) => [x.uid, x.name])), decks: d.results };
  }

  // The socket is taken in first and checked after, so a removal at the same moment either shows in this check or finds
  // the socket and closes it.
  async join(crew, uid) {
    const pair = new WebSocketPair(), ws = pair[1], at = this.at = Math.max(Date.now(), (this.at || 0) + 1);
    this.ctx.acceptWebSocket(ws, [uid]);
    ws.serializeAttachment({ uid, at, ok: false });
    const no = (status) => { this.drop(ws, CLOSE.out, 'no'); return new Response(null, { status }); };
    let now;
    try { now = await this.crewNow(crew); } catch { return no(503); }
    if (!now.members.has(uid)) return no(403);
    if (new Set(this.here().map((x) => this.who(x).uid).filter((x) => x !== uid)).size >= MAX_MEMBERS) return no(403);
    const answer = () => new Response(null, { status: 101, webSocket: pair[0] });
    // Closed while it was checked, by its page or by a newer tab: nothing is kept for it.
    if (ws.readyState !== 1) return answer();
    this.make();
    this.write('crew', crew);
    this.write('decks', now.decks);
    // One tab per member: a newer one closes every older one, also one still being checked.
    this.sockets(uid).filter((x) => this.who(x).at < at).forEach((x) => this.drop(x, CLOSE.moved, 'another tab'));
    ws.serializeAttachment({ uid, name: now.members.get(uid), at, ok: true });
    const r = this.room;
    if (r.phase === 'play' && Date.now() < r.ends && !this.player(uid)) this.deal(uid, Math.max(0, r.ends - ROUND_MS - Date.now()));
    this.save({ seen: Date.now() });
    this.send(ws, this.state(uid));
    this.all({ t: 'here', here: this.names(), decks: now.decks }, ws);
    await this.plan();
    return answer();
  }

  // Closes everyone who is not in the crew now. An ended crew has no members, so everything of it goes.
  async check(crew = this.read('crew')) {
    if (!crew || (!this.has() && !this.ctx.getWebSockets().length)) return;
    const { members, decks } = await this.crewNow(crew);
    let out = false;
    for (const ws of this.sockets()) {
      const a = this.who(ws);
      if (!members.has(a.uid)) { this.drop(ws, CLOSE.out, 'not in the crew'); out = true; } else if (a.ok && a.name !== members.get(a.uid)) ws.serializeAttachment({ ...a, name: members.get(a.uid) });
    }
    if (!members.size) return this.wipe();
    if (!this.has()) return;
    for (const t of ['players', 'owed']) for (const { uid } of this.sql(`SELECT uid FROM ${t}`)) if (!members.has(uid)) this.sql(`DELETE FROM ${t} WHERE uid = ?`, uid);
    this.write('decks', decks);
    if (out) this.save({ seen: Date.now() });
    this.all({ t: 'here', here: this.names(), decks });
    await this.plan();
  }

  // ---- what a page is told. left and go are times from now, so the clock on a phone does not matter.
  state(uid) {
    const r = this.room, now = Date.now(), p = r.phase === 'play' ? this.player(uid) : null;
    return { t: 'state', phase: r.phase, here: this.names(), decks: this.read('decks') || [], deck: r.deck, done: r.done, target: r.target, rid: r.rid, last: r.last,
      ...(r.phase === 'play' ? { left: Math.max(0, r.ends - now), go: Math.max(0, r.ends - ROUND_MS - now) } : {}), ...(p ? { q: this.show(p.q), wait: Math.max(0, p.ready - now) } : {}) };
  }
  // A card's side for the page: its text, and the drawn formula when it has one.
  side(n, k) {
    const at = `${n}${k}`;
    if (!this.html.has(at)) { const t = this.cards[n][k], h = cardHtml(t); this.html.set(at, h.includes('<span class="katex') ? { t, h } : { t }); }
    return this.html.get(at);
  }
  show(q) { return { id: q.id, ask: this.side(q.n, 'front'), opts: q.o.map((x) => this.side(x, 'back')) }; }

  // ---- players
  player(uid) {
    const p = this.sql('SELECT * FROM players WHERE uid = ?', uid)[0];
    return p ? { uid, queue: JSON.parse(p.queue), q: JSON.parse(p.q), ready: p.ready, ok: JSON.parse(p.ok), miss: JSON.parse(p.miss) } : null;
  }
  keep(p) {
    this.sql('INSERT INTO players (uid, queue, q, ready, ok, miss) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (uid) DO UPDATE SET queue = excluded.queue, q = excluded.q, ready = excluded.ready, ok = excluded.ok, miss = excluded.miss',
      p.uid, JSON.stringify(p.queue), JSON.stringify(p.q), p.ready, JSON.stringify(p.ok), JSON.stringify(p.miss));
  }
  // The next question: the deck in their own order, again when it runs out, never the same card twice running if there is another.
  next(p) {
    const last = p.q?.n;
    if (p.queue.length < 6) p.queue.push(...mix(this.read('order').slice()));
    const at = Math.max(0, p.queue.findIndex((n) => n !== last)), [n] = p.queue.splice(at, 1);
    p.q = { id: (p.q?.id || 0) + 1, n, o: choicesFor(this.cards, n) };
  }
  deal(uid, wait) { const p = { uid, queue: [], q: null, ready: Date.now() + wait, ok: [], miss: [] }; this.next(p); this.keep(p); }

  // ---- messages: pick a deck, start, answer, sync (a page whose clock ran out before it heard the end).
  async webSocketMessage(ws, text) {
    const a = this.who(ws);
    if (!a.ok) return;
    if (this.env.PAUSED === '1') return this.drop(ws, CLOSE.paused, 'paused');
    if (typeof text !== 'string' || text.length > MAX_MSG) return this.gone(ws, CLOSE.big, 'too big');
    const now = Date.now(), s = this.sent.get(ws);
    if (!s || now - s.from > BURST_MS) this.sent.set(ws, { from: now, n: 1 });
    else if (++s.n > BURST) return this.gone(ws, CLOSE.fast, 'too fast');
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const r = this.room;
    // Time is up even when the alarm is late.
    if (r.phase === 'play' && now >= r.ends) return this.finish();
    if (m.a === 'sync') return this.send(ws, this.state(a.uid));
    if (m.a === 'pick' && r.phase === 'wait') {
      const d = (this.read('decks') || []).find((x) => x.id === m.deck);
      if (!d) return;
      this.save({ deck: { id: d.id, title: d.title } });
      return this.all({ t: 'deck', deck: this.room.deck });
    }
    if (m.a === 'start') return r.phase === 'wait' ? this.start(ws, a.uid, m.deck) : this.send(ws, this.state(a.uid));
    if (m.a === 'answer' && r.phase === 'play') return this.answer(ws, a.uid, m.id, m.c);
  }
  gone(ws, code, why) { this.drop(ws, code, why); return this.left(ws); }

  // Whoever presses first starts it, with the deck they saw. Everyone whose page is really there plays.
  async start(ws, uid, deckId) {
    const crew = this.read('crew');
    let now, deck;
    try { [now, deck] = await Promise.all([this.crewNow(crew), getDeck(this.env.INDEX, crew, String(deckId || ''))]); } catch { return this.send(ws, { t: 'no', why: 'try' }); }
    for (const x of this.sockets()) if (!now.members.has(this.who(x).uid)) this.drop(x, CLOSE.out, 'not in the crew');
    // The first press to get this far is the round. Another one, or a crew that ended meanwhile, stops here.
    if (!this.has() || this.room.phase !== 'wait' || !this.who(ws).ok) return;
    if (!deck || deck.cards.length < MIN_CARDS) {
      this.write('decks', now.decks);
      this.all({ t: 'here', here: this.names(), decks: now.decks });
      return this.send(ws, { t: 'no', why: 'gone' });
    }
    const cards = deck.cards.map((c) => ({ front: c.front, back: c.back })), order = playable(cards);
    if (!order.length) return this.send(ws, { t: 'no', why: 'same' });
    const t = Date.now();
    // A locked phone or a lost connection that still looks open does not raise the goal. It is back in by itself later.
    for (const x of this.here()) if (x !== ws && t - this.lastSeen(x) > HERE) this.drop(x, CLOSE.dead, 'no answer');
    const list = this.here().map((x) => this.who(x).uid);
    this.deckCards = cards; this.html.clear();
    this.ctx.storage.transactionSync(() => {
      this.sql('DELETE FROM players');
      this.write('cards', cards);
      this.write('order', order);
      this.save({ phase: 'play', deck: { id: deck.id, title: deck.title }, done: 0, target: EACH * list.length, ends: t + COUNTDOWN + ROUND_MS, rid: crypto.randomUUID().slice(0, 8), last: null });
      for (const u of list) this.deal(u, COUNTDOWN);
    });
    for (const x of this.here()) this.send(x, this.state(this.who(x).uid));
    await this.plan();
  }

  // One answer to the question on that person's screen. An old question (a double press, a stale page) changes nothing.
  async answer(ws, uid, id, c) {
    const p = this.player(uid), now = Date.now();
    if (!p || p.q.id !== id || !Number.isInteger(c) || c < 0 || c >= p.q.o.length) return;
    if (now < p.ready) return this.send(ws, { t: 'q', q: this.show(p.q), wait: p.ready - now });
    const { n, o } = p.q, ok = o[c] === n, r = this.room;
    const list = ok ? p.ok : p.miss;
    if (!list.includes(n)) list.push(n);
    this.next(p);
    // A miss comes back 2 to 5 cards later. The next card has already left the queue.
    if (!ok) p.queue.splice(Math.min(Math.floor(Math.random() * 4), p.queue.length), 0, n);
    p.ready = now + (ok ? AFTER_RIGHT : AFTER_MISS);
    this.ctx.storage.transactionSync(() => { this.keep(p); if (ok) this.save({ done: r.done + 1 }); });
    const full = this.room.done >= this.room.target;
    this.send(ws, { t: 'mark', id, ok, right: o.indexOf(n), ...(full ? {} : { q: this.show(p.q), wait: p.ready - now }) });
    if (ok) this.all({ t: 'bar', done: this.room.done, target: this.room.target });
    if (full) await this.finish();
  }

  // The end, once: only the first to get here finds the round still on. What each person got right moves to owed in the
  // same step, and the questions, the answers and the copy of the deck go.
  async finish() {
    const r = this.room;
    if (r.phase !== 'play') return;
    this.ctx.storage.transactionSync(() => {
      const codes = (l) => JSON.stringify(JSON.parse(l).map((n) => cardKey(this.cards[n])));
      for (const p of this.sql("SELECT uid, ok, miss FROM players WHERE ok != '[]' OR miss != '[]'")) this.sql('INSERT OR REPLACE INTO owed (uid, deck, ok, miss) VALUES (?, ?, ?, ?)', p.uid, r.deck.id, codes(p.ok), codes(p.miss));
      this.sql('DELETE FROM players');
      this.sql("DELETE FROM room WHERE k IN ('cards', 'order')");
      this.save({ phase: 'wait', last: { rid: r.rid, won: r.done >= r.target, done: Math.min(r.done, r.target), target: r.target }, done: 0, target: 0, ends: 0 });
    });
    this.deckCards = null; this.html.clear();
    for (const x of this.here()) this.send(x, this.state(this.who(x).uid));
    await this.plan();
    await this.settle();
  }
  // Adds each person's cards to the crew's goal, its covered cards and its tough cards. countCards and reportKeys have their own
  // limits, and take nothing from someone who left. A card missed and then right in one round is covered and still a miss.
  // A few people at a time: D1 limits how many queries one run may make, and the alarm does the rest (plan).
  // A row goes before it is sent, so a crash or an unclear answer can lose a few but never count them twice.
  async settle() {
    const crew = this.read('crew');
    for (let o, k = 0; k++ < SETTLE && this.has() && (o = this.sql('SELECT * FROM owed LIMIT 1')[0]);) {
      this.sql('DELETE FROM owed WHERE uid = ?', o.uid);
      const ok = JSON.parse(o.ok);
      try {
        await reportKeys(this.env.INDEX, { crew, uid: o.uid, deck: o.deck, ok, miss: JSON.parse(o.miss) });
        for (let n = ok.length; n > 0; n -= MAX_BATCH) await countCards(this.env.INDEX, crew, o.uid, o.deck, Math.min(n, MAX_BATCH));
      } catch { console.error('live round: not counted'); }
    }
  }

  // ---- going, and the one alarm
  async webSocketClose(ws) { try { ws.close(); } catch { /* closed already */ } await this.left(ws); }
  async webSocketError(ws) { await this.left(ws); }
  async left(ws) {
    if (!this.has()) return;
    this.save({ seen: Date.now() });
    this.all({ t: 'here', here: this.names(ws) }, ws);
    await this.plan(ws);
  }
  // The next thing to wake for.
  async plan(not) {
    const r = this.room, now = Date.now(), t = [this.sockets().some((ws) => ws !== not) ? now + LOOK : Math.max(now, r.seen + WIPE)];
    if (r.phase === 'play') t.push(r.ends);
    if (this.sql('SELECT 1 AS x FROM owed LIMIT 1').length) t.push(now + 1000);
    await this.ctx.storage.setAlarm(Math.min(...t));
  }
  async alarm() {
    if (!this.has()) return;
    const now = Date.now();
    if (this.room.phase === 'play' && now >= this.room.ends) await this.finish(); else await this.settle();
    // Connections that died without a word. The last ping says when that person was last here.
    const live = this.sockets();
    if (live.length) this.save({ seen: Math.max(this.room.seen, ...live.map((ws) => this.lastSeen(ws))) });
    const dead = live.filter((ws) => now - this.lastSeen(ws) > DEAD);
    dead.forEach((ws) => this.drop(ws, CLOSE.dead, 'no answer'));
    if (dead.length) this.all({ t: 'here', here: this.names() });
    // A second look at the members, in case the Worker's own call about someone leaving did not get here.
    if (this.sockets().length) try { await this.check(); } catch { /* next time */ }
    if (!this.has()) return;
    if (!this.sockets().length && this.room.phase !== 'play' && Date.now() >= this.room.seen + WIPE) return this.wipe();
    await this.plan();
  }
}

// ---- the Worker's side ---------------------------------------------------------------------------------------------

const ask = (env, crew, path, headers = {}) => env.ROUND.get(env.ROUND.idFromName(crew)).fetch(new Request(`https://round${path}`, { headers: { 'x-crew': crew, ...headers } }));
// Someone may have left these crews: their rounds look at who is still a member. Never stops what called it.
export async function roundCheck(env, ...crews) {
  if (env.ROUND) await Promise.all(crews.map((c) => ask(env, c, '/check').catch(() => console.error('live round: check failed'))));
}
// Logging out ends every sign-in of the account, so also its open rounds.
export async function roundLogout(env, uid) {
  const crews = env.ROUND && env.INDEX ? (await env.INDEX.prepare('SELECT crew FROM crew_members WHERE uid = ?').bind(uid).all()).results : [];
  await Promise.all(crews.map(({ crew }) => ask(env, crew, '/logout', { 'x-uid': uid }).catch(() => console.error('live round: logout failed'))));
}
// The crew page's button, for its acts slot: only when a deck can be played or someone is in the room already.
export async function liveButton(env, crew, decks) {
  if (!env.ROUND) return '';
  const on = await ask(env, crew, '/status').then((r) => r.json()).then((r) => r.on, () => false);
  return on || decks.some((d) => d.n >= MIN_CARDS) ? `<a class="go" href="/crews/${esc(crew)}/live">${on ? 'join the round' : 'play together'}</a>` : '';
}
// The socket, for a member the Worker has checked. A browser always says which page opens a socket, so no Origin is a no.
export function liveSocket(req, env, crew, uid) {
  if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
  if (req.headers.get('origin') !== new URL(env.PUBLIC_URL).origin) return new Response(null, { status: 403 });
  return ask(env, crew, '/join', { 'x-uid': uid, upgrade: 'websocket' });
}

// ---- the page ------------------------------------------------------------------------------------------------------

// connect-src names the socket's address too: older Safari does not count it as 'self'. style-src 'self' is KaTeX's stylesheet.
export const liveHeaders = (nonce, origin) => {
  const h = pageHeaders(nonce);
  return { ...h, 'content-security-policy': h['content-security-policy'].replace("connect-src 'self'", `connect-src 'self' ${new URL(origin).origin.replace(/^http/, 'ws')}`) };
};

const CSS = `.lv h2{font-family:Fraunces,Georgia,serif;font-weight:600;letter-spacing:-.02em;margin:0}.lv h2:focus,.lv .q:focus{outline:none}
.lv .lab{display:block;font-weight:650;font-size:.875rem;margin:0 0 .5rem}
.lv .ppl{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;margin:0 0 1.4rem;padding:0;min-height:2.5rem}.lv .ppl li{display:inline-flex;align-items:center;gap:.5rem;max-width:100%;min-height:2.5rem;padding:.25rem .9rem .25rem .3rem;border:1.5px solid var(--line2);border-radius:1.3rem;background:var(--card);font-weight:600;font-size:.9375rem}.lv .ppl li span:last-child{min-width:0;overflow-wrap:anywhere}.lv .ppl .pfp{width:1.9rem;height:1.9rem}
.lv select{display:block;width:100%;font:inherit;font-size:1rem;min-height:3rem;padding:0 1rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--card);color:var(--ink);text-overflow:ellipsis;margin:0 0 1.4rem}.lv select:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}
.lv .do{display:grid;gap:.6rem}.lv .do button,.lv .do a,.lv .far button,.lv .far a{display:flex;align-items:center;justify-content:center;width:100%;min-height:3rem;padding:0 1rem;border-radius:1rem;border:2px solid var(--ink);background:var(--card);color:var(--ink);font:inherit;font-weight:650;font-size:1rem;text-decoration:none;cursor:pointer}.lv .do .go,.lv .far .go,.lv .on .go{background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}
.lv button:disabled{opacity:.45;cursor:default}.lv .err{background:var(--bad-bg);color:var(--bad);border-radius:.8rem;padding:.6rem .9rem;font-size:.875rem;margin:0 0 1rem}
.lv .res{border:2px solid var(--ink);border-radius:1.4rem;background:var(--card);box-shadow:0 .5rem 1.2rem -.6rem var(--shadow);padding:1.4rem;margin:0 0 1.5rem;text-align:center}.lv .res h2{font-size:1.9rem;line-height:1.1;margin:0}.lv .res .tr{margin:3rem 0 0}.lv .res p{margin:.7rem 0 0;color:var(--muted);font-size:.9375rem}
.lv .far{text-align:center;padding:2rem 0}.lv .far h2{font-size:1.5rem;margin:0 0 1.2rem;overflow-wrap:anywhere}
.lv .tr{position:relative;height:1.1rem;border-radius:99px;background:var(--line);margin:2.6rem 0 .5rem}.lv .tr i{display:block;height:100%;min-width:1.1rem;width:0;border-radius:99px;background:var(--accent)}.lv .tr.won i{background:var(--good)}
.lv .run{position:absolute;bottom:1.15rem;left:0;width:2.1rem;margin-left:-1.05rem}.lv .run .dimpy{width:2.1rem;height:2.1rem;margin:0}
.lv .tot{display:flex;justify-content:space-between;gap:1rem;font-size:.9375rem;color:var(--ink2);font-variant-numeric:tabular-nums;margin:0 0 1rem}
.lv .fb{display:flex;align-items:center;gap:.8rem}.lv .fb b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:Fraunces,Georgia,serif;font-weight:600}.lv .fb a{display:grid;place-items:center;flex:none;width:2.75rem;height:2.75rem;border-radius:50%;background:var(--soft);color:var(--ink);font-size:1.3rem;line-height:1;text-decoration:none}
.lv .clk{font-weight:700;font-size:1.125rem;font-variant-numeric:tabular-nums}.lv .clk.low{color:var(--bad)}
.lv .q{display:flex;min-height:8.5rem;max-height:14rem;overflow:auto;padding:1rem 1.1rem;margin:0 0 .8rem;border:2px solid var(--ink);border-radius:1.4rem;background:var(--card);box-shadow:0 .5rem 1.2rem -.6rem var(--shadow);text-align:center;font-size:1.35rem;line-height:1.3;overflow-wrap:anywhere}.lv .q>span{margin:auto;min-width:0;max-width:100%}.lv .q.m{font-size:1.08rem}.lv .q.s{font-size:.95rem;line-height:1.4}.lv .q.big{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:4.5rem;line-height:1}
.lv .opts{display:grid;gap:.55rem}.lv .opts button{display:flex;gap:.7rem;align-items:center;min-width:0;min-height:3.25rem;text-align:left;padding:.75rem 1rem;border-radius:1rem;border:2px solid var(--line2);background:var(--card);font-size:.98rem;line-height:1.3;color:var(--ink);transition:transform .1s;touch-action:manipulation}.lv .opts button>span{min-width:0;overflow:auto hidden;overflow-wrap:anywhere}.lv .opts button:active:not(:disabled){transform:translateY(2px)}
.lv .opts i{font-style:normal;flex:none;width:1.4rem;height:1.4rem;border-radius:50%;background:var(--soft);display:grid;place-items:center;font-size:.8125rem;font-weight:700;color:var(--muted)}.lv .opts.l button{font-size:.875rem}
.lv .opts .right,.lv .opts .wrong{opacity:1}.lv .opts .right{border-color:var(--good);background:var(--good-bg)}.lv .opts .wrong{border-color:var(--bad);background:var(--bad-bg)}
.lv .on>.go{display:block;width:100%;min-height:3rem;margin:.8rem 0 0;border:2px solid var(--btn);border-radius:1rem;font:inherit;font-weight:650;cursor:pointer;scroll-margin:1rem}
.lv .net{margin:0 0 .8rem;font-size:.875rem;font-weight:600;color:var(--muted);text-align:center}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.lv .katex{font-size:1.05em}.lv .katex-display{margin:.2em 0}
body.playing .top,body.playing .tabs,body.playing .foot{display:none}body.playing{background:var(--paper)}body.playing .sheet{margin-top:0;border-radius:0;padding-top:max(.7rem,env(safe-area-inset-top))}
@media (min-width:760px){body.playing .sheet{padding-top:2rem}.lv .q{min-height:11rem;font-size:1.6rem}.lv .q.m{font-size:1.25rem}.lv .q.s{font-size:1rem}.lv .opts{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-height:700px) and (max-width:759px){.lv .q{min-height:6rem;padding:.7rem .9rem}.lv .tr{margin-top:2.3rem}.lv .opts{gap:.45rem}.lv .opts button{padding:.55rem .9rem;min-height:2.9rem}.lv .tot{margin-bottom:.7rem}}
@media (prefers-reduced-motion:no-preference){.lv .tr i{transition:width .35s cubic-bezier(.2,0,0,1)}.lv .run{transition:left .35s cubic-bezier(.2,0,0,1)}.lv .res{animation:rise-in .45s cubic-bezier(.16,1,.3,1) backwards}}`;

// No backslashes in here: it is printed into the page as text.
const JS = `const $=(x)=>document.getElementById(x),P=location.pathname,calm=matchMedia('(prefers-reduced-motion:reduce)');
const WHY={gone:'that deck is not here anymore.',same:'the answers in that deck are all the same. pick another.',try:'that did not work. try again.'};
let ws=null,tries=0,again=0,heard=0,stay=true,S=null,mine='',q=null,lock=false,ready=0,ends=0,go=0,hold=0,told='',counted=0,quiet=0,decksOn='';
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const say=(t)=>{const s=$('sr');s.textContent='';setTimeout(()=>{s.textContent=t},30)};
const show=(k)=>{['wait','on','far'].forEach((x)=>{$(x).hidden=x!==k});document.body.classList.toggle('playing',k==='on')};
const tell=(m)=>{if(ws&&ws.readyState===1){ws.send(JSON.stringify(m));return true}return false};
const no=(t)=>{$('no').textContent=t;$('no').hidden=!t};

// The connection. It comes back by itself, sooner when the phone wakes or the network returns. A hidden page makes none and
// sends no ping, so a forgotten tab is not counted as someone playing.
function connect(){clearTimeout(again);if(ws){const o=ws;ws=null;try{o.close()}catch(e){}}if(!stay||document.hidden)return;
let w;try{w=new WebSocket(location.origin.replace(/^http/,'ws')+P+'/ws')}catch(e){return later()}ws=w;heard=Date.now();let opened=false;
w.onopen=()=>{opened=true};
w.onmessage=(e)=>{if(w!==ws)return;heard=Date.now();if(e.data==='pong')return;tries=0;$('net').hidden=$('net2').hidden=true;let m;try{m=JSON.parse(e.data)}catch(x){return}if(m.t==='bye'){end(m.code);return w.close()}on(m)};
const end=(code)=>{if(w!==ws)return;ws=null;if(code===4001)return far('this round is open in another tab.','play here',()=>{stay=true;connect()});if(code===4004)return far('you are logged out.','sign in',()=>{location.href='/crews'});if(code===4003)return far('you are not in this crew anymore.','your crews',()=>{location.href='/crews'});
if(!opened&&tries>1)probe();later()};w.onclose=(e)=>end(e.code)}
function later(){if(!stay)return;tries++;if(tries>1)$('net').hidden=$('net2').hidden=false;clearTimeout(again);again=setTimeout(connect,Math.min(15000,300*2**tries)*(.7+Math.random()*.6))}
// It will not open at all: the page itself says why (signed out, not a member).
function probe(){fetch(P,{redirect:'manual',cache:'no-store'}).then((r)=>{if(r.type==='opaqueredirect'||r.status===404)location.reload()}).catch(()=>{})}
function far(t,b,f){stay=false;clearTimeout(again);clearTimeout(hold);q=null;$('fh').textContent=t;$('fb').textContent=b;$('fb').onclick=f;show('far');$('fh').focus()}
setInterval(()=>{if(document.hidden||!ws||ws.readyState!==1)return;if(Date.now()-heard>45000)return connect();ws.send('ping')},20000);
const wake=()=>{if(!stay||document.hidden)return;if(!ws||Date.now()-heard>25000)connect()};
document.addEventListener('visibilitychange',wake);addEventListener('online',()=>{if(stay)connect()});
addEventListener('pagehide',()=>{clearTimeout(again);const o=ws;ws=null;if(o)o.close()});addEventListener('pageshow',(e)=>{if(e.persisted&&stay)connect()});

function on(m){if(m.t==='state')return state(m);if(!S)return;
if(m.t==='here'){S.here=m.here;if(m.decks)S.decks=m.decks;return room()}
if(m.t==='deck'){S.deck=m.deck;return room()}
if(m.t==='no'){$('start').disabled=false;no(WHY[m.why]||WHY.try);return}
if(m.t==='bar'){S.done=m.done;S.target=m.target;return bar(true)}
if(m.t==='q')return ask(m.q,m.wait);
if(m.t==='mark')mark(m)}

function state(m){const was=S;S=m;
if(m.phase==='play'){const fresh=mine!==m.rid;mine=m.rid;ends=Date.now()+m.left;go=Date.now()+m.go;if(fresh){q=null;told='';counted=0}
no('');show('on');$('dk').textContent=m.deck.title;bar(false);tick();
// Back after a lost connection: the same question, or the one after it.
if(m.q&&(!q||q.id!==m.q.id||lock)){if(m.go>0){q=null;ready=Date.now()+m.wait;S.first=m.q;lock=true;if(fresh){say('get ready');$('q').focus()}}else ask(m.q,m.wait)}return}
clearTimeout(hold);const r=m.last&&m.last.rid===mine?m.last:null,news=r&&told!==r.rid;q=null;S.first=null;
// The last answer fills the bar first, for a moment, and then the room is back.
if(news&&r.won&&was&&was.phase==='play'){lock=true;S.done=S.target=r.target;bar(true);$('next').hidden=true;hold=setTimeout(()=>over(r,news),900)}else over(r,news)}
const near=(r)=>r.done>=r.target*.7;
function over(r,news){$('res').hidden=!r;if(r){$('rh').textContent=r.won?'you did it, together':near(r)?'so close':'time is up';$('rn').textContent=r.done+' of '+r.target;fill($('rt'),r.done,r.target,r.won);
$('start').textContent='play again'}else $('start').textContent='start';
room();show('wait');
if(news){told=r.rid;scrollTo(0,0);$('rh').focus({preventScroll:true});say((r.won?'the bar is full. you did it, together. ':near(r)?'time is up. so close. ':'time is up. ')+r.done+' of '+r.target);if(r.won)hop($('rt').querySelector('.dimpy'));
// Where an answer was a moment ago there is now a button. Give a finger on its way down time to stop.
quiet=Date.now()+1200;$('start').disabled=true;setTimeout(room,1250)}}

// The room before and after a round.
function room(){if(!S||S.phase!=='wait')return;const p=$('ppl');p.replaceChildren(...S.here.map((n)=>{const l=el('li'),i=el('span','pfp none',(n.trim().replace(/^@/,'')[0]||'?').toUpperCase());i.setAttribute('aria-hidden','true');l.append(i,el('span','',n));return l}));
const d=$('deck'),want=S.deck&&S.decks.some((x)=>x.id===S.deck.id)?S.deck.id:S.decks.length?S.decks[0].id:'';
// Only a changed list is written again, so nobody's open menu closes when someone walks in.
const list=JSON.stringify(S.decks);if(list!==decksOn){decksOn=list;d.replaceChildren(...S.decks.map((x)=>{const o=el('option','',x.title+' ('+x.n+' cards)');o.value=x.id;return o}))}if(d.value!==want)d.value=want;
const none=!S.decks.length;$('has').hidden=none;$('none').hidden=!none;$('start').hidden=none;$('start').disabled=Date.now()<quiet}
$('deck').onchange=()=>{no('');tell({a:'pick',deck:$('deck').value})};
$('start').onclick=()=>{no('');if(tell({a:'start',deck:$('deck').value})){$('start').disabled=true;setTimeout(()=>{$('start').disabled=false},4000)}};

function fill(t,done,target,won){const k=target?Math.min(100,100*done/target):0;t.querySelector('i').style.width=k+'%';t.querySelector('.run').style.left='clamp(1.05rem,'+k+'%,calc(100% - 1.05rem))';t.classList.toggle('won',Boolean(won))}
const hop=(d)=>{if(calm.matches||!d.animate)return;d.animate([{transform:'none'},{transform:'translateY(-.8rem)',offset:.4},{transform:'none'}],{duration:420,easing:'cubic-bezier(.3,.7,.4,1)'})};
function bar(up){const t=$('tr');fill(t,S.done,S.target,S.done>=S.target);t.setAttribute('aria-valuemax',S.target);t.setAttribute('aria-valuenow',Math.min(S.done,S.target));$('tot').textContent=Math.min(S.done,S.target)+' of '+S.target;if(up)hop(t.querySelector('.dimpy'))}

// The clock, the 3 2 1, and asking the server when the time is over and no word came.
let asked=0;function tick(){if(!S||S.phase!=='play'||$('on').hidden)return;const now=Date.now(),left=Math.max(0,Math.ceil((ends-now)/1000)),n=Math.ceil((go-now)/1000);
const sec=Math.min(left,180);$('clk').textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');$('clk').classList.toggle('low',sec<=10);
if(n>0){if(counted!==n){counted=n;const Q=$('q');Q.className='q big';Q.replaceChildren(el('span','',String(n)));$('opts').replaceChildren();$('next').hidden=true}return}
if(S.first){const f=S.first;S.first=null;ask(f,Math.max(0,ready-now))}
if((sec===60||sec===10)&&asked!==sec){asked=sec;say(sec===60?'one minute left':'10 seconds left')}
if(now>ends+700&&now-hold0>2000){hold0=now;tell({a:'sync'})}}
let hold0=0;setInterval(tick,200);

// One side of a card: text, or a drawn formula the server made.
function put(e,s){const x=el('span');if(s.h){x.innerHTML=s.h;if(!$('kx')){const l=el('link');l.id='kx';l.rel='stylesheet';l.href='/katex/katex.min.css';document.head.append(l)}}else x.textContent=s.t;e.append(x)}
function ask(n,wait){clearTimeout(hold);q=n;lock=false;ready=Date.now()+wait;const Q=$('q'),L=n.ask.t.length;Q.className='q'+(L>150?' s':L>60?' m':'');Q.replaceChildren();put(Q,n.ask);Q.scrollTop=0;$('next').hidden=true;
const o=$('opts');o.className='opts'+(n.opts.some((x)=>x.t.length>110)?' l':'');o.replaceChildren(...n.opts.map((x,k)=>{const b=el('button');b.type='button';b.append(el('i','',String(k+1)));put(b,x);b.onclick=()=>pick(k);return b}));
scrollTo(0,0);Q.focus({preventScroll:true})}
function pick(k){if(!q||lock||Date.now()<ready||!$('opts').children[k])return;if(!tell({a:'answer',id:q.id,c:k})){$('net').hidden=$('net2').hidden=false;return}lock=true;q.c=k}
function mark(m){if(!q||q.id!==m.id)return;lock=true;const o=[...$('opts').children],R=o[m.right],at=Date.now();
o.forEach((b,k)=>{b.disabled=true;if(k===m.right){b.className='right';b.firstChild.textContent='✓'}else if(k===q.c){b.className='wrong';b.firstChild.textContent='×'}else if(!m.ok)b.remove()});
const on=()=>{if(m.q)ask(m.q,Math.max(0,m.wait-(Date.now()-at)))};
if(m.ok){say('right');hold=setTimeout(on,600);return}
say('not quite. the answer: '+q.opts[m.right].t);const b=$('next');b.hidden=false;b.onclick=()=>{if(Date.now()-at>350)on()};b.focus({preventScroll:true});b.scrollIntoView({block:'nearest'})}
document.addEventListener('keydown',(e)=>{if($('on').hidden||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key.length===1&&e.key>='1'&&e.key<='4'){e.preventDefault();pick(Number(e.key)-1)}});

{const phone=Boolean(navigator.share)&&matchMedia('(pointer:coarse)').matches,b=$('send'),url=b.dataset.url;b.onclick=async()=>{if(phone){try{await navigator.share({title:'play '+b.dataset.name+' on cramdeck',url});return}catch(e){if(e.name==='AbortError')return}}
try{await navigator.clipboard.writeText(url);b.textContent='link copied';say('link copied');setTimeout(()=>{b.textContent='send link'},2000)}catch(e){prompt('copy this link',url)}}}
connect();`;

const track = (id, label = '') => `<div class="tr" id="${id}"${label ? ` role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="0"` : ' aria-hidden="true"'}><i></i><span class="run" aria-hidden="true">${MASCOT}</span></div>`;

// /crews/<id>/live, for a member. Everything that changes comes over the socket.
export function liveHtml({ crew, origin, nonce, prof }) {
  const path = `/crews/${esc(crew.id)}`;
  return page({ title: `play together · ${crew.name}`, signed: true, me: prof, active: 'crews', w: 'w-study', back: { href: path, label: crew.name }, h1: 'play together', sub: 'fill the bar in 3 minutes. every right answer from anyone counts.', css: CSS, body: `<div class="lv">
<div id="wait"><p class="net" id="net2" hidden>reconnecting...</p><p class="err" id="no" role="alert" hidden></p>
<div class="res" id="res" hidden><h2 id="rh" tabindex="-1"></h2>${track('rt')}<p id="rn"></p></div>
<span class="lab" id="hl">here now</span><ul class="ppl" id="ppl" aria-labelledby="hl"></ul>
<div id="has"><label class="lab" for="deck">deck</label><select id="deck"></select></div><p class="empty" id="none" hidden>a round needs a deck with 4 cards or more. <a href="${path}">add one to the crew</a></p>
<div class="do"><button class="go" id="start" type="button" disabled>start</button><button id="send" type="button" data-url="${esc(origin)}/crews/join/${esc(crew.code)}" data-name="${esc(crew.name)}">send link</button></div></div>
<div class="on" id="on" hidden><div class="fb"><a href="${path}" aria-label="leave the round">×</a><b id="dk"></b><span class="clk" id="clk" role="timer" aria-label="time left"></span></div>
${track('tr', 'right answers together')}<div class="tot"><span id="tot"></span></div><p class="net" id="net" hidden>reconnecting...</p>
<div class="q" id="q" tabindex="-1"></div><div class="opts" id="opts"></div><button class="go" id="next" type="button" hidden>continue</button></div>
<div class="far" id="far" hidden><h2 id="fh" tabindex="-1"></h2><button class="go" id="fb" type="button"></button></div>
<p class="sr" id="sr" role="status"></p></div><script nonce="${nonce}">${JS}</script>` });
}
