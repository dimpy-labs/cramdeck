// Study progress kept with the student's Cramdeck account (Ethan, 2026-11-19: "We could do a login with dimpy?", "Lets
// make that happen"). The login is the study page link Dimpy texts ("study"): a set opened from it carries that page's token,
// and the set page sends its progress here and takes back the newest, so a second phone or a laptop picks up where they
// left off. A link shared with a friend has no token, and the friend's progress stays in their own browser.
// Dimpy asks for it too, over the service binding: what is due, what is known, when they last studied, for the prompt
// and one "cards due" text a day.
import { getState, setState } from './state.js';
import { listPages, getPage, ownLink, putPage, cleanCards } from './cards.js';
import { replay, LOGN } from './fsrs.js';

const DAY = 86400000;
// FSRS-6's forgetting curve with its default decay (src/cards.js has the scheduler): recall of one card on a day.
const DECAY = 0.1542, F = 0.9 ** (-1 / DECAY) - 1;
const recall = (c, day) => (c && c.s ? (1 + (F * Math.max(0, (day - (c.last || day)) / DAY)) / c.s) ** -DECAY : 0);
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

// Card by card, the newer review wins (by its time); a star set on either side stays unless the newer side cleared it.
// Each card carries its last 12 reviews as [time, rating, k, cap] (src/fsrs.js replay). A rating of 0 marks a review
// that was undone: a state whose last review was undone can never win, so no device brings it back. When the newer
// side never saw the older side's last review (two devices graded from the same state), or saw it but not an earlier
// review in the older side's log (it graded twice before taking the merged answer), the newer side's later reviews
// are replayed on top of the older state, so both count. Times more than 5 minutes past `now` (the server's clock)
// are set to `now`, and `due` moves back by the same amount. No replay when the incoming state was from such a clock
// (each send would count its review again), nor when the newer log is full and starts after the older review.
// Two reviews of one card at the same millisecond: an undo mark beats a rating; otherwise the review already on the
// account stays, in the state and in the log.
const cleanLog = (l, fix) => (Array.isArray(l) ? l : []).filter((e) => Array.isArray(e) && num(e[0]) > 0 && [0, 1, 2, 3, 4].includes(e[1])).map(([t, g, k, cap]) =>
  (g && (k === 0 || k === 1) ? (Number.isInteger(cap) && cap > 0 && cap <= 36500 ? [fix(num(t)), g, k, cap] : [fix(num(t)), g, k]) : [fix(num(t)), g]));
function mergeLog(a, b, fix) {
  const m = new Map();
  for (const e of [...cleanLog(a, fix), ...cleanLog(b, fix)]) { const h = m.get(e[0]); if (!h || (e[1] === 0 && h[1] !== 0)) m.set(e[0], e); }
  return [...m.values()].sort((p, q) => p[0] - q[0]).slice(-LOGN);
}
export function mergeProgress(a = {}, b = {}, now = Infinity) {
  const fix = (t) => (t > now + 300000 ? now : t), out = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (!/^\d{1,4}$/.test(k)) continue;
    const x = a?.[k] || {}, y0 = b?.[k] || {}, off = num(y0.last) - fix(num(y0.last));
    const y = y0.last != null ? { ...y0, last: num(y0.last) - off, ...(off && y0.due != null ? { due: num(y0.due) - off } : {}) } : y0;
    const log = mergeLog(x.log, y.log, fix), gone = new Set(log.filter((e) => e[1] === 0).map((e) => e[0]));
    const live = (c) => (gone.has(num(c.last)) ? {} : c), p = live(x), q = live(y);
    let newer = num(q.last) > num(p.last) ? q : num(p.last) > num(q.last) ? p : { ...q, ...p, ...('star' in q ? { star: q.star } : {}) };
    const older = newer === q ? p : newer === p ? q : null, from = num(older?.last), nl = cleanLog((newer === q ? y : x).log, fix);
    const ol = cleanLog((newer === q ? x : y).log, fix), missed = ol.some((e) => e[1] > 0 && !gone.has(e[0]) && e[0] < from && (nl.length < LOGN || e[0] > nl[0][0]) && !nl.some((n) => n[0] === e[0]));
    if (from && !(num(y0.last) > now + 300000) && (missed || !nl.some((e) => e[0] === from)) && !(nl.length >= LOGN && nl[0][0] > from)) {
      const later = log.filter((e) => e[0] > from && e[1] > 0);
      if (later.length && later.every((e) => e.length > 2) && later.at(-1)[0] === num(newer.last)) newer = { ...later.reduce(replay, older), star: newer.star };
    }
    const c = {};
    for (const f of ['s', 'd', 'last', 'ivl', 'due']) if (newer[f] != null) c[f] = num(newer[f]);
    if ([1, 2, 3, 4].includes(newer.g)) c.g = newer.g;
    if (newer.st === 1 || newer.st === 3) { c.st = newer.st; c.step = newer.step === 1 ? 1 : 0; }
    if (Number.isInteger(newer.lapses) && newer.lapses > 0) c.lapses = Math.min(newer.lapses, 9999);
    if (newer.star != null ? newer.star : (x.star || y.star)) c.star = true;
    if (log.length) c.log = log;
    out[k] = c;
  }
  return out;
}

// The set page's sync: their progress in, the merged progress (and the exam date) out. `id` is the set.
// A set's exam plan (study days, crunch mode, daily goal, a dismissed catch-up) and the mode used last, so they follow
// the student to another device (Ethan, 2026-11-24: "have it follow them, make it on the account"). The newer plan wins.
const MODES = ['flip', 'learn', 'match', 'fall', 'board', 'test'];
export function cleanPlan(p) {
  if (!p || typeof p !== 'object') return null;
  const out = { at: num(p.at) };
  if (Array.isArray(p.days) && p.days.length === 7) out.days = p.days.map((d) => (d === 0 ? 0 : 1));
  if (p.final === false) out.final = false;
  if (Number.isInteger(p.goal) && p.goal > 0 && p.goal < 10000) out.goal = p.goal;
  if (/^\d{4}-\d\d-\d\d$/.test(p.snooze || '')) out.snooze = p.snooze;
  return out;
}
// "reset progress" sends its time: reviews from before it are dropped on every side (stars stay), so a reset sticks and
// another device can't bring the old progress back.
const since = (cards, t) => (t ? Object.fromEntries(Object.entries(cards || {}).map(([k, c]) => [k, num(c?.last) >= t ? c : c?.star ? { star: true } : {}])) : cards);
// `rv`: whether review is on in flashcards for this set, so it follows them too.
export async function syncProgress(env, id, prog, exam, plan, mode, reset, rv) {
  if (!(await getPage(env, 'cards', id))) return null;
  const key = `prog:${id}`;
  let was = {};
  try { was = JSON.parse((await getState(env, key)) || '{}'); } catch { was = {}; }
  const cut = Math.max(num(was.reset), Math.min(num(reset), Date.now()));
  const merged = mergeProgress(since(was.cards, cut), since(prog && typeof prog === 'object' ? prog : {}, cut), Date.now());
  const date = /^\d{4}-\d\d-\d\d$/.test(exam || '') ? exam : exam === '' ? null : was.exam || null;
  const at = Object.values(merged).reduce((m, c) => Math.max(m, c.last || 0), was.at || 0);
  // A device that has not heard about the days off yet sends a newer plan without any: that is not turning them back on.
  const p = cleanPlan(plan), keep = p && p.at >= num(was.plan?.at) ? { ...(was.plan?.days ? { days: was.plan.days } : {}), ...p } : was.plan || null;
  const m = MODES.includes(mode) ? mode : was.mode || null;
  const on = typeof rv === 'boolean' ? rv : typeof was.rv === 'boolean' ? was.rv : null;
  await setState(env, key, JSON.stringify({ cards: merged, exam: date, at, ...(cut ? { reset: cut } : {}), ...(keep ? { plan: keep } : {}), ...(m ? { mode: m } : {}), ...(on !== null ? { rv: on } : {}) }));
  // The hours they studied in (new reviews since the last sync), for the streak on the study home. Hours, not days,
  // so the day is counted in their own time zone when the page is drawn. The last 1000 kept.
  const fresh = Object.values(merged).map((c) => c.last || 0).filter((t) => t > (was.at || 0) && t <= Date.now() + DAY);
  if (fresh.length) {
    let hours = [];
    try { hours = JSON.parse((await getState(env, 'study_hours')) || '[]'); } catch { hours = []; }
    hours = [...new Set([...hours, ...fresh.map((t) => Math.floor(t / 3600000))])].filter(Number.isInteger).sort((a, b) => a - b).slice(-1000);
    await setState(env, 'study_hours', JSON.stringify(hours));
  }
  return { cards: merged, exam: date, plan: keep, mode: m, ...(on !== null ? { rv: on } : {}) };
}

// A community deck studied in the browser before signing in (12 hex, sent by the sets page), or a share-link deck the
// viewer chose to save with "save to my sets" (24 hex), added to the account: `src` is the browser's deck id. Its target is the account's own set with
// that id (the owner studied their own share link), else the set made from it before, else a new set kept with `src`.
// So sending the same deck again lands on the same set, and the sync merge (log union, replay, undo marks, the 5 minute
// rule) does the rest. Cards only on the server are never touched. With 40 sets a new one is refused ('full'): putPage
// would delete the oldest to make room.
export async function mergeGuest(env, b) {
  const src = String(b.src || '');
  if (!/^([0-9a-f]{12}|[0-9a-f]{24})$/.test(src)) return { ok: false, why: 'bad' };
  const cards = cleanCards(b.cards), list = await listPages(env, 'cards');
  let id = (list.find((p) => p.id === src) || list.find((p) => p.src === src))?.id;
  const added = !id;
  if (!id) {
    if (!cards.length) return { ok: false, why: 'bad' };
    if (list.length >= 40) return { ok: false, why: 'full' };
    id = await putPage(env, 'cards', { title: String(b.title || '').trim().slice(0, 80) || 'Flashcards', cards, src });
  }
  const have = (await getPage(env, 'cards', id))?.cards || [], prog = b.prog && typeof b.prog === 'object' ? b.prog : {};
  await syncProgress(env, id, cards.length ? remapCards(prog, cards, have) : prog, b.exam, b.plan);
  return { ok: true, id, added };
}

export const okTz =(t) => { try { return typeof t === 'string' && t.length < 64 && Boolean(new Intl.DateTimeFormat('en', { timeZone: t })); } catch { return false; } };
// Settings for the whole account: how the sets page sorts, and whether the streak is hidden.
export async function getPrefs(env) {
  try { return JSON.parse((await getState(env, 'prefs')) || '{}'); } catch { return {}; }
}
export async function setPrefs(env, b) {
  const p = await getPrefs(env);
  if (['due', 'new', 'name'].includes(b?.sort)) p.sort = b.sort;
  if (typeof b?.streakOff === 'boolean') p.streakOff = b.streakOff;
  if (okTz(b?.tz)) p.tz = b.tz; // the browser's time zone, for a Google account (Dimpy knows a Dimpy member's)
  await setState(env, 'prefs', JSON.stringify(p));
  return p;
}

const prevDay = (d) => new Date(Date.parse(`${d}T12:00:00Z`) - DAY).toISOString().slice(0, 10);
// The study day is the calendar day on their own wall clock, starting at midnight (Ethan, 2026-11-24), so a clock
// change never splits or doubles a day.
export const studyDay = (t, tz) => new Date(t).toLocaleDateString('en-CA', { timeZone: tz });
// The streak (Ethan, 2026-11-24: "Build all 5", idea 5 of the study site teardown): days in a row with any studying,
// counted in their time zone. Not studying yet today never breaks it. One missed day is covered by a free freeze, and
// the freeze comes back after 7 more days studied. Returns { n, today, froze, week } (week: the last 7 days, oldest first).
export async function studyStreak(env, tz, now = Date.now()) {
  let hours = [];
  try { hours = JSON.parse((await getState(env, 'study_hours')) || '[]'); } catch { hours = []; }
  return streakOf(new Set(hours.map((h) => studyDay(h * 3600000, tz))), studyDay(now, tz));
}
export function streakOf(days, today) {
  let d = days.has(today) ? today : prevDay(today), n = 0, freeze = 1, since = 0, froze = false;
  for (let k = 0; k < 1000; k++, d = prevDay(d)) {
    if (days.has(d)) { n++; since++; if (since >= 7) freeze = 1; }
    else if (freeze && days.has(prevDay(d))) { freeze = 0; since = 0; froze = true; }
    else break;
  }
  const week = [];
  for (let k = 6, w = today; k >= 0; k--) { week.unshift(days.has(w)); w = prevDay(w); }
  return { n, today: days.has(today), froze: n > 0 && froze, week };
}

// The next day cards come back (their date) and how many come back that day.
const nextOf = (dues, dayOf) => { if (!dues.length) return {}; const next = dayOf(Math.min(...dues)); return { next, nextN: dues.filter((t) => dayOf(t) === next).length }; };
// Each set as Dimpy sees it: cards, known (FSRS stability of 2 days or more), due now, and the last day studied.
export async function studyStats(env, now = Date.now(), tz = 'America/New_York') {
  const dayOf = (t) => studyDay(t, tz);
  const out = [];
  for (const p of (await listPages(env, 'cards')).slice(0, 20)) {
    const d = await getPage(env, 'cards', p.id);
    let pr = {};
    try { pr = JSON.parse((await getState(env, `prog:${p.id}`)) || '{}'); } catch { pr = {}; }
    const cards = d?.cards || [], c = pr.cards || {};
    const st = cards.map((_, n) => c[n]), seen = st.filter(Boolean);
    const exam = pr.exam || d?.exam || null;
    // The same readiness as the set page: predicted recall on exam day, averaged, never studied as 0.
    const day = exam ? Date.parse(`${exam}T13:00:00Z`) : 0;
    const ready = exam ? Math.round(100 * cards.reduce((a, _, n) => a + recall(c[n], day), 0) / Math.max(1, cards.length)) : null;
    // `due` counts never-studied cards too, and stays so: studyLine and studyNudge read it and Dimpy sees their words.
    // The sets page shows `dueNow` (studied cards due by now, the set page's own count) and `newN` (never studied).
    out.push({ id: p.id, title: p.title, cards: cards.length, known: seen.filter((x) => x.s >= 2).length,
      due: cards.length - seen.length + seen.filter((x) => !x.due || x.due <= now).length,
      dueNow: st.filter((x) => x && x.s && x.due <= now).length, newN: st.filter((x) => !(x && x.s)).length, studied: pr.at || null, exam, ready, mode: pr.mode || null, ...nextOf(seen.map((x) => x.due).filter((t) => t > now), dayOf) });
  }
  return out;
}

// One line per set for the prompt: what they have and how it is going.
export async function studyLine(env, now = Date.now()) {
  const s = (await studyStats(env, now)).slice(0, 6);
  if (!s.length) return '';
  const when = (t) => { if (!t) return 'not studied yet'; const days = Math.floor((now - t) / DAY); return days < 1 ? 'studied today' : days === 1 ? 'studied yesterday' : `last studied ${days} days ago`; };
  return `Their study sets (from their study page; numbers are real, never round them up): ${s.map((x) => `"${x.title}" ${x.cards} cards, ${x.known} known, ${x.due} due, ${when(x.studied)}${x.exam ? `, exam ${x.exam}, about ${x.ready}% ready (an estimate, never a grade)` : ''}`).join('; ')}.`;
}

// The daily "cards due" text: one a day at most, in the afternoon, for a set they have studied in the last 14 days
// (so a set they dropped never nags), with 5 or more cards due and not studied today. Fixed wording, the real link.
export async function studyNudge(env, now = Date.now()) {
  const hour = Number(new Date(now).toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: env.TIMEZONE || 'America/New_York' }));
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: env.TIMEZONE || 'America/New_York' });
  // A text Dimpy starts on its own: Dimpy asks only when check-ins are on (Dimpy privacy policy section 9), and sends it.
  if (hour < 15 || hour >= 20 || (await getState(env, 'study_nudge_day')) === today) return null;
  // The day before an exam: how ready they are and the link, once, for a set they have studied at all.
  const tomorrow = new Date(now + DAY).toLocaleDateString('en-CA', { timeZone: env.TIMEZONE || 'America/New_York' });
  const eve = (await studyStats(env, now)).find((x) => x.exam === tomorrow && x.studied);
  if (eve && (await getState(env, `study_eve:${eve.id}`)) !== tomorrow) {
    await setState(env, `study_eve:${eve.id}`, tomorrow);
    await setState(env, 'study_nudge_day', today);
    return `${eve.title.toLowerCase()} is tomorrow and you're about ${eve.ready}% ready. 15 minutes on your weakest cards tonight is the best move, then sleep\n\n${await ownLink(env, eve.id)}`;
  }
  const pick = (await studyStats(env, now)).filter((x) => x.studied && now - x.studied < 14 * DAY && new Date(x.studied).toLocaleDateString('en-CA', { timeZone: env.TIMEZONE || 'America/New_York' }) !== today && x.due >= 5).sort((a, b) => b.due - a.due)[0];
  if (!pick) return null;
  await setState(env, 'study_nudge_day', today);
  const mins = Math.max(2, Math.round(pick.due / 3));
  return `${pick.due} cards due in ${pick.title.toLowerCase()} today, about ${mins} minutes\n\n${await ownLink(env, pick.id)}`;
}

// Progress is kept by card position. When an edit adds, removes or reorders cards, each card's progress follows its
// term (the first unused card with the same term), and progress for removed cards is dropped.
export function remapCards(prog, oldCards, newCards) {
  const free = new Map();
  (oldCards || []).forEach((c, k) => free.set(c.front, [...(free.get(c.front) || []), k]));
  const out = {};
  (newCards || []).forEach((c, k) => { const o = free.get(c.front)?.shift(); if (o != null && prog?.[o]) out[k] = prog[o]; });
  return out;
}
export async function remapProgress(env, id, oldCards, newCards) {
  const key = `prog:${id}`;
  let was;
  try { was = JSON.parse((await getState(env, key)) || 'null'); } catch { was = null; }
  if (was?.cards) await setState(env, key, JSON.stringify({ ...was, cards: remapCards(was.cards, oldCards, newCards) }));
}
