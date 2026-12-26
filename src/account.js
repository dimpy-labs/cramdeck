// One Durable Object per Cramdeck account, each with its own SQLite database (a `state` table of keys and values):
// sets, progress, share links, profile. Two kinds of account (Ethan, 2026-11-22: Cramdeck is its own product):
// - "dimpy": a Dimpy member. Its id is the one Dimpy has for them, sent by Dimpy over the service binding. Dimpy keeps
//   the texting and the member's plan; Cramdeck asks it (src/dimpy.js) and never holds a phone number.
// - "google": made with "continue with google" (src/cramgoogle.js): a first name and the study tool, nothing else.
// - "clerk": made with Clerk sign-in (src/cramclerk.js): same standalone account shape as "google".
// The Worker (src/index.js) says who the object is for (x-uid) and which op to run. Page ops need the account's study
// key, the 4th part of the study token; ops from Dimpy come only through the CramdeckInternal RPC entrypoint.
import { dropUsernames } from './usernames.js';
import { cleanEnv, sameText, pageToken } from './crypto.js';
import { getState, setState } from './state.js';
import { getPage, listPages, dropPage, pageLink, putPage, parseCards, listShares, addShare, dropShare, shareLink, shareUrl, storeCards, findPage, ownLink, setLink, cleanCards, copyCard } from './cards.js';
import { getProfile, setProfile, setUsername, publish, unpublish, published, dropLibrary } from './library.js';
import { syncProgress, mergeGuest, remapProgress, studyLine, studyStats, studyNudge, studyStreak, studyDay, getPrefs, setPrefs, okTz } from './studysync.js';
import { teachBack } from './teach.js';
import { listApps, dropApp, newCode, newTokens, useApp } from './apps.js';
import { dimpy } from './dimpy.js';
import { roundCheck } from './crew-live.js';

const SCHEMA = 'CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT);';
const TZ = 'America/New_York';

// The object's own SQLite, in the shape of a D1 database (prepare, bind, first, all, run, batch).
export function sqlDB(storage) {
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => storage.sql.exec(q, ...args).toArray()[0] ?? null,
    all: async () => ({ results: storage.sql.exec(q, ...args).toArray() }),
    run: async () => {
      const cursor = storage.sql.exec(q, ...args);
      const results = cursor.toArray();
      return { results, meta: { changes: cursor.rowsWritten } };
    },
    now: () => storage.sql.exec(q, ...args).toArray(),
  });
  return { prepare: (q) => stmt(q), batch: async (list) => storage.transactionSync(() => list.map((s) => s.now())) };
}

// Teach it back's grading, through Anthropic's own API (ANTHROPIC_API_KEY), on the model Dimpy uses. Raw fetch, no
// SDK, like Dimpy's src/claude.js. A refusal or any failure counts as the AI not answering.
export async function ask(env, messages) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.MODEL || 'claude-haiku-5-5', max_tokens: 4000, system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n'), messages: messages.filter((m) => m.role !== 'system') }),
    signal: AbortSignal.timeout(90000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.stop_reason === 'refusal') throw new Error('ai');
  return { content: (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('') };
}

export class Account {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = cleanEnv(env);
    ctx.blockConcurrencyWhile(async () => { ctx.storage.sql.exec(SCHEMA); });
    this.queue = Promise.resolve();
  }

  async fetch(req) {
    const body = await req.json().catch(() => ({}));
    const DB = sqlDB(this.ctx.storage);
    const uid = req.headers.get('x-uid');
    if (uid && uid !== (await getState({ DB }, 'uid'))) await setState({ DB }, 'uid', uid);
    const env = { ...this.env, DB, USER_ID: uid || (await getState({ DB }, 'uid')) };
    env.NAME = await getState(env, 'name');
    // The study page link: 30 days, bound to this account's own key, so deleting the account or logging out ends every link.
    env.STUDY_LINK = async () => `${this.env.PUBLIC_URL}/study?u=${await pageToken(this.env, env.USER_ID, `study:${await this.key(env)}`, 30)}.${await this.key(env)}`;
    return Response.json(await this.op(env, body));
  }

  async key(env, fresh = false) {
    let k = fresh ? null : await getState(env, 'key');
    if (!k) { k = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); await setState(env, 'key', k); }
    return k;
  }

  async wipe(env) {
    // Their public decks and crews go first. If that fails the account stays, so deleting it again can finish the job.
    let crews = [];
    if (env.USER_ID) { try { crews = ((await env.INDEX?.prepare('SELECT crew FROM crew_members WHERE uid = ?').bind(env.USER_ID).all())?.results || []).map((c) => c.crew); await dropLibrary(env, env.USER_ID); await env.INDEX?.prepare('DELETE FROM share_links WHERE owner = ?').bind(env.USER_ID).run(); } catch { console.error('library cleanup failed'); return false; } }
    await roundCheck(this.env, ...crews); // out of any live round they are in
    await this.ctx.storage.deleteAll();
    this.ctx.storage.sql.exec(SCHEMA); // an empty table, so this same object still answers (with nothing) after
    // A username given or claimed while this ran (src/library.js kept).
    if (env.USER_ID && env.INDEX) try { await dropUsernames(env.INDEX, env.USER_ID); } catch { console.error('username cleanup failed'); }
    return true;
  }

  // One at a time: a connected app's codes, tokens and sets are read, then written, so two calls at once must not mix.
  oneAtATime(fn) {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => {});
    return run;
  }

  async op(env, body = {}) {
    const kind = await getState(env, 'kind');
    const standalone = kind === 'google' || kind === 'clerk';
    const studyKey = (u) => new URL(u).searchParams.get('u');
    // From Dimpy, through the RPC entrypoint (src/worker.js). A Dimpy member's account starts the first
    // time Dimpy asks for their study link or makes them a set.
    const dimpyAccount = async () => {
      if (standalone) return false;
      if (!kind) await setState(env, 'kind', 'dimpy');
      if (body.name && body.name !== env.NAME) { await setState(env, 'name', String(body.name).slice(0, 40)); env.NAME = String(body.name).slice(0, 40); }
      return true;
    };
    switch (body.op) {
      case 'link': return (await dimpyAccount()) ? { url: await env.STUDY_LINK() } : null;
      case 'cards': return (await dimpyAccount()) ? storeCards(env, body) : null;
      case 'exam': {
        // Exam mode in Dimpy: the set it names gets the exam date (the set page paces to it).
        if (kind !== 'dimpy') return null;
        const deck = await findPage(env, 'cards', body.ref);
        const d = deck && await getPage(env, 'cards', deck.id);
        if (!d) return null;
        if (/^\d{4}-\d\d-\d\d$/.test(body.date || '')) await putPage(env, 'cards', { ...d, exam: body.date }, deck.id);
        return { id: deck.id, title: d.title };
      }
      case 'own': return kind === 'dimpy' && /^[0-9a-f]{24}$/.test(body.id || '') && await getPage(env, 'cards', body.id) ? { url: await ownLink(env, body.id) } : null;
      case 'line': return { line: kind === 'dimpy' ? await studyLine(env) : '' };
      case 'nudge': return { text: kind === 'dimpy' ? await studyNudge({ ...env, TIMEZONE: body.tz || TZ }) : null };
      // 'dimpy', 'google', 'clerk' or null, for the Worker only (Dimpy can't ask it: DIMPY_OPS in src/index.js).
      case 'kind': return { kind };
      // The picture on their public page (src/person.js), for the Worker only.
      case 'pic': { if (!kind) return null; const p = await getProfile(env, false); return { pic: p.pic, given: Boolean(p.user?.given) }; }
      // A Google or Clerk account is deleted only from its own study page, never by Dimpy.
      case 'wipe': return standalone ? null : { deleted: await this.wipe(env) };
      // "continue with google": the Worker checked Google's answer; this is that Google account's own object.
      case 'google':
        if (kind && kind !== 'google') return null;
        if (!kind) { await setState(env, 'kind', 'google'); if (body.name) await setState(env, 'name', String(body.name).slice(0, 40)); }
        return { u: studyKey(await env.STUDY_LINK()), fresh: !kind };
      // Clerk sign-in: the Worker verified Clerk's RS256 JWT; this is that Clerk account's own object.
      case 'clerk':
        if (kind && kind !== 'clerk') return null;
        if (!kind) { await setState(env, 'kind', 'clerk'); if (body.name) await setState(env, 'name', String(body.name).slice(0, 40)); }
        return { u: studyKey(await env.STUDY_LINK()), fresh: !kind };
      default:
    }
    if (!kind) return null;
    if (body.op === 'page') {
      // A share link works only while its record is there (not stopped, not past its end).
      if (body.sh && !(await listShares(env)).some((s) => s.sh === body.sh && s.id === body.id)) return null;
      // A set's own link: only with the owner's study token.
      if (!body.sh && !(body.key && sameText(String(body.key), await this.key(env)))) return null;
      return getPage(env, 'cards', String(body.id || ''));
    }
    // A connected AI app (src/mcp.js) proves itself with its own token, not the study key.
    if (body.op === 'app_token') return this.oneAtATime(() => newTokens(env, body));
    if (body.op === 'app_use') return this.oneAtATime(() => useApp(env, body));
    if (!body.key || !sameText(String(body.key), await this.key(env))) return null;
    if (body.op === 'app_code') return this.oneAtATime(() => newCode(env, body));
    // Log out: a new study key, so every study token for this account stops working on every device. Sets, progress,
    // share links and crews are not signed with it and stay. The next sign-in or Dimpy text carries the new key.
    if (body.op === 'logout') { await this.key(env, true); return { ok: true }; }
    // Whether the username step was ever shown (src/index.js: an account from before usernames is asked once, on /study).
    if (body.op === 'me' && body.asked) await setState(env, 'name_asked', '1');
    if (body.op === 'me') return { profile: await getProfile(env), sets: (await listPages(env, 'cards')).map((p) => ({ id: p.id, title: p.title })) };
    if (body.op === 'act') return this.act(env, kind, body);
    if (body.op === 'prefs') return setPrefs(env, body);
    // Before the member lookup below, so a merge never asks Dimpy anything.
    if (body.op === 'merge') return mergeGuest(env, body);
    // What Dimpy knows that the study page shows: the member's plan for Dimpy-made sets and their time zone.
    const member = kind === 'dimpy' ? (await dimpy(this.env, 'member', { uid: env.USER_ID })) || {} : {};
    const tz = [member.tz, standalone && (await getPrefs(env)).tz].find(okTz) || TZ;
    if (body.op === 'study') {
      if (member.name && member.name !== env.NAME) { await setState(env, 'name', String(member.name).slice(0, 40)); env.NAME = String(member.name).slice(0, 40); }
      const stats = Object.fromEntries((await studyStats(env, Date.now(), tz)).map((x) => [x.id, { known: x.known, due: x.due, dueNow: x.dueNow, newN: x.newN, studied: x.studied, exam: x.exam, ready: x.ready, mode: x.mode, next: x.next, nextN: x.nextN }]));
      const sets = await Promise.all((await listPages(env, 'cards')).map(async (p) => { const d = await getPage(env, 'cards', p.id); return { id: p.id, title: p.title, n: (d?.cards || []).length, url: setLink(this.env, p.id), cards: (d?.cards || []).map(copyCard), ...(stats[p.id] || {}) }; }));
      const titles = Object.fromEntries(sets.map((p) => [p.id, p.title]));
      const shares = await Promise.all((await listShares(env)).filter((s) => titles[s.id]).map(async (s) => ({ sh: s.sh, id: s.id, title: titles[s.id], n: sets.find((p) => p.id === s.id).n, until: s.until, url: s.code ? `${this.env.PUBLIC_URL}/s/${s.code}` : await shareLink(this.env, env.USER_ID, s.id, s.sh, s.until) })));
      return { apps: await listApps(env), mcp: `${this.env.PUBLIC_URL.replace(/\/$/, '')}/mcp`, shares, profile: await getProfile(env), asked: Boolean(await getState(env, 'name_asked')), published: await published(env), google: standalone, now: Date.now(), today: studyDay(Date.now(), tz), name: env.NAME || null, paid: Boolean(member.paid), weekLeft: member.weekLeft !== false, streak: await studyStreak(env, tz), prefs: await getPrefs(env), tz, sets };
    }
    // The set behind a short address (/set/<first 8 of its id>).
    if (body.op === 'setid') {
      const p = (await listPages(env, 'cards')).find((x) => x.id.startsWith(String(body.short || '-')));
      return p ? { id: p.id } : null;
    }
    if (body.op === 'progress') {
      const r = await syncProgress(env, String(body.id || ''), body.prog, body.exam, body.plan, body.mode, body.reset, body.rv);
      return r;
    }
    if (body.op === 'teach') return teachBack(env, (m) => ask(this.env, m), { id: String(body.id || ''), n: body.n, text: body.text }, { on: this.env.TEACH_BACK === 'on', paid: Boolean(member.paid) });
    return null;
  }

  async act(env, kind, body) {
    const v = String(body.v || '');
    // A Google or Clerk account deletes itself from its study page (a Dimpy member texts Dimpy "delete my account").
    if (body.act === 'delete_account') return kind === 'google' || kind === 'clerk' ? { deleted: await this.wipe(env), kind } : null;
    // The community (src/library.js): publish a set with a subject, take it down, or change the name and picture on it.
    if (body.act === 'publish' && /^[0-9a-f]{24}$/.test(v)) return publish(env, v, body.subject);
    if (body.act === 'unpublish' && /^[0-9a-f]{24}$/.test(v)) { await unpublish(env, v); return { ok: true }; }
    if (body.act === 'disconnect' && /^[0-9a-f]{16}$/.test(v)) await this.oneAtATime(() => dropApp(env, v));
    if (body.act === 'username') return this.oneAtATime(() => setUsername(env, String(body.name || ''), body.pic || undefined));
    if (body.act === 'profile') return setProfile(env, { name: body.name, pic: body.pic === 'none' ? '' : body.pic || undefined });
    const del = v.match(/^cards:([0-9a-f]{24})$/);
    if (body.act === 'delete' && del) await dropPage(env, 'cards', del[1]);
    if (body.act === 'share' && del) { const s = await addShare(env, del[1], body.days); return s ? { ok: true, url: await shareUrl(env, s) } : { ok: true }; }
    if (body.act === 'unshare' && /^[0-9a-f]{8}$/.test(v)) await dropShare(env, (s) => s.sh === v);
    // A set they typed themselves: free on every plan. A new one, or an edit that replaces one's cards.
    if (body.act === 'cards_new' || body.act === 'cards_edit') {
      if (body.act === 'cards_new' && (await listPages(env, 'cards')).length >= 40) return { ok: false, why: 'full' };
      // The card-by-card editor sends the cards as JSON; a pasted list (or an older form) as text.
      let cards = [];
      try { const j = body.cards ? JSON.parse(body.cards) : null; if (Array.isArray(j)) cards = cleanCards(j); } catch { cards = []; }
      if (!cards.length) cards = parseCards(body.text);
      const id = body.act === 'cards_edit' && /^[0-9a-f]{24}$/.test(v) ? v : null;
      const was = id ? await getPage(env, 'cards', id) : null;
      // A copy saved from a crew paces to the crew's exam date.
      const exam = /^\d{4}-\d\d-\d\d$/.test(body.exam || '') ? { exam: body.exam } : {};
      if (id && !was) return { ok: false, why: 'gone' };
      const at = cards.length ? await putPage(env, 'cards', { ...(was || {}), title: String(body.title || was?.title || '').trim().slice(0, 80) || 'Flashcards', cards, ...exam }, id || undefined) : null;
      // The weekdays off picked on the calculator guide (0 is Sunday), saved like the set page's own exam plan.
      if (at && !was && exam.exam && /^[0-6]{1,6}$/.test(body.off || '')) await syncProgress(env, at, {}, undefined, { at: Date.now(), days: [0, 1, 2, 3, 4, 5, 6].map((k) => (body.off.includes(k) ? 0 : 1)) });
      if (cards.length && was) await remapProgress(env, id, was.cards, cards);
      return { ok: Boolean(cards.length), why: cards.length ? null : 'no cards' };
    }
    return { ok: true };
  }
}
