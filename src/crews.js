// Cramdeck crews (Ethan, 2026-11-19: "communities you can build with like study groups and classes", then "Crews ...
// do it"). A crew is private: members join by its invite link or 6-letter code, see each other's display name and
// picture, add their own sets for the crew to study or save, and share one exam date that saved copies pace to. No
// weekly board (Ethan, 2026-11-24: "get rid of this"), no chat. The maker can set one shared goal, a number of cards to
// clear together (Ethan, 2026-12-22: "Lets do it"): everyone sees the crew's total, never who did what.
// 50 members a crew, 20 crews a person, 60 decks a crew.
import { SWEAR } from './profanity.js';
import { copyCard } from './cards.js';
import { chapterMemberRows, chapterCrewRows } from './crew-chapters.js';
import { NAMED, shown } from './usernames.js';
import { deckRows, changedRows, cardRows, missRows } from './crew-cards.js';

export const MAX_MEMBERS = 50;
export const MAX_CREWS = 20;
export const MAX_DECKS = 60;
export const MAX_GOAL = 100000;
export const MAX_BATCH = 50; // cards in one send from the study page
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const clean = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
export const CODE = /^[A-HJ-NP-Z]{6}$/;

export const myCrews = async (db, uid) => (await newWeek(db, 'crew IN (SELECT crew FROM crew_members WHERE uid = ?)', uid), await db.prepare(`SELECT c.id, c.name, c.exam, c.owner = ? AS mine, (SELECT count(*) FROM crew_members m2 WHERE m2.crew = c.id) AS members,
  (SELECT count(*) FROM crew_decks d WHERE d.crew = c.id) AS decks, g.target, g.done, g.weekly
  FROM crews c JOIN crew_members m ON m.crew = c.id LEFT JOIN crew_goals g ON g.crew = c.id WHERE m.uid = ? ORDER BY m.at DESC`).bind(uid, uid).all()).results || [];
export const isMember = async (db, crew, uid) => Boolean(await db.prepare('SELECT 1 AS ok FROM crew_members WHERE crew = ? AND uid = ?').bind(crew, uid).first());
export const getCrew = (db, id) => (/^[0-9a-f]{12}$/.test(id || '') ? db.prepare('SELECT * FROM crews WHERE id = ?').bind(id).first() : null);
export const crewByCode = (db, code) => (CODE.test(code || '') ? db.prepare('SELECT * FROM crews WHERE code = ?').bind(code).first() : null);

// The shared goal: { target, done, weekly, weeks }, or null. Looking at a goal also clears daily counts of days that are over.
const today = () => new Date().toISOString().slice(0, 10);
// The Monday (UTC) of a day's week.
export const monday = (day) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
const oldCounts = (db, day) => db.prepare('DELETE FROM crew_counts WHERE day < ?').bind(day);
// A weekly goal starts again every Monday, on the first look or count of the new week: one more week reached if the last
// one was, then the total is 0. The statement moves the goal to the new week, so of many at once only the first finds it
// in an old one, and "<" keeps a request that began before midnight from moving it back. The old days' counts go in the
// same batch: afterwards nothing from last week is left for dropCounts to take off the new total.
const roll = (db, day, which, who) => [oldCounts(db, day),
  db.prepare(`UPDATE crew_goals SET weeks = weeks + (done >= target), done = 0, week = ? WHERE weekly = 1 AND week < ? AND ${which}`).bind(monday(day), monday(day), who)];
const newWeek = (db, which, who) => db.batch(roll(db, today(), which, who));
export async function getGoal(db, crew) {
  await newWeek(db, 'crew = ?', crew);
  return db.prepare('SELECT target, done, weekly, weeks FROM crew_goals WHERE crew = ?').bind(crew).first();
}
// Only the maker sets, changes or ends it. A change keeps the total, weekly or not; a goal set after one ended starts at
// 0. A week that is over is closed first, against the target it had. A one-off goal has no week (max with a null is null).
export async function setGoal(db, crew, uid, target, weekly = false) {
  const n = /^\d{1,6}$/.test(target || '') ? Number(target) : 0;
  if (n < 1 || n > MAX_GOAL) return { why: 'goal' };
  const day = today();
  await db.batch([...roll(db, day, 'crew = ?', crew),
    db.prepare(`INSERT INTO crew_goals (crew, target, weekly, week) SELECT id, ?, ?, ? FROM crews WHERE id = ? AND owner = ?
      ON CONFLICT (crew) DO UPDATE SET target = excluded.target, weekly = excluded.weekly, week = max(coalesce(week, ''), excluded.week)`).bind(n, weekly ? 1 : 0, weekly ? monday(day) : null, crew, uid)]);
  return {};
}
const dropGoal = (db, crew) => [db.prepare('DELETE FROM crew_counts WHERE crew = ?').bind(crew), db.prepare('DELETE FROM crew_goals WHERE crew = ?').bind(crew)];
export async function endGoal(db, crew, uid) {
  if ((await getCrew(db, crew))?.owner === uid) await db.batch(dropGoal(db, crew));
}
// n more cards a member got right in one of the crew's decks. What is added is the smallest of n, what is left of that
// deck today for them, and what is left of all the crew's decks today for them, so taking a deck out and adding it
// again gives no new room. Not a member, not this crew's deck or no goal: nothing. One batch is one transaction in D1,
// so two sends at once can't both use the same room. A reached goal goes on counting, so its total is still true when
// the maker raises the target.
const ROOM = `(SELECT g.crew AS crew, m.uid AS uid, d.id AS deck, min(?,
  d.n - coalesce((SELECT sum(n) FROM crew_counts WHERE day = ? AND crew = g.crew AND uid = m.uid AND deck = d.id), 0),
  (SELECT sum(n) FROM crew_decks WHERE crew = g.crew) - coalesce((SELECT sum(n) FROM crew_counts WHERE day = ? AND crew = g.crew AND uid = m.uid), 0)) AS k
  FROM crew_goals g JOIN crew_members m ON m.crew = g.crew JOIN crew_decks d ON d.crew = g.crew WHERE g.crew = ? AND m.uid = ? AND d.id = ?)`;
export async function countCards(db, crew, uid, deck, n) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_BATCH) return;
  const day = today(), room = [n, day, day, crew, uid, deck];
  await db.batch([
    ...roll(db, day, 'crew = ?', crew),
    db.prepare(`UPDATE crew_goals SET done = done + coalesce((SELECT k FROM ${ROOM} WHERE k > 0), 0) WHERE crew = ?`).bind(...room, crew),
    db.prepare(`INSERT INTO crew_counts (day, crew, uid, deck, n) SELECT ?, crew, uid, deck, k FROM ${ROOM} WHERE k > 0
      ON CONFLICT (day, crew, uid, deck) DO UPDATE SET n = n + excluded.n`).bind(day, ...room),
  ]);
}
// Someone going (crew: from that one, else from all): their count for today comes off the total with its rows, so
// leaving and joining again can't count the same cards twice. A goal already reached stays reached, at its
// target or more.
const dropCounts = (db, uid, crew = null, day = today()) => [
  db.prepare(`UPDATE crew_goals SET done = max(iif(done < target, 0, target), done - (SELECT coalesce(sum(n), 0) FROM crew_counts WHERE day = ? AND crew = crew_goals.crew AND uid = ?))
    WHERE crew IN (SELECT crew FROM crew_counts WHERE day = ? AND uid = ?) AND crew = coalesce(?, crew)`).bind(day, uid, day, uid, crew),
  db.prepare('DELETE FROM crew_counts WHERE uid = ? AND crew = coalesce(?, crew)').bind(uid, crew),
];

// The crew page: the crew, its members, decks and goal.
export async function crewPage(db, id) {
  const crew = await getCrew(db, id);
  if (!crew) return null;
  const members = (await db.prepare(`SELECT m.uid, ${shown('m.name')} AS name, m.pic, m.at FROM crew_members m ${NAMED('m.uid')} WHERE m.crew = ? ORDER BY m.at`).bind(id).all()).results || [];
  const decks = (await db.prepare('SELECT id, owner, set_id, title, n, at FROM crew_decks WHERE crew = ? ORDER BY at DESC').bind(id).all()).results || [];
  const goal = await getGoal(db, id);
  const byUid = Object.fromEntries(members.map((m) => [m.uid, m]));
  return { crew, members, goal, decks: decks.map((d) => ({ ...d, by: byUid[d.owner]?.name || 'a former member' })) };
}

async function freshCode(db) {
  for (let i = 0; i < 8; i++) {
    const c = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => LETTERS[b % LETTERS.length]).join('');
    if (!(await db.prepare('SELECT 1 AS ok FROM crews WHERE code = ?').bind(c).first())) return c;
  }
  throw new Error('no free crew code');
}
const crewCount = async (db, uid) => (await db.prepare('SELECT count(*) AS n FROM crew_members WHERE uid = ?').bind(uid).first()).n;

// A new invite link and code: the old ones stop at once. Only the maker, and only from the code their page showed (old), so
// a double press or a page left open can't stop a link that was just made and sent.
export async function newCode(db, crew, uid, old) {
  if (!CODE.test(old || '')) return;
  await db.prepare('UPDATE crews SET code = ? WHERE id = ? AND owner = ? AND code = ?').bind(await freshCode(db), crew, uid, old).run();
}

// me = { uid, own, pic }: own is the display name (src/library.js getProfile). Returns { id } or { why }.
export async function makeCrew(db, me, name) {
  const n = clean(name, 40);
  if (!n || SWEAR.test(n)) return { why: 'name' };
  if ((await crewCount(db, me.uid)) >= MAX_CREWS) return { why: 'crews' };
  const id = hex(6), now = Date.now();
  await db.batch([
    db.prepare('INSERT INTO crews (id, name, code, owner, at) VALUES (?, ?, ?, ?, ?)').bind(id, n, await freshCode(db), me.uid, now),
    db.prepare('INSERT INTO crew_members (crew, uid, name, pic, at) VALUES (?, ?, ?, ?, ?)').bind(id, me.uid, me.own, me.pic, now),
  ]);
  return { id };
}
export async function joinCrew(db, me, code) {
  const crew = await crewByCode(db, String(code || '').toUpperCase().replace(/[^A-Z]/g, ''));
  if (!crew) return { why: 'code' };
  if (await isMember(db, crew.id, me.uid)) return { id: crew.id };
  if ((await db.prepare('SELECT count(*) AS n FROM crew_members WHERE crew = ?').bind(crew.id).first()).n >= MAX_MEMBERS) return { why: 'full' };
  if ((await crewCount(db, me.uid)) >= MAX_CREWS) return { why: 'crews' };
  // Always later than the last to join, so no two members share a moment (removeMember goes by it). The code is checked
  // again as they go in: it may have been changed, or the crew ended, since it was looked up.
  const r = await db.prepare(`INSERT OR IGNORE INTO crew_members (crew, uid, name, pic, at)
    SELECT id, ?, ?, ?, max(?, coalesce((SELECT max(at) FROM crew_members WHERE crew = crews.id), 0) + 1) FROM crews WHERE id = ? AND code = ?`).bind(me.uid, me.own, me.pic, Date.now(), crew.id, crew.code).run();
  if (!r.meta.changes && !(await isMember(db, crew.id, me.uid))) return { why: 'code' };
  return { id: crew.id, joined: true };
}

// One of the member's own sets, copied in as it is now (they can add it again to update it).
export async function addDeck(db, crew, uid, setId, set) {
  const cards = (set?.cards || []).map(copyCard);
  if (!cards.length || !(await isMember(db, crew, uid))) return { why: 'set' };
  const title = clean(set.title, 80) || 'Flashcards';
  const old = await db.prepare('SELECT id FROM crew_decks WHERE crew = ? AND owner = ? AND set_id = ?').bind(crew, uid, setId).first();
  if (!old && (await db.prepare('SELECT count(*) AS n FROM crew_decks WHERE crew = ?').bind(crew).first()).n >= MAX_DECKS) return { why: 'decks' };
  // at is the deck's version: other cards always move it, the same cards added again leave it, so nothing just studied is lost. Rows about cards that changed go in the same step.
  await db.batch([db.prepare(`INSERT INTO crew_decks (id, crew, owner, set_id, title, cards, n, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (crew, owner, set_id) DO UPDATE SET title = excluded.title, cards = excluded.cards, n = excluded.n, 
    at = CASE WHEN crew_decks.cards = excluded.cards THEN crew_decks.at ELSE max(excluded.at, crew_decks.at + 1) END`)
    .bind(old?.id || hex(6), crew, uid, setId, title, JSON.stringify(cards), cards.length, Date.now()), ...changedRows(db, crew, uid, setId, cards)]);
  return { title, added: !old };
}
export async function getDeck(db, crew, deckId) {
  const d = /^[0-9a-f]{12}$/.test(deckId || '') ? await db.prepare('SELECT * FROM crew_decks WHERE crew = ? AND id = ?').bind(crew, deckId).first() : null;
  if (!d) return null;
  try { return { ...d, cards: JSON.parse(d.cards) }; } catch { return null; }
}
// Whoever added a deck, or the crew's owner, can take it out.
export function removeDeck(db, crew, uid, deckId) {
  const where = 'crew = ? AND id = ? AND (owner = ? OR ? = (SELECT owner FROM crews WHERE id = ?))', args = [crew, deckId, uid, uid, crew];
  return db.batch([...deckRows(db, where, ...args), db.prepare(`DELETE FROM crew_decks WHERE ${where}`).bind(...args)]);
}
export const setExam = (db, crew, uid, exam) => db.prepare('UPDATE crews SET exam = ? WHERE id = ? AND owner = ?').bind(/^\d{4}-\d\d-\d\d$/.test(exam || '') ? exam : null, crew, uid).run();

// Every row that goes with a member (crew: in that one, else in all) and with a whole crew. A new crew table adds its line
// to both, so leaving, being removed, deleting an account and ending a crew can't miss it.
const memberRows = (db, uid, crew = null) => [
  ...dropCounts(db, uid, crew),
  ...chapterMemberRows(db, uid, crew),
  missRows(db, uid, crew), ...deckRows(db, 'owner = ? AND crew = coalesce(?, crew)', uid, crew),
  db.prepare('DELETE FROM crew_members WHERE uid = ? AND crew = coalesce(?, crew)').bind(uid, crew),
  db.prepare('DELETE FROM crew_decks WHERE owner = ? AND crew = coalesce(?, crew)').bind(uid, crew),
];
const crewRows = (db, crew) => [
  ...dropGoal(db, crew),
  ...chapterCrewRows(db, crew),
  ...cardRows(db, crew),
  db.prepare('DELETE FROM crew_decks WHERE crew = ?').bind(crew),
  db.prepare('DELETE FROM crew_members WHERE crew = ?').bind(crew),
  db.prepare('DELETE FROM crews WHERE id = ?').bind(crew),
];

// Leaving takes your decks out of that crew. The owner can't leave; they end the crew instead.
export async function leave(db, crew, uid) {
  if ((await getCrew(db, crew))?.owner === uid) return;
  await db.batch(memberRows(db, uid, crew));
}
// The owner removes someone, by the moment they joined: no account id goes to the page, and a page that has been open
// while others came and went still means the same person.
export async function removeMember(db, crew, owner, at) {
  const c = await getCrew(db, crew);
  if (c?.owner !== owner) return;
  const m = await db.prepare('SELECT uid FROM crew_members WHERE crew = ? AND at = ? AND uid != ?').bind(crew, Number(at) || 0, owner).first();
  if (m) await leave(db, crew, m.uid);
}
export async function endCrew(db, crew, owner) {
  if ((await getCrew(db, crew))?.owner !== owner) return;
  await db.batch(crewRows(db, crew));
}

// Everything of one account: the crews it owns end, it leaves the rest, its decks come out.
export async function dropCrews(db, uid) {
  if (!db) return;
  for (const c of (await db.prepare('SELECT id FROM crews WHERE owner = ?').bind(uid).all()).results || []) await endCrew(db, c.id, uid);
  await db.batch(memberRows(db, uid));
}
