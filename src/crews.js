// Cramdeck crews (Ethan, 2026-11-19: "communities you can build with like study groups and classes", then "Crews ...
// do it"). A crew is private: members join by its invite link or 6-letter code, see each other's display name and
// picture, add their own sets for the crew to study or save, and share one exam date that saved copies pace to. No
// weekly board (Ethan, 2026-11-24: "get rid of this"), no chat. 50 members a crew, 20 crews a person, 60 decks a crew.
import { SWEAR } from './profanity.js';
import { copyCard } from './cards.js';

export const MAX_MEMBERS = 50;
export const MAX_CREWS = 20;
export const MAX_DECKS = 60;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const clean = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
export const CODE = /^[A-HJ-NP-Z]{6}$/;

export const myCrews = async (db, uid) => (await db.prepare(`SELECT c.id, c.name, c.exam, c.owner = ? AS mine, (SELECT count(*) FROM crew_members m2 WHERE m2.crew = c.id) AS members,
  (SELECT count(*) FROM crew_decks d WHERE d.crew = c.id) AS decks FROM crews c JOIN crew_members m ON m.crew = c.id WHERE m.uid = ? ORDER BY m.at DESC`).bind(uid, uid).all()).results || [];
export const isMember = async (db, crew, uid) => Boolean(await db.prepare('SELECT 1 AS ok FROM crew_members WHERE crew = ? AND uid = ?').bind(crew, uid).first());
export const getCrew = (db, id) => (/^[0-9a-f]{12}$/.test(id || '') ? db.prepare('SELECT * FROM crews WHERE id = ?').bind(id).first() : null);
export const crewByCode = (db, code) => (CODE.test(code || '') ? db.prepare('SELECT * FROM crews WHERE code = ?').bind(code).first() : null);

// The crew page: the crew, its members and decks.
export async function crewPage(db, id) {
  const crew = await getCrew(db, id);
  if (!crew) return null;
  const members = (await db.prepare('SELECT uid, name, pic FROM crew_members WHERE crew = ? ORDER BY at').bind(id).all()).results || [];
  const decks = (await db.prepare('SELECT id, owner, set_id, title, n, at FROM crew_decks WHERE crew = ? ORDER BY at DESC').bind(id).all()).results || [];
  const byUid = Object.fromEntries(members.map((m) => [m.uid, m]));
  return { crew, members, decks: decks.map((d) => ({ ...d, by: byUid[d.owner]?.name || 'a former member' })) };
}

async function freshCode(db) {
  for (let i = 0; i < 8; i++) {
    const c = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => LETTERS[b % LETTERS.length]).join('');
    if (!(await db.prepare('SELECT 1 AS ok FROM crews WHERE code = ?').bind(c).first())) return c;
  }
  throw new Error('no free crew code');
}
const crewCount = async (db, uid) => (await db.prepare('SELECT count(*) AS n FROM crew_members WHERE uid = ?').bind(uid).first()).n;

// me = { uid, name, pic }. Returns { id } or { why }.
export async function makeCrew(db, me, name) {
  const n = clean(name, 40);
  if (!n || SWEAR.test(n)) return { why: 'name' };
  if ((await crewCount(db, me.uid)) >= MAX_CREWS) return { why: 'crews' };
  const id = hex(6), now = Date.now();
  await db.batch([
    db.prepare('INSERT INTO crews (id, name, code, owner, at) VALUES (?, ?, ?, ?, ?)').bind(id, n, await freshCode(db), me.uid, now),
    db.prepare('INSERT INTO crew_members (crew, uid, name, pic, at) VALUES (?, ?, ?, ?, ?)').bind(id, me.uid, me.name, me.pic, now),
  ]);
  return { id };
}
export async function joinCrew(db, me, code) {
  const crew = await crewByCode(db, String(code || '').toUpperCase().replace(/[^A-Z]/g, ''));
  if (!crew) return { why: 'code' };
  if (await isMember(db, crew.id, me.uid)) return { id: crew.id };
  if ((await db.prepare('SELECT count(*) AS n FROM crew_members WHERE crew = ?').bind(crew.id).first()).n >= MAX_MEMBERS) return { why: 'full' };
  if ((await crewCount(db, me.uid)) >= MAX_CREWS) return { why: 'crews' };
  await db.prepare('INSERT INTO crew_members (crew, uid, name, pic, at) VALUES (?, ?, ?, ?, ?)').bind(crew.id, me.uid, me.name, me.pic, Date.now()).run();
  return { id: crew.id, joined: true };
}

// One of the member's own sets, copied in as it is now (they can add it again to update it).
export async function addDeck(db, crew, uid, setId, set) {
  const cards = (set?.cards || []).map(copyCard);
  if (!cards.length || !(await isMember(db, crew, uid))) return { why: 'set' };
  const title = clean(set.title, 80) || 'Flashcards';
  const old = await db.prepare('SELECT id FROM crew_decks WHERE crew = ? AND owner = ? AND set_id = ?').bind(crew, uid, setId).first();
  if (!old && (await db.prepare('SELECT count(*) AS n FROM crew_decks WHERE crew = ?').bind(crew).first()).n >= MAX_DECKS) return { why: 'decks' };
  await db.prepare(`INSERT INTO crew_decks (id, crew, owner, set_id, title, cards, n, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (crew, owner, set_id) DO UPDATE SET title = excluded.title, cards = excluded.cards, n = excluded.n, at = excluded.at`)
    .bind(old?.id || hex(6), crew, uid, setId, title, JSON.stringify(cards), cards.length, Date.now()).run();
  return { title, added: !old };
}
export async function getDeck(db, crew, deckId) {
  const d = /^[0-9a-f]{12}$/.test(deckId || '') ? await db.prepare('SELECT * FROM crew_decks WHERE crew = ? AND id = ?').bind(crew, deckId).first() : null;
  if (!d) return null;
  try { return { ...d, cards: JSON.parse(d.cards) }; } catch { return null; }
}
// Whoever added a deck, or the crew's owner, can take it out.
export const removeDeck = (db, crew, uid, deckId) => db.prepare('DELETE FROM crew_decks WHERE crew = ? AND id = ? AND (owner = ? OR ? = (SELECT owner FROM crews WHERE id = ?))').bind(crew, deckId, uid, uid, crew).run();
export const setExam = (db, crew, uid, exam) => db.prepare('UPDATE crews SET exam = ? WHERE id = ? AND owner = ?').bind(/^\d{4}-\d\d-\d\d$/.test(exam || '') ? exam : null, crew, uid).run();

// Leaving takes your decks out of that crew. The owner can't leave; they end the crew instead.
export async function leave(db, crew, uid) {
  if ((await getCrew(db, crew))?.owner === uid) return;
  await db.batch([db.prepare('DELETE FROM crew_members WHERE crew = ? AND uid = ?').bind(crew, uid), db.prepare('DELETE FROM crew_decks WHERE crew = ? AND owner = ?').bind(crew, uid)]);
}
// The owner removes someone (by their place in the member list, so no account id goes to the page).
export async function removeMember(db, crew, owner, n) {
  const c = await getCrew(db, crew);
  if (c?.owner !== owner) return;
  const m = ((await db.prepare('SELECT uid FROM crew_members WHERE crew = ? ORDER BY at').bind(crew).all()).results || [])[Number(n)];
  if (m && m.uid !== owner) await leave(db, crew, m.uid);
}
export async function endCrew(db, crew, owner) {
  if ((await getCrew(db, crew))?.owner !== owner) return;
  await db.batch([db.prepare('DELETE FROM crew_decks WHERE crew = ?').bind(crew), db.prepare('DELETE FROM crew_members WHERE crew = ?').bind(crew), db.prepare('DELETE FROM crews WHERE id = ?').bind(crew)]);
}

// Everything of one account: the crews it owns end, it leaves the rest, its decks come out.
export async function dropCrews(db, uid) {
  if (!db) return;
  for (const c of (await db.prepare('SELECT id FROM crews WHERE owner = ?').bind(uid).all()).results || []) await endCrew(db, c.id, uid);
  await db.batch([db.prepare('DELETE FROM crew_members WHERE uid = ?').bind(uid), db.prepare('DELETE FROM crew_decks WHERE owner = ?').bind(uid)]);
}
