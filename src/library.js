// Cramdeck community (Ethan, 2026-11-19: "publish your cards to the public database ... a cramdeck community where you
// can search for decks that you need", and "you can adjust your name, and pfp"). A set the owner publishes is copied into
// the shared index's `library` table with their display name and picture; anyone can search it, open it, study it, and a
// signed-in student can save their own copy or report it. Three reports from different accounts hide a deck until we
// look. Unpublishing, deleting the set or deleting the account removes it.
import { getState, setState } from './state.js';
import { getPage, copyCard } from './cards.js';
import { SWEAR } from './profanity.js';
import { dropCrews } from './crews.js';
import { usernameOf, claimUsername, giveUsername, ideasFor, asUsername, dropUsernames, NAMED, shown } from './usernames.js';

export const PIC = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const PIC_MAX = 24000; // a small square picture, sized down in the browser before it is sent
export const HIDE_AT = 3;
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
const clean = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
// A display name with no control or bidi characters (C0, DEL, C1, zero width, the direction marks, embeddings,
// overrides and isolates, the byte order mark), so it cannot fake punctuation or turn text around (P3-L2). At most 30
// characters, counted by code point so no half of a pair is left.
export const cleanName = (t) => [...String(t || '').replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 30).join('');

// Our own decks: the accounts in OFFICIAL_UIDS (ids, separated by commas) publish as "Cramdeck" with our mark. It is
// decided as a deck is read, so the rows, and that person's own profile and crews, keep their own name.
export const isOurs = (uids, uid) => Boolean(uid) && String(uids || '').split(',').some((x) => x.trim() === uid);
const credit = (r, uids) => (isOurs(uids, r.owner) ? { ...r, author: 'Cramdeck', pic: '/img/study-icon.png', checked: r.owner === STARTER } : r);
// The starter decks' made-up account (scripts/publish-decks.mjs): every one of their cards was checked twice, so they say so.
const STARTER = 'cramdeck';
// Nobody else is called Cramdeck: any name with it inside, however it is spaced, accented or spelled ("Cr4m-Deck team").
const ALIKE = { 3: 'e', 4: 'a', '@': 'a', '\u0430': 'a', '\u0441': 'c', '\u0435': 'e', '\u043A': 'k', '\u043C': 'm' }; // the last five are Cyrillic
const NO_NAME = 'a cramdeck student';
const posing = (env, name) => name !== NO_NAME && !isOurs(env.OFFICIAL_UIDS, env.USER_ID)
  && name.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, (c) => ALIKE[c] || '').includes('cramdeck');

// Only a username starts with @, or with a sign that looks like it, or with one behind characters nobody can see.
const noAt = (name) => name.replace(/^[@\uFE6B\uFF20\s\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]+/u, '');

// A username written while its account was being deleted (wipe in src/account.js) must not stay behind: if the account is
// gone once the write is done, its usernames are let go again. wipe does the same after it, so whichever is last cleans up.
const kept = async (env, wrote) => { const r = await wrote; if (await getState(env, 'kind')) return r; await dropUsernames(env.INDEX, env.USER_ID); return null; };

// The profile shown on published decks and in crews: name is what others see, "@" and their username, given here the first
// time if they have none. user is { name, given, next } (src/usernames.js), or null when the index can't be read: this is
// on every signed-in page, so those still open, with own, a display name (their first name), in its place. Decks and crews store own, never name.
// The name is cleaned as it is read too, so a name stored before cleaning never reaches a page as it was.
// give: false only reads (the public page, which anyone can open).
export async function getProfile(env, give = true) {
  let p = {};
  try { p = JSON.parse((await getState(env, 'cram_profile')) || '{}'); } catch { p = {}; }
  const name = noAt(cleanName(p.name || env.NAME)), own = name && !posing(env, name) ? name : NO_NAME;
  let user = null;
  try { user = env.INDEX ? await usernameOf(env.INDEX, env.USER_ID) : null; if (give && user && !user.name) user = await kept(env, giveUsername(env.INDEX, env.USER_ID)); } catch { console.error('username lookup failed'); }
  return { name: user?.name ? `@${user.name}` : own, own, pic: p.pic || null, user };
}
// A change with no name in it keeps the display name: with a username, the form has only the picture.
export async function setProfile(env, change) {
  const was = await getProfile(env);
  const name = change.name == null ? was.own : noAt(cleanName(change.name));
  const pic = change.pic === '' ? null : change.pic;
  if (!name || (change.name != null && (SWEAR.test(name) || posing(env, name)))) return { ok: false, why: 'name' };
  if (pic && (!PIC.test(pic) || pic.length > PIC_MAX)) return { ok: false, why: 'pic' };
  const next = { name, pic: pic === undefined ? was.pic : pic };
  await setState(env, 'cram_profile', JSON.stringify(next));
  // Their published decks carry the new name and picture at once.
  await env.INDEX?.prepare('UPDATE library SET author = ?, pic = ? WHERE owner = ?').bind(next.name, next.pic, env.USER_ID).run();
  await env.INDEX?.prepare('UPDATE crew_members SET name = ?, pic = ? WHERE uid = ?').bind(next.name, next.pic, env.USER_ID).run();
  return { ok: true };
}
// Claim or change the username, with the face picked on /welcome, if one was.
export async function setUsername(env, typed, pic) {
  if (!env.INDEX) return { ok: false, why: 'off' };
  const r = await kept(env, claimUsername(env.INDEX, env.USER_ID, typed));
  if (!r) return { ok: false, why: 'gone' };
  if (!r.why && pic) await setProfile(env, { pic });
  return r.why ? { ok: false, ...r, ...(r.why === 'taken' ? { ideas: await ideasFor(env.INDEX, asUsername(typed)) } : {}) } : { ok: true };
}

export async function publish(env, setId, subject) {
  const d = await getPage(env, 'cards', setId);
  const cards = (d?.cards || []).map(copyCard);
  const title = clean(d?.title, 80);
  const subj = clean(subject, 40);
  if (!env.INDEX || !d || cards.length < 3) return { ok: false, why: 'few' };
  if (SWEAR.test(`${title} ${subj}`)) return { ok: false, why: 'words' };
  const me = await getProfile(env);
  const old = await env.INDEX.prepare('SELECT id, hidden FROM library WHERE owner = ? AND set_id = ?').bind(env.USER_ID, setId).first();
  if (old?.hidden) return { ok: false, why: 'hidden' };
  await env.INDEX.prepare(`INSERT INTO library (id, owner, set_id, title, subject, cards, n, author, pic, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (owner, set_id) DO UPDATE SET title = excluded.title, subject = excluded.subject, cards = excluded.cards, n = excluded.n, author = excluded.author, pic = excluded.pic, at = excluded.at`)
    .bind(old?.id || newId(), env.USER_ID, setId, title, subj, JSON.stringify(cards), cards.length, me.own, me.pic, Date.now()).run();
  return { ok: true };
}
// Who saved or reported a deck is kept only while the deck is up.
export const sweep = (db) => db?.batch([db.prepare('DELETE FROM library_saves WHERE id NOT IN (SELECT id FROM library)'), db.prepare('DELETE FROM library_reports WHERE id NOT IN (SELECT id FROM library)')]);
// A hidden (reported) deck stays as it is until we look at it: unpublishing and publishing again would clear its reports.
export async function unpublish(env, setId) { await env.INDEX?.prepare('DELETE FROM library WHERE owner = ? AND set_id = ? AND hidden = 0').bind(env.USER_ID, setId).run(); await sweep(env.INDEX); }
// Every deletion path (the account's wipe): their community decks and their crews (the ones they made end).
export async function dropLibrary(env, owner) { await env.INDEX?.prepare('DELETE FROM library WHERE owner = ?').bind(owner).run(); await sweep(env.INDEX); await dropCrews(env.INDEX, owner); if (env.INDEX) await dropUsernames(env.INDEX, owner); }
export async function published(env) {
  const r = env.INDEX ? await env.INDEX.prepare('SELECT set_id, id, subject, hidden, saves FROM library WHERE owner = ?').bind(env.USER_ID).all() : { results: [] };
  return Object.fromEntries((r.results || []).map((x) => [x.set_id, { id: x.id, subject: x.subject, saves: x.saves, hidden: Boolean(x.hidden) }]));
}

// Search: words in the title or subject, one subject, newest or most saved; with none, the most saved. Hidden decks never
// show. Returns up to limit + 1 rows so the page knows whether there is more. official is OFFICIAL_UIDS; the owner's id is
// dropped here.
export async function search(db, q, { s = '', sort = 'saved', limit = 30, official = '' } = {}) {
  const words = clean(q, 60).toLowerCase().split(' ').filter(Boolean).slice(0, 5);
  const subj = clean(s, 40).toLowerCase();
  const where = [...words.map(() => '(lower(title) LIKE ? OR lower(subject) LIKE ?)'), ...(subj ? ['lower(subject) = ?'] : [])].join(' AND ');
  const args = [...words.flatMap((w) => [`%${w.replace(/[%_]/g, '')}%`, `%${w.replace(/[%_]/g, '')}%`]), ...(subj ? [subj] : [])];
  const r = await db.prepare(`SELECT l.id, l.owner, l.title, l.subject, l.n, ${shown('l.author')} AS author, l.pic, l.saves, l.at FROM library l ${NAMED('l.owner')} WHERE l.hidden = 0${where ? ` AND ${where}` : ''} ORDER BY ${sort === 'new' ? 'l.at DESC' : 'l.saves DESC, l.at DESC'} LIMIT ${Math.min(Math.max(Number(limit) || 30, 1), 300) + 1}`).bind(...args).all();
  return (r.results || []).map((x) => { const { owner, ...row } = credit(x, official); return row; });
}
// The decks one account has up, newest first, for their page (src/person.js).
export const decksOf = async (db, uid) => (await db.prepare('SELECT id, title, subject, n, saves FROM library WHERE owner = ? AND hidden = 0 ORDER BY at DESC').bind(uid).all()).results;
// The most common subjects, with how many decks each has, for the filter chips.
// The decks that are up, for the sitemap (src/index.js).
export const listed = async (db) => (await db.prepare('SELECT id FROM library WHERE hidden = 0 ORDER BY at DESC LIMIT 5000').all()).results.map((r) => r.id);
export async function subjects(db) {
  const r = await db.prepare("SELECT lower(subject) AS s, count(*) AS n FROM library WHERE hidden = 0 AND subject != '' GROUP BY lower(subject) ORDER BY n DESC, s LIMIT 12").all();
  return r.results || [];
}
export async function getDeck(db, id, official = '') {
  const r = /^[0-9a-f]{12}$/.test(id) ? await db.prepare(`SELECT l.id, l.owner, l.title, l.subject, l.cards, l.n, ${shown('l.author')} AS author, l.pic, l.saves, l.at FROM library l ${NAMED('l.owner')} WHERE l.id = ? AND l.hidden = 0`).bind(id).first() : null;
  if (!r) return null;
  try { return { ...credit(r, official), cards: JSON.parse(r.cards) }; } catch { return null; }
}
// How often a deck is studied: one total per deck per day (UTC), never who. A browser says so once a day, when someone
// answers a card (src/cards.js). Days older than a month go as a new one starts.
const DAY = 86400000, day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
export async function countStudied(db, id) {
  const r = await db.prepare('INSERT INTO library_days (id, day, n) VALUES (?, ?, 1) ON CONFLICT (id, day) DO UPDATE SET n = n + 1 RETURNING n').bind(id, day()).first();
  if (r?.n === 1) await db.prepare('DELETE FROM library_days WHERE day < ?').bind(day(Date.now() - 30 * DAY)).run();
}
// The label on a deck's tile, all from real counts: trending (the 3 most studied this week, from 5 up), studied today or
// this week (from 3 up), or new (the 6 newest, for a week). Returns { deck id: words }.
export async function trends(db) {
  const out = {};
  try {
    for (const r of (await db.prepare('SELECT id FROM library WHERE hidden = 0 AND at > ? ORDER BY at DESC LIMIT 6').bind(Date.now() - 7 * DAY).all()).results) out[r.id] = 'new';
    const rows = (await db.prepare('SELECT d.id, sum(d.n) AS week, sum(CASE WHEN d.day = ? THEN d.n ELSE 0 END) AS today FROM library_days d JOIN library l ON l.id = d.id WHERE l.hidden = 0 AND d.day > ? GROUP BY d.id ORDER BY week DESC').bind(day(), day(Date.now() - 7 * DAY)).all()).results;
    rows.forEach((r, i) => {
      if (i < 3 && r.week >= 5) out[r.id] = `trending, ${r.week}× this week`;
      else if (r.today >= 3) out[r.id] = `studied ${r.today}× today`;
      else if (r.week >= 3) out[r.id] = `studied ${r.week}× this week`;
    });
  } catch (e) { console.error(`trends failed: ${e?.message || ''}`); }
  return out;
}
export async function countSave(db, id, by) {
  const r = await db.prepare('INSERT OR IGNORE INTO library_saves (id, by) VALUES (?, ?)').bind(id, by).run();
  if (r.meta?.changes) await db.prepare('UPDATE library SET saves = saves + 1 WHERE id = ?').bind(id).run();
}
// One report per account per deck. Returns { reports, hidden } after this report, or null when this account already
// reported it.
export async function report(db, id, by) {
  const r = await db.prepare('INSERT OR IGNORE INTO library_reports (id, by, at) VALUES (?, ?, ?)').bind(id, by, Date.now()).run();
  if (!r.meta?.changes) return null;
  const row = await db.prepare('UPDATE library SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= ? THEN 1 ELSE hidden END WHERE id = ? RETURNING hidden, reports').bind(HIDE_AT, id).first();
  return row ? { reports: row.reports, hidden: Boolean(row.hidden) } : null;
}

// Emails whoever runs this Cramdeck when a community deck is first reported and when it is hidden: its link and the
// count, no title and no reporter. Missing the MAIL binding or REPORT_TO it says nothing, and a failed send never
// stops the report.
export async function tellReport(env, { url, reports, hidden, what = 'community deck' }) {
  if (!env.MAIL || !env.REPORT_TO) return;
  try {
    await env.MAIL.send({ from: env.REPORT_FROM, to: env.REPORT_TO,
      subject: `Cramdeck: a ${what} ${hidden ? 'is now hidden' : 'was reported'}`,
      text: `${url}\n\nReports: ${reports}.${hidden ? ' It is hidden until it is restored or removed.' : ''}` });
  } catch (e) { console.error(`report email failed ${e?.code || ''}`); }
}
