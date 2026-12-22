// A set made without an account (/new) lives only in its maker's browser. Pressing share puts a copy here, in the shared
// index, and /g/<code> opens it for anyone with the link for 30 days. The browser that made the link gets a key (only
// its hash is stored), which is what updates the copy or takes it down. No account, name or address is kept with it.
import { cleanCards, shortCode } from './cards.js';
import { SWEAR } from './profanity.js';
import { HIDE_AT } from './library.js';

export const GUEST_DAYS = 30;
// Everyone's links together, so nobody can fill the database the community and crews also live in.
export const GUEST_CAP = { links: 2000, bytes: 200e6 };
const enc = new TextEncoder();
const hash = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(t))))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Expired copies go whenever one of these links is made, opened, changed or stopped.
async function sweep(db, now) {
  const r = await db.prepare('DELETE FROM guest_shares WHERE until < ?').bind(now).run();
  if (r.meta?.changes) await db.prepare('DELETE FROM guest_reports WHERE code NOT IN (SELECT code FROM guest_shares)').run();
}
// The same card and title limits as a set in an account, and the community's rules for what goes on a public page.
function readSet(b) {
  const cards = cleanCards(b?.cards), title = String(b?.title || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Flashcards';
  if (cards.length < 3) return { why: 'few' };
  if (SWEAR.test(title)) return { why: 'words' };
  const json = JSON.stringify(cards);
  return { title, json, n: cards.length, size: enc.encode(json).length };
}

export async function makeGuest(db, b, now = Date.now()) {
  const s = readSet(b);
  if (s.why) return { ok: false, why: s.why };
  await sweep(db, now);
  const code = shortCode(12), key = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''), until = now + GUEST_DAYS * 86400000;
  const r = await db.prepare(`INSERT INTO guest_shares (code, title, n, size, del, at, until, cards) SELECT ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT count(*) FROM guest_shares) < ? AND (SELECT coalesce(sum(size), 0) FROM guest_shares) + ? <= ?`)
    .bind(code, s.title, s.n, s.size, await hash(key), now, until, s.json, GUEST_CAP.links, s.size, GUEST_CAP.bytes).run();
  return r.meta?.changes ? { ok: true, code, key, until } : { ok: false, why: 'full' };
}
// A new copy behind the same link. Its end date and its reports stay.
export async function updateGuest(db, code, b, now = Date.now()) {
  const s = readSet(b);
  if (s.why) return { ok: false, why: s.why };
  await sweep(db, now);
  const del = await hash(b.key), was = await db.prepare('SELECT hidden, until FROM guest_shares WHERE code = ? AND del = ?').bind(code, del).first();
  if (!was) return { ok: false, why: 'gone' };
  if (was.hidden) return { ok: false, why: 'hidden' };
  const r = await db.prepare(`UPDATE guest_shares SET title = ?, n = ?, size = ?, cards = ? WHERE code = ? AND del = ? AND hidden = 0
    AND (SELECT sum(size) FROM guest_shares) - size + ? <= ?`).bind(s.title, s.n, s.size, s.json, code, del, s.size, GUEST_CAP.bytes).run();
  return r.meta?.changes ? { ok: true, until: was.until } : { ok: false, why: 'full' };
}
export async function stopGuest(db, code, key, now = Date.now()) {
  await sweep(db, now);
  const r = await db.prepare('DELETE FROM guest_shares WHERE code = ? AND del = ?').bind(code, await hash(key)).run();
  if (!r.meta?.changes) return { ok: false, why: 'gone' };
  await db.prepare('DELETE FROM guest_reports WHERE code = ?').bind(code).run();
  return { ok: true };
}
// sid: 24 hex, the shape of a share link's deck, so the browser and the merge at sign-in take it only after a press.
export async function readGuest(db, code, now = Date.now()) {
  await sweep(db, now);
  const r = await db.prepare('SELECT title, cards FROM guest_shares WHERE code = ? AND hidden = 0 AND until >= ?').bind(code, now).first();
  return r ? { title: r.title, cards: JSON.parse(r.cards), sid: (await hash(code)).slice(0, 24) } : null;
}
// One report per account. Everyone signed out shares a single report (by is ''), so one person pressing again and again
// counts once and no address has to be kept. Three reports hide the link, so at least two of them come from accounts.
export async function reportGuest(db, code, by) {
  const r = await db.prepare('INSERT OR IGNORE INTO guest_reports (code, by) SELECT code, ? FROM guest_shares WHERE code = ? AND hidden = 0').bind(by, code).run();
  if (!r.meta?.changes) return null;
  const row = await db.prepare('UPDATE guest_shares SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= ? THEN 1 ELSE hidden END WHERE code = ? RETURNING hidden, reports').bind(HIDE_AT, code).first();
  return row ? { reports: row.reports, hidden: Boolean(row.hidden) } : null;
}
