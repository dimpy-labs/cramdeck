// A crew covering its decks together, and its tough cards (Ethan, 2026-12-22: "I like everything but 4").
// Cover: a card of a crew deck that any member got right is covered. crew_cover holds the crew, the deck and a code made
// from the card's words, never who. Tough: crew_misses holds which member missed a card, until they get it right. A card
// three or more members have missed is tough. No name and no count of people reaches a page.
// The study page sends card numbers with the version of the deck it has (its at). They count only while the deck is still
// that version. A card is known by its words, so moving it keeps its rows and changing it starts it over (addDeck).
import { esc } from './frame.js';

export const TOUGH_CREW = 5; // members a crew needs before tough cards show
export const TOUGH_AT = 3; // members who missed a card
export const TOUGH_MAX = 30; // cards in the round
export const TOUGH_SEND = 10; // decks in one send from that round (src/cards.js sends no more)
export const CARD_SEND = 50; // card numbers in one send, over all its decks (src/cards.js sends no more)
const MISS_DAYS = 30;
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

// A card's code: cyrb53's two halves over its two sides. Not a secret, only a short name for the words.
export function cardKey(c) {
  const s = `${c.front}\u0000${c.back}`;
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const x = s.charCodeAt(i); a = Math.imul(a ^ x, 2654435761); b = Math.imul(b ^ x, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + '.' + (a >>> 0).toString(36);
}

// Rows that go with something, as statements for the caller's batch. deckRows runs before the decks it names are deleted:
// where is about crew_decks. changedRows is for a deck that just got new cards: rows of cards no longer in it.
const TABLES = ['crew_cover', 'crew_misses'];
export const deckRows = (db, where, ...args) => TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE (crew, deck) IN (SELECT crew, id FROM crew_decks WHERE ${where})`).bind(...args));
export const changedRows = (db, crew, owner, setId, cards) => TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE (crew, deck) IN (SELECT crew, id FROM crew_decks WHERE crew = ? AND owner = ? AND set_id = ?)
  AND card NOT IN (SELECT value FROM json_each(?))`).bind(crew, owner, setId, JSON.stringify(cards.map(cardKey))));
export const cardRows = (db, crew) => TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE crew = ?`).bind(crew));
export const missRows = (db, uid, crew = null) => db.prepare('DELETE FROM crew_misses WHERE uid = ? AND crew = coalesce(?, crew)').bind(uid, crew);
// Misses over 30 days old, in every crew, and all of this crew's once its exam date is behind it.
const oldMisses = (db, crew) => db.prepare('DELETE FROM crew_misses WHERE day < ? OR (crew = ? AND EXISTS (SELECT 1 FROM crews WHERE id = ? AND exam < ?))')
  .bind(dayOf(Date.now() - MISS_DAYS * 864e5), crew, crew, dayOf(Date.now()));

// What a member got right (ok) and missed (miss) in one crew deck, as card numbers of the version at. A number in both was
// right first and missed after. Every write checks by itself that the deck is still that version and still in the crew,
// and that the member is still in it. Sending the same thing twice changes nothing.
// A live round holds its own copy of the cards: it gives their codes (cardKey) and no at, and those still in the deck count.
export async function report(db, { crew, uid, deck, at, ok, miss }) {
  const good = (l) => (Array.isArray(l) ? l : []).filter(Number.isInteger).slice(0, 300);
  const right = good(ok), wrong = good(miss);
  if (!Number.isInteger(at) || !(right.length || wrong.length)) return;
  await put(db, { crew, uid, deck, at }, (cards) => (l) => l.filter((n) => cards[n]).map((n) => cardKey(cards[n])), right, wrong);
}
export async function reportKeys(db, { crew, uid, deck, ok, miss }) {
  if (!(ok.length || miss.length)) return;
  const now = await db.prepare('SELECT at FROM crew_decks WHERE crew = ? AND id = ?').bind(crew, deck).first();
  if (now) await put(db, { crew, uid, deck, at: now.at }, (cards) => { const has = new Set(cards.map(cardKey)); return (l) => l.filter((k) => has.has(k)); }, ok, miss);
}
async function put(db, { crew, uid, deck, at }, codes, right, wrong) {
  const HERE = 'crew_decks d JOIN crew_members m ON m.crew = d.crew AND m.uid = ? WHERE d.crew = ? AND d.id = ? AND d.at = ?', here = [uid, crew, deck, at];
  const d = await db.prepare(`SELECT d.cards FROM ${HERE}`).bind(...here).first();
  if (!d) return;
  const of = codes(JSON.parse(d.cards)), keys = (l) => JSON.stringify([...new Set(of(l))]);
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO crew_cover (crew, deck, card) SELECT d.crew, d.id, j.value FROM json_each(?) j JOIN ${HERE}`).bind(keys(right), ...here),
    db.prepare(`DELETE FROM crew_misses WHERE crew = ? AND deck = ? AND uid = ? AND card IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM ${HERE})`).bind(crew, deck, uid, keys(right), ...here),
    db.prepare(`INSERT INTO crew_misses (crew, deck, card, uid, day) SELECT d.crew, d.id, j.value, m.uid, ? FROM json_each(?) j JOIN ${HERE}
      ON CONFLICT (crew, deck, card, uid) DO UPDATE SET day = excluded.day WHERE crew_misses.day <> excluded.day`).bind(dayOf(Date.now()), keys(wrong), ...here),
    oldMisses(db, crew),
  ]);
}

// The tough cards' codes, the most missed first. Nothing under TOUGH_CREW members.
const toughRows = async (db, crew) => (await db.prepare(`SELECT x.deck, x.card FROM crew_misses x JOIN crew_decks d ON d.crew = x.crew AND d.id = x.deck
  JOIN crew_members m ON m.crew = x.crew AND m.uid = x.uid WHERE x.crew = ? AND (SELECT count(*) FROM crew_members WHERE crew = ?) >= ${TOUGH_CREW}
  GROUP BY x.deck, x.card HAVING count(*) >= ${TOUGH_AT} ORDER BY count(*) DESC, x.deck, x.card`).bind(crew, crew).all()).results || [];
// Decks with their cards, a few at a time, so sixty big ones are never in memory together.
async function eachDeck(db, crew, ids, fn) {
  for (let k = 0; k < ids.length; k += 10) {
    for (const d of (await db.prepare('SELECT id, at, cards FROM crew_decks WHERE crew = ? AND id IN (SELECT value FROM json_each(?))').bind(crew, JSON.stringify(ids.slice(k, k + 10))).all()).results || []) fn({ ...d, cards: JSON.parse(d.cards) });
  }
}
// The round at /crews/<id>/tough: { cards, src }, src saying where each card is from: [deck, at, its number there]. They
// come deck by deck, so their order says nothing about how many missed one.
export async function toughCards(db, crew) {
  await oldMisses(db, crew).run();
  const want = new Map(), cards = [], src = [];
  for (const r of (await toughRows(db, crew)).slice(0, TOUGH_MAX)) want.set(r.deck, (want.get(r.deck) || new Set()).add(r.card));
  await eachDeck(db, crew, [...want.keys()], (d) => {
    const left = want.get(d.id);
    // Two cards with the same words share a code: one of them is enough.
    d.cards.forEach((c, n) => { if (left.delete(cardKey(c))) { cards.push(c); src.push([d.id, d.at, n]); } });
  });
  return { cards, src };
}

// The squares, one a card in deck order: a stroke per run of cards with gaps dashed in, so 300 cards are one short path.
const COLS = 40, STEP = 7;
function runs(n, on) {
  let p = '';
  for (let i = 0; i < n; i++) {
    if (!on(i)) continue;
    const from = i;
    while (i + 1 < n && (i + 1) % COLS && on(i + 1)) i++;
    p += `M${from % COLS * STEP} ${Math.floor(from / COLS) * STEP + 2.5}h${(i - from + 1) * STEP - 2}`;
  }
  return p;
}
function coverHtml(n, on) {
  let k = 0;
  for (let i = 0; i < n; i++) if (on(i)) k++;
  const w = Math.min(n, COLS) * STEP - 2, h = Math.ceil(n / COLS) * STEP - 2;
  return `<span class="cover${k === n ? ' all' : ''}"><small>${k === n ? (n === 1 ? 'the 1 card is covered' : `all ${n} covered`) : `${k} of ${n} covered`}</small><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${runs(n, () => true)}"/>${k ? `<path class="on" d="${runs(n, on)}"/>` : ''}</svg></span>`;
}
const CSS = `.cover{display:block;margin:.35rem 0 0}.cover svg{display:block;max-width:100%;height:auto;margin:.35rem 0 0}.cover path{fill:none;stroke:var(--line);stroke-width:5;stroke-dasharray:5 2}
@media (prefers-color-scheme:dark){.cover path{stroke:rgba(255,255,255,.18)}}.cover .on{stroke:var(--accent)}.cover.all .on{stroke:var(--good)}.cover.all small{color:var(--good);font-weight:600}`;

// Fills this feature's part of the crew page's slots (src/crewshtml.js). data is what crewPage gave.
export async function cardSlots(db, { crew, decks }, slots) {
  await oldMisses(db, crew.id).run();
  const have = new Map(((await db.prepare('SELECT deck, group_concat(card, \' \') AS cards FROM crew_cover WHERE crew = ? GROUP BY deck').bind(crew.id).all()).results || []).map((r) => [r.deck, new Set(r.cards.split(' '))]));
  slots.under ||= {};
  const put = (d, on) => { slots.under[d.id] = (slots.under[d.id] || '') + coverHtml(d.n, on); };
  // Only a deck that is partly covered needs its cards read, to know which squares to fill.
  const part = new Map();
  for (const d of decks) { const k = have.get(d.id)?.size || 0; if (!k) put(d, () => false); else if (k >= d.n) put(d, () => true); else part.set(d.id, d); }
  await eachDeck(db, crew.id, [...part.keys()], (d) => { const on = d.cards.map((c) => have.get(d.id).has(cardKey(c))); put({ id: d.id, n: on.length }, (i) => on[i]); });
  if ((await toughRows(db, crew.id)).length) slots.acts = `${slots.acts || ''}<a class="ghost" href="/crews/${esc(crew.id)}/tough">tough for this crew</a>`;
  slots.css = (slots.css || '') + CSS;
}
