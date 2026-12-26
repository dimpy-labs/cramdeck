// Study sets. Each lives in the student's own Cramdeck account (src/account.js) and is shown at a long random link,
// never listed or indexed, with no name or number on it. A set's own link opens only for its owner (Ethan, 2026-11-19:
// "Yes, owner only"), and others get in through a share link. Deleting it, or the account, kills the link.
import { hmac, sameText } from './crypto.js';
import { getState, setState } from './state.js';
import { withMath, renderMath } from './math.js';
import { VENDOR } from './vendor.js';
import { band, tabs, foot, FOOT_CSS, FRAME_CSS, FRAME_JS, SHARE_JS, PFP_CSS, ogPic } from './frame.js';
import { FSRS_JS } from './fsrs.js';
import { GAMES_CSS, GAMES_JS } from './games.js';
import { deckRows } from './crew-cards.js';

// "<uid>.<id>.<sig>": the same shape as the calendar feed link (src/ics.js), signed per kind of page.
export const pageLink = async (env, uid, kind, id) => `${env.PUBLIC_URL}/${kind}/${uid}.${id}.${(await hmac(env.STATE_KEY, `page:${kind}:${uid}:${id}`)).slice(0, 32)}`;
export async function readPageLink(env, kind, token) {
  const m = /^([\w-]{1,64})\.([0-9a-f]{24})\.([0-9a-f]{32})$/.exec(String(token || ''));
  return m && env.STATE_KEY && sameText(m[3], (await hmac(env.STATE_KEY, `page:${kind}:${m[1]}:${m[2]}`)).slice(0, 32)) ? { uid: m[1], id: m[2] } : null;
}
// The owner's link to their set: the set link plus their study page token, which the page then keeps in a cookie. For
// texts only. The server swaps it for the cookie and a clean address.
export const ownLink = async (env, id) => {
  const u = env.STUDY_LINK ? new URL(await env.STUDY_LINK()).searchParams.get('u') : null;
  return `${await pageLink(env, env.USER_ID, 'cards', id)}${u ? `?o=${encodeURIComponent(u)}` : ''}`;
};
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Share links (Ethan, 2026-11-19: "add the option to share study sets as well? We can adjust how long the link stays
// alive"): "<uid>.<id>.<sh>.<until>.<sig>", until in ms or 0 for no end. The signature covers the end date, so it can't
// be stretched; the record in `shares` is what "stop sharing" deletes, and the link dies with it or with the set.
export const SHARE_DAYS = [1, 7, 30, 0];
export const SHARE_DEFAULT_DAYS = 30; // when the student picks no length
export const shareLink = async (env, uid, id, sh, until) => `${env.PUBLIC_URL}/cards/${uid}.${id}.${sh}.${until}.${(await hmac(env.STATE_KEY, `share:${uid}:${id}:${sh}:${until}`)).slice(0, 32)}`;
// The address to send for one record in `shares`: the short one when it has a code.
export const shareUrl = async (env, s) => s.code ? `${env.PUBLIC_URL}/s/${s.code}` : shareLink(env, env.USER_ID, s.id, s.sh, s.until);
export async function readShareLink(env, token, now = Date.now()) {
  const m = /^([\w-]{1,64})\.([0-9a-f]{24})\.([0-9a-f]{8})\.(\d{1,14})\.([0-9a-f]{32})$/.exec(String(token || ''));
  if (!m || !env.STATE_KEY || !sameText(m[5], (await hmac(env.STATE_KEY, `share:${m[1]}:${m[2]}:${m[3]}:${m[4]}`)).slice(0, 32))) return null;
  const until = Number(m[4]);
  return until && until < now ? null : { uid: m[1], id: m[2], sh: m[3], until };
}
// The short addresses (Ethan, 2026-12-15, of a long set link: "why does this have such a ... long thing", "also wit da
// share llink as well"). The owner's own set: /set/<first 8 of its id>, which opens only with their sign-in. A share
// link: /s/<10 letters and digits>, looked up in the shared index; the record in `shares` still decides whether it
// works. The long links made before keep working.
export const setLink = (env, id) => `${env.PUBLIC_URL}/set/${id.slice(0, 8)}`;
const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const shortCode = (n = 10) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => CODE_ABC[b % CODE_ABC.length]).join('');
export async function readShortLink(db, code, now = Date.now()) {
  const r = db ? await db.prepare('SELECT owner, set_id, sh, until FROM share_links WHERE code = ?').bind(code).first() : null;
  return r && !(r.until && r.until < now) ? { uid: r.owner, id: r.set_id, sh: r.sh, until: r.until } : null;
}
// How many times a share link was opened, and its set saved from it: totals on the link's row, nothing about who. what:
// 'open' or 'save'. It never throws, so a database without the columns (index.sql) only goes uncounted. table: another
// table with code, opens and saves columns, named in our own code only.
export async function countShare(db, code, what, table = 'share_links') {
  const col = { open: 'opens', save: 'saves' }[what];
  if (!db || !col) return;
  try { await db.prepare(`UPDATE ${table} SET ${col} = ${col} + 1 WHERE code = ?`).bind(code).run(); } catch { console.error('share count failed'); }
}
// An owner's totals by share id (sh), for their list on /me. None if the columns or the database are not there.
export async function shareCounts(db, owner) {
  try { return Object.fromEntries((await db.prepare('SELECT sh, opens, saves FROM share_links WHERE owner = ?').bind(owner).all()).results.map((r) => [r.sh, r])); } catch { return {}; }
}
// Link preview fetchers and bots by their User-Agent, and requests with none: not a person opening the link. (Cubot is
// a phone maker.)
export const isBot = (ua) => !ua || /(?<!cu)bot|crawl|spider|preview|externalhit|meta-external|whatsapp|headless|curl|wget|python/i.test(ua);
async function forgetShort(env, shares) {
  for (const s of shares) if (s.code) await env.INDEX?.prepare('DELETE FROM share_links WHERE code = ?').bind(s.code).run();
}
// The live ones only (expired ones are dropped on read).
export async function listShares(env, now = Date.now()) {
  try { const l = JSON.parse((await getState(env, 'shares')) || '[]'); return Array.isArray(l) ? l.filter((s) => !s.until || s.until > now) : []; } catch { return []; }
}
export async function addShare(env, id, days, now = Date.now()) {
  if (!(await getPage(env, 'cards', id))) return null;
  const d = SHARE_DAYS.includes(Number(days)) ? Number(days) : SHARE_DEFAULT_DAYS;
  // Sharing again gives the live link of the same length, not one more, while at least half its time is left.
  const live = (await listShares(env, now)).find((x) => x.id === id && (d ? x.until - x.at === d * 86400000 && x.until - now >= d * 43200000 : !x.until));
  if (live) return live;
  const s = { sh: [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join(''), id, until: d ? now + d * 86400000 : 0, at: now };
  // No index, or it failed: the share still works through its long link.
  if (env.INDEX) {
    try {
      const code = shortCode();
      await env.INDEX.prepare('DELETE FROM share_links WHERE until != 0 AND until < ?').bind(now).run();
      await env.INDEX.prepare('INSERT INTO share_links (code, owner, set_id, sh, until) VALUES (?, ?, ?, ?, ?)').bind(code, env.USER_ID, id, s.sh, s.until).run();
      s.code = code;
    } catch { console.error('short link failed'); }
  }
  const all = [s, ...(await listShares(env, now))];
  await forgetShort(env, all.slice(50));
  await setState(env, 'shares', JSON.stringify(all.slice(0, 50)));
  return s;
}
export async function dropShare(env, pick) {
  const all = await listShares(env);
  await forgetShort(env, all.filter(pick));
  await setState(env, 'shares', JSON.stringify(all.filter((s) => !pick(s))));
}

// Kept per kind: `<kind>:<id>` holds the thing, `<kind>s` the list (newest first, 40 at most; older ones are dropped
// with their links).
export async function listPages(env, kind) {
  try { const l = JSON.parse((await getState(env, `${kind}s`)) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
}
export async function getPage(env, kind, id) {
  try { return JSON.parse((await getState(env, `${kind}:${id}`)) || 'null'); } catch { return null; }
}
// A set's copies in crews, with what those crews had covered and missed in them (src/crew-cards.js).
const dropCopies = (env, id) => env.INDEX?.batch([...deckRows(env.INDEX, 'owner = ? AND set_id = ?', env.USER_ID, id), env.INDEX.prepare('DELETE FROM crew_decks WHERE owner = ? AND set_id = ?').bind(env.USER_ID, id)]);
export async function putPage(env, kind, data, id = newId()) {
  await setState(env, `${kind}:${id}`, JSON.stringify(data));
  const l = (await listPages(env, kind)).filter((p) => p.id !== id);
  const keep = [{ id, title: data.title, at: new Date().toISOString().slice(0, 10), ...(data.src ? { src: data.src } : {}) }, ...l];
  for (const p of keep.slice(40)) {
    await env.DB.prepare('DELETE FROM state WHERE key IN (?, ?)').bind(`${kind}:${p.id}`, `prog:${p.id}`).run();
    if (kind === 'cards') await env.INDEX?.prepare('DELETE FROM library WHERE owner = ? AND set_id = ?').bind(env.USER_ID, p.id).run();
    if (kind === 'cards') await dropCopies(env, p.id);
  }
  await setState(env, `${kind}s`, JSON.stringify(keep.slice(0, 40)));
  return id;
}
export async function dropPage(env, kind, id) {
  // A set's synced progress (src/studysync.js) and its share links go with it.
  await env.DB.prepare('DELETE FROM state WHERE key IN (?, ?)').bind(`${kind}:${id}`, `prog:${id}`).run();
  if (kind === 'cards') await dropShare(env, (s) => s.id === id);
  // Published to the community (src/library.js): it comes down with the set.
  if (kind === 'cards' && env.INDEX) {
    await env.INDEX.prepare('DELETE FROM library WHERE owner = ? AND set_id = ?').bind(env.USER_ID, id).run();
    await dropCopies(env, id);
    await env.INDEX.batch([env.INDEX.prepare('DELETE FROM library_saves WHERE id NOT IN (SELECT id FROM library)'), env.INDEX.prepare('DELETE FROM library_reports WHERE id NOT IN (SELECT id FROM library)')]);
  }
  await setState(env, `${kind}s`, JSON.stringify((await listPages(env, kind)).filter((p) => p.id !== id)));
}
// "my bio cards" -> the newest one whose title has all those words.
export async function findPage(env, kind, ref) {
  const words = String(ref || '').toLowerCase().replace(/\b(my|the|flash ?cards?|cards?|set|deck|playlist)\b/g, ' ').split(/\W+/).filter(Boolean);
  const l = await listPages(env, kind);
  return l.find((p) => p.id === ref) || (words.length ? l.find((p) => words.every((w) => p.title.toLowerCase().includes(w))) : l[0]) || null;
}

// A set Dimpy makes or adds to when they ask in a text (Dimpy's flashcards tool, over the service binding).
// a = { title, cards: [{ front, back }], update (an earlier set's title, to add cards to it), tainted }. Dimpy writes
// what its AI is told; this only stores and answers what happened:
// { ok, why: 'no_cards'|'no_match'|'tainted', title, n (cards in all), added, update (true when added to one), url, sets }.
// A card may belong to a chapter (Ethan, 2026-12-15: "chapters within a set of flashcards"): a name kept on the card,
// so it goes wherever the card is copied. A set has chapters when its cards name them.
export const copyCard = (c) => ({ front: c.front, back: c.back, ...(c.chapter ? { chapter: c.chapter } : {}) });
const cleanCard = (c) => copyCard({ front: String(c?.front || '').trim().slice(0, 300), back: String(c?.back || '').trim().slice(0, 600), chapter: String(c?.chapter || '').replace(/\s+/g, ' ').trim().slice(0, 60) });
// cleanCards: cards from a browser (a guest deck merged on sign-in, src/studysync.js mergeGuest), cleaned the same way.
export const cleanCards = (l) => (Array.isArray(l) ? l : []).map(cleanCard).filter((c) => c.front && c.back).slice(0, 300);
export async function storeCards(env, a) {
  const cards = (Array.isArray(a.cards) ? a.cards : []).map(cleanCard).filter((c) => c.front && c.back);
  if (!cards.length) return { ok: false, why: 'no_cards' };
  const old = a.update ? await findPage(env, 'cards', a.update) : null;
  if (a.update && !old) return { ok: false, why: 'no_match', sets: (await listPages(env, 'cards')).slice(0, 8).map((p) => p.title) };
  if (old && a.tainted) return { ok: false, why: 'tainted' };
  const was = old ? await getPage(env, 'cards', old.id) : null;
  const title = (old ? was?.title : String(a.title || '').trim().slice(0, 80)) || 'Flashcards';
  const all = [...(was?.cards || []), ...cards].slice(0, 300);
  // Everything else on the set (its exam date) stays. A new set is marked as Dimpy's, so its page says "made by dimpy";
  // one the student typed or saved a copy of says nothing.
  const id = await putPage(env, 'cards', { ...(old ? {} : { by: 'dimpy' }), ...was, title, cards: all }, old?.id);
  return { ok: true, id, title, n: all.length, added: cards.length, update: Boolean(old), url: await ownLink(env, id) };
}

// The cards as Quizlet, Knowt and Anki paste them: one card a line, front, a Tab, back.
export const pasteText = (cards) => cards.map((c) => `${c.front.replace(/[\t\n]+/g, ' ')}\t${c.back.replace(/[\t\n]+/g, ' ')}`).join('\n');

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Data for the page's script: JSON with every < escaped, so nothing in a card can close the script tag.
const data = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// The look of Dimpy's own pages, light and dark (Ethan, 2026-11-19: "add a dark mode to everything"): the phone's own
// setting picks, nothing to switch. The orange band stays Dimpy's in both.
export const PAGE_CSS = `@font-face{font-family:Fraunces;src:url(/fonts/Fraunces.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:Instrument;src:url(/fonts/InstrumentSans.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{color-scheme:light dark;--top:#FF5A36;--paper:#FBF9F4;--ink:#161616;--ink2:#3a3936;--muted:#6f6c65;--muted2:#6f6c65;--soft:#F1EDE3;--card:#fff;--line:#ece7db;--line2:#8a857a;--accent:#C2410C;--btn:#161616;--btn-ink:#FBF9F4;--shadow:rgba(22,22,22,.45);
--bad:#a82f16;--bad-bg:#FFE3DB;--good:#1d6b3a;--good-bg:#DDF2E3}
@media (prefers-color-scheme:dark){:root{--top:#E2502F;--paper:#151514;--ink:#F1EFE9;--ink2:#D6D2C9;--muted:#A39F97;--muted2:#A39F97;--soft:#232321;--card:#1F1F1D;--line:rgba(255,255,255,.1);--line2:rgba(255,255,255,.4);--accent:#F29A3E;--btn:#F1EFE9;--btn-ink:#161616;--shadow:rgba(0,0,0,.6);
--bad:#FF8A6E;--bad-bg:rgba(255,90,54,.16);--good:#7FD49A;--good-bg:rgba(52,168,83,.18)}}
*{box-sizing:border-box}html,body{margin:0}
body{background:var(--top);color:var(--ink);font-family:Instrument,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column}
.top{padding:max(1.6rem,env(safe-area-inset-top)) 1.5rem 3.4rem;color:#FBF9F4}
.top h1{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2rem;line-height:1.05;letter-spacing:-.03em;margin:0;max-width:26rem;margin:0 auto}
.top p{margin:.4rem auto 0;max-width:26rem;opacity:.85}
.sheet{flex:1;background:var(--paper);border-radius:2rem 2rem 0 0;margin-top:-2rem;padding:1.6rem 1.25rem max(1.6rem,env(safe-area-inset-bottom))}
.in{max-width:26rem;margin:0 auto}
button{font:inherit;cursor:pointer;color:inherit}
a{color:inherit}
.fine{font-size:.8125rem;color:var(--muted2);margin:1.3rem 0 0;line-height:1.45}
[hidden]{display:none!important}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

// The flashcard page (Ethan, 2026-11-19: "take some inspo from knowt, and quizlet", "make the flashcards page better",
// "research all learn modes"). Built from what Quizlet, Knowt, Gizmo and Brainscape show publicly and from MIT-licensed
// open-source code (ts-fsrs, akinume/Learn). Four modes:
// - flashcards: tap or space to flip, swipe or arrow keys for "know it" and "still learning", a round summary.
//   Its review chip (or R) shows the due cards, then new ones, one at a time: show the answer, then again, hard, good or
//   easy (1 to 4), each with when it comes back. A new card takes steps of 1 and 10 minutes, a forgotten one 10 minutes.
// - learn: rounds of 7, missed cards first. Each card: pick its definition out of four, then see the definition and
//   type the term (the other way round with "answer with: term"). When what they would type is a formula, a question or
//   a sentence (sayIt), the second step is the question alone, show answer, then "still learning" or "know it", which
//   count as a typed miss and a typed right answer. A miss moves it down a step
//   and back 2 to 5 cards later; after a typed miss, typing it once unlocks continue; "i was right" overrides.
// - match: up to 6 pairs on a grid against the clock, a wrong pair adds a second.
// - play: match, falling cards and clear the board. The last two and the picker are in src/games.js.
// - test: up to 20 questions mixing multiple choice, true or false and typed, graded on submit, then "retake the ones
//   you missed" (Quizlet's and Knowt's practice test).
// A typed miss shows their answer over the right one letter by letter (Anki's comparison). Learn rounds put cards picked
// right ahead of new ones, so the very next round types them (Ethan, 2026-12-16). An exam date (theirs, or exam mode's) keeps every
// review before the exam and shows how many cards a day get them ready (Knowt's pacing).
// All: answer with the term or the definition, shuffle, stars and a starred-only round, long text shrinks to fit.
// Spaced review is FSRS-6, the scheduler Anki uses, with its default weights and 90% target recall: "know it" or a card
// mastered in learn rates Good, a miss rates Again, one rating per card per learn session. Kept in this browser only,
// so a friend's progress never mixes with theirs. A card is "known" once FSRS expects it to stick for 2 days or more (stability, not the exam-capped next review).
// The owner's publish option and visibility (Ethan: "when you click on the cards, like a publish option, and when its
// published, a like visbiloty tab"): a chip in the study options row and its panel under it. src/library.js publishes.
const visChip = (raw) => raw.own ? `<button class="chip vchip${raw.own.pub ? ' pub' : ''}" type="button" id="visChip" aria-expanded="false" aria-controls="visPanel">${raw.own.pub ? (raw.own.pub.hidden ? 'hidden from cramdeck community' : 'public in cramdeck community') : 'private'}</button>` : '';
const visPanel = (raw) => {
  if (!raw.own) return '';
  const o = raw.own, p = o.pub, f = (act, body) => `<form method="post" action="/study"><input type="hidden" name="u" value="${esc(o.u)}"><input type="hidden" name="act" value="${act}"><input type="hidden" name="v" value="${esc(o.id)}"><input type="hidden" name="back" value="${esc(o.back)}">${body}</form>`;
  return `<div class="visp" id="visPanel" hidden>${p
    ? `<b>${p.hidden ? 'hidden after reports' : 'public in the cramdeck community'}</b><p>${p.hidden ? "three students reported it, so it's hidden until we look at it." : [p.subject && `listed under ${esc(p.subject.toLowerCase())}`, p.saves ? `saved ${p.saves}×` : 'any student can find it, study it and save a copy'].filter(Boolean).join(' · ')}</p>
${p.hidden ? '' : `<div class="vrow"><a class="b1 sm" href="/community/${esc(p.id)}">view in community</a>${f('unpublish', '<button class="b2 sm">make private</button>')}</div>`}`
    : `<b>only you can see this set</b><p>publishing lets anyone find it, on google too, with your name and picture.</p>
${f('publish', '<div class="vrow"><input type="text" name="subject" maxlength="40" placeholder="class or subject, like bio 101" aria-label="class or subject"><button class="b1 sm">publish</button></div>')}`}</div>`;
};
// A set a visitor made without signing in (raw.device, its id): the server never has its cards. The page comes empty and
// fills itself from this browser (deviceDeck), and signing in moves the set into the account (src/studyhome.js guestUp).
export const DEVICE_JS = `function deviceDeck(id){holdFor('');let d=null;try{d=JSON.parse(localStorage.getItem('dimpy-cards-'+id+'-d'))}catch(e){}
if(!d||!d.cards||!d.cards.length){location.replace('/new?why=lost');throw new Error('this set is not in this browser')}
document.title=d.title+' · flashcards';document.querySelectorAll('[data-title]').forEach((e)=>{e.textContent=d.title});return{title:d.title,cards:d.cards.map((c)=>({front:c.front,back:c.back,chapter:c.chapter})),sid:id}}
const renderMath=${renderMath};
// Math on the cards is drawn here, once KaTeX is in. Until then a card shows it as typed.
async function deviceMath(){if(!D.cards.some((c)=>/[$][^$]+[$]|[\\\\][(]/.test(c.front+' '+c.back)))return;
try{const katex=(await import('${VENDOR}/katex.mjs')).default;await import('${VENDOR}/contrib/mhchem.mjs');const l=document.createElement('link');l.rel='stylesheet';l.href='/katex/katex.min.css';document.head.append(l);
const p=document.createElement('p'),esc=(t)=>{p.textContent=t;return p.innerHTML};for(const c of D.cards){c.fh=renderMath(katex,esc,c.front);c.bh=renderMath(katex,esc,c.back)}
if($('st').hidden)overview();else if(mode==='flip'&&q[i]!=null){put($('front'),ask(q[i]),askH(q[i]));put($('back'),answer(q[i]),answerH(q[i]))}else if(mode==='learn'&&!busy&&!told&&$('typed').hidden)show()}catch(e){console.error(e)}}`;
// What a texted deck link says under the title. raw.origin is set only for a deck anyone with the link can open.
export const deckLine = (n) => `${n} flashcard${n === 1 ? '' : 's'}, free to study, no sign-up`;
// Sharing a browser-kept set (src/guestshare.js). Nothing is sent before a press. dimpy-share-<set id> holds the link's
// code, key and end date beside the set. It stays when the set moves into an account, so the link's own page can still
// stop it from this browser (LINK_JS). A log out clears it.
const GPOST_JS = `const GM={few:'a set needs at least 3 cards to share.',words:'the set name has a word we do not allow. change it, then share.',busy:'too many tries. wait a minute, then try again.',full:'too many sets are shared right now. try again later, or sign up free to share yours.',big:'this set is too big to share.',hidden:'this link was reported and is hidden, so its copy cannot be changed.',gone:'that link has already ended.',off:'sharing is not available right now.',net:'that did not go through. check your connection and try again.'};
async function gsPost(path,body){try{return await(await fetch('/g'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json()}catch(e){return{ok:false,why:'net'}}}`;
const GSHARE_JS = `const GS='dimpy-share-'+D.sid,gsUrl=()=>location.origin+'/g/'+gs.code,gsSay=(t)=>{$('gsMsg').textContent=t},gsSet=()=>({title:D.title,cards:D.cards.map((c)=>({front:c.front,back:c.back,chapter:c.chapter}))});let gs=null;
const gsSheet=Boolean(navigator.share)&&matchMedia('(pointer:coarse)').matches;async function gsSend(url,text){if(gsSheet)try{return await navigator.share({text,url})}catch(e){if(e.name==='AbortError')return}try{await navigator.clipboard.writeText(url);gsSay('link copied.')}catch(e){$('gsUrl').select();gsSay('copy the link above.')}}
function gsDraw(){try{gs=JSON.parse(localStorage.getItem(GS));if(gs&&!(gs.until>Date.now())){localStorage.removeItem(GS);gs=null}}catch(e){gs=null}
$('gsNew').hidden=$('devOnly').hidden=Boolean(gs);$('gsHas').hidden=$('devShared').hidden=$('delShared').hidden=!gs;if(!gs)return;
$('gsUrl').value=gsUrl();document.querySelectorAll('[data-until]').forEach((e)=>{e.textContent=new Date(gs.until).toLocaleDateString([],{month:'long',day:'numeric'}).toLowerCase()})}
async function gsDo(b,fn){if(b.disabled)return;b.disabled=true;gsSay('');try{await fn()}finally{b.disabled=false}}
// Down, or already gone: true. The key is dropped only then, so a stop that did not go through can be tried again.
async function gsEnd(){const r=await gsPost('/'+gs.code+'/stop',{key:gs.key});if(!r.ok&&r.why!=='gone')return GM[r.why]||GM.net;localStorage.removeItem(GS);gsDraw();return true}
$('gsBtn').onclick=()=>{gsSay('');gsDraw();$('shareDlg').showModal()};
$('gsMake').onclick=()=>gsDo($('gsMake'),async()=>{if(N<3)return gsSay(GM.few);const r=await gsPost('',gsSet());if(!r.ok)return gsSay(GM[r.why]||GM.net);
try{localStorage.setItem(GS,JSON.stringify({code:r.code,key:r.key,until:r.until}))}catch(e){await gsPost('/'+r.code+'/stop',{key:r.key});return gsSay('this browser has no room to keep the link, so it was not made.')}gsDraw();gsSay('your link is ready.');$('gsCopy').focus()});
if(gsSheet)$('gsCopy').textContent='send the link';$('gsCopy').onclick=()=>gsSend(gsUrl(),shareText(D.title,N));
$('gsUp').onclick=()=>gsDo($('gsUp'),async()=>{const r=await gsPost('/'+gs.code,{key:gs.key,...gsSet()});if(r.why==='gone'){localStorage.removeItem(GS);gsDraw()}gsSay(r.ok?'updated. the link now has this version.':GM[r.why]||GM.net)});
$('gsStop').onclick=()=>gsDo($('gsStop'),async()=>{const r=await gsEnd();gsSay(r===true?'stopped. the copy on our server is deleted.':r);if(r===true)$('gsMake').focus()});gsDraw();`;
const LINK_JS = `for(const k of Object.keys(localStorage).filter((k)=>k.startsWith('dimpy-share-'))){let s=null;try{s=JSON.parse(localStorage.getItem(k))}catch(e){}if(!s||s.code!==D.link)continue;
$('gsMine').hidden=false;$('gsStop').onclick=async()=>{const b=$('gsStop');b.disabled=true;const r=await gsPost('/'+D.link+'/stop',{key:s.key});if(r.ok||r.why==='gone'){localStorage.removeItem(k);return location.replace('/')}b.disabled=false;toast(GM[r.why]||GM.net,6000)}}`;
export const cardsHtml = (raw, nonce) => { const { deck, math } = withMath(raw); const nav = raw.own ? { signed: true, back: { href: '/study', label: 'your sets' } } : raw.nav || { signed: false }; return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(deck.title)} · flashcards</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)"><meta name="robots" content="noindex">
${raw.origin ? `<meta property="og:title" content="${esc(deck.title)}"><meta property="og:description" content="${deckLine(deck.cards.length)}"><meta property="og:site_name" content="Cramdeck">${ogPic(raw.origin)}` : ''}
${math ? '<link rel="stylesheet" href="/katex/katex.min.css">' : ''}<style>${PAGE_CSS}
${CRAM_CSS}
:root{--rate-again-bg:var(--bad-bg);--rate-again-ink:var(--bad);--rate-again-border:var(--bad);--rate-hard-bg:var(--hl-soft);--rate-hard-ink:var(--ink);--rate-hard-border:var(--accent);--rate-good-bg:var(--good-bg);--rate-good-ink:var(--good);--rate-good-border:var(--good);--rate-easy-bg:var(--card);--rate-easy-ink:var(--ink);--rate-easy-border:var(--line2);
--due-bg:var(--accent);--due-ink:var(--btn-ink);--ink-disabled:color-mix(in srgb,var(--ink) 50%,var(--paper));--elev-1:0 2px 0 var(--shadow);
--dur-instant:80ms;--dur-fast:140ms;--dur-flip:280ms;--ease-standard:cubic-bezier(.2,0,0,1);--ease-out:cubic-bezier(.16,1,.3,1);
--rv-btn-h:4rem;--rv-btn-h-short:3.25rem;--rv-tint-hover:8%;--rv-tint-press:14%}
.katex{font-size:1.05em}.katex .msupsub{-webkit-text-stroke:.3px currentColor}.katex-display{margin:.3em 0}
.visp{border:1.5px solid var(--line2);border-radius:1.1rem;padding:1rem 1.1rem;background:var(--card);margin:.2rem 0 1rem}.visp b{display:block;font-size:1rem;font-weight:650;color:var(--ink);margin:0 0 .7rem}.visp p{margin:-.4rem 0 .8rem;font-size:.875rem;color:var(--muted);line-height:1.4}
.visp form{margin:0}.vrow{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}.vrow input{flex:1;min-width:10rem;height:2.5rem;font:inherit;font-size:.9375rem;padding:0 1rem;border-radius:99px;border:1.5px solid var(--line2);background:var(--paper);color:var(--ink)}.vrow input:focus{outline:2px solid var(--hl-soft);border-color:var(--ink)}.vrow .b1,.vrow .b2{flex:none;height:2.5rem;min-height:0}
@media (min-width:760px){.card{height:21rem}.card .s{font-size:1.6rem}.card .s.m{font-size:1.25rem}.grid{grid-template-columns:repeat(4,1fr)}}
.modes{display:flex;background:var(--soft);border-radius:99px;padding:.25rem;margin:0 0 .8rem}.modes button{flex:1;border:0;background:none;padding:.55rem;border-radius:99px;font-weight:650;color:var(--muted)}.modes .on{background:var(--btn);color:var(--btn-ink)}
.opts-row{display:flex;gap:.45rem;flex-wrap:wrap;margin:0 0 1rem}
#chaps .chip{max-width:100%;min-height:2.5rem;gap:.35rem}#chaps .chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}#chaps .chip small{flex:none;opacity:.6;font-variant-numeric:tabular-nums}
.bar{height:.4rem;background:var(--soft);border-radius:99px;overflow:hidden;margin:0 0 .6rem}.bar i{display:block;height:100%;width:0;background:var(--accent);transition:width var(--dur-fast)}
.meta{display:flex;justify-content:space-between;align-items:center;font-size:.875rem;color:var(--muted);margin:0 0 .8rem}
.pill{border-radius:99px;padding:.2rem .6rem;font-weight:700;font-size:.8125rem}.l{background:var(--bad-bg);color:var(--bad)}.k{background:var(--good-bg);color:var(--good)}
.card{position:relative;perspective:1200px;height:17rem;margin:0 0 1rem;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:pointer}
.card .f{position:relative;width:100%;height:100%;transition:transform var(--dur-flip) var(--ease-standard);transform-style:preserve-3d}
.card.on .f{transform:rotateY(180deg)}
.card .s{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:1.4rem;background:var(--card);border:2px solid var(--ink);display:flex;flex-direction:column;justify-content:center;align-items:center;padding:2rem 1.4rem 1.4rem;text-align:center;font-size:1.35rem;line-height:1.35;overflow:auto;box-shadow:0 .5rem 1.2rem -.6rem var(--shadow);overflow-wrap:anywhere}
.card .s.m{font-size:1.08rem}.card .s.sm{font-size:.92rem;line-height:1.4}
.card .s small{position:absolute;top:.8rem;left:1rem;font-size:.8125rem;letter-spacing:.06em;text-transform:uppercase;opacity:.5}
.card .b{transform:rotateY(180deg);background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}
.card.say .b p{margin:0 0 .7rem;padding:0 0 .7rem;border-bottom:1px solid color-mix(in srgb,currentColor 25%,transparent);font-size:.95rem;line-height:1.4;opacity:.75;max-width:100%}.card.learn{cursor:default}.card.learn .f{transition:none}
.card.out-r{transition:transform .22s ease-in,opacity .22s;transform:translateX(120%) rotate(8deg);opacity:0}.card.out-l{transition:transform .22s ease-in,opacity .22s;transform:translateX(-120%) rotate(-8deg);opacity:0}
.star{position:absolute;top:.55rem;right:.7rem;z-index:2;border:0;background:none;font-size:1.35rem;line-height:1;color:var(--line2);padding:.2rem}.card.on .star{color:color-mix(in srgb,var(--btn-ink) 45%,transparent)}.card .star.on{color:var(--top)}
.hint{text-align:center;font-size:.8125rem;color:var(--muted2);margin:-.4rem 0 .8rem;min-height:1em}
.row{display:flex;gap:.6rem}.row button{flex:1;padding:.95rem;border-radius:1rem;border:2px solid var(--ink);font-weight:650;font-size:1rem;background:var(--card);color:var(--ink)}
.row .go{background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}
.row button small{display:block;font-size:.8125rem;font-weight:500;opacity:.7;margin-top:.15rem}.row button small:empty{display:none}
.plan{border:1.5px solid var(--line2);border-radius:1rem;padding:.9rem 1rem;background:var(--card);margin:-.3rem 0 1rem}.plan b{display:block;font-size:.95rem}.plan p{margin:.25rem 0 .6rem;font-size:.875rem;color:var(--muted);line-height:1.4}
.plan.keep{display:flex;flex-wrap:wrap;align-items:center;gap:.7rem 1rem;margin:0 0 1rem}.plan.keep>div{flex:1 1 14rem}.plan.keep p{margin:.25rem 0 0}
.plan .days{display:flex;gap:.35rem;flex-wrap:wrap;margin:0 0 .7rem}.plan .days .chip{min-width:2.3rem}.catch{border-color:var(--ink)}.catch .vrow{margin-top:.2rem}
.opts{display:grid;gap:.55rem}.opts button{display:flex;gap:.7rem;align-items:center;text-align:left;padding:.85rem 1rem;border-radius:1rem;border:2px solid var(--line2);background:var(--card);font-size:.98rem;line-height:1.3;color:var(--ink)}
.opts button i{font-style:normal;flex:none;width:1.4rem;height:1.4rem;border-radius:50%;background:var(--soft);display:grid;place-items:center;font-size:.8125rem;font-weight:700;color:var(--muted)}
.opts .right{border-color:var(--good);background:var(--good-bg)}.opts .wrong{border-color:var(--bad);background:var(--bad-bg)}
.typed{display:grid;gap:.55rem}.typed input{width:100%;font:inherit;font-size:1.05rem;padding:.85rem 1rem;border-radius:1rem;border:2px solid var(--line2);background:var(--card);color:var(--ink)}.typed input:focus{outline:none;border-color:var(--top)}
.typed .ok{border-color:var(--good)}.typed .no{border-color:var(--bad)}
.verdict{border-radius:1rem;padding:.8rem 1rem;font-size:.95rem;line-height:1.4}.verdict.good{background:var(--good-bg);color:var(--good)}.verdict.bad{background:var(--bad-bg);color:var(--bad)}.verdict b{color:var(--ink)}
.tools{display:flex;gap:1rem;flex-wrap:wrap;margin-top:1.2rem}
#ta{width:100%;height:7rem;margin-top:.6rem;border-radius:.8rem;border:1px solid var(--line2);background:var(--soft);color:var(--ink);font:.8125rem ui-monospace,monospace;padding:.6rem}
#teach{margin-top:1rem}#teachText{width:100%;font:inherit;font-size:1rem;line-height:1.45;padding:.75rem .9rem;border-radius:1rem;border:2px solid var(--line2);background:var(--card);color:var(--ink);resize:vertical}#teachText:focus{outline:2px solid var(--hl-soft);border-color:var(--ink)}
.verdict.part{background:var(--soft);color:var(--ink)}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:.5rem}.tile{min-height:5.5rem;padding:.6rem;border-radius:1rem;border:2px solid var(--line2);background:var(--card);color:var(--ink);font-size:.875rem;line-height:1.25;overflow-wrap:anywhere;transition:opacity .25s,transform .25s}
.tile.sel{border-color:var(--top)}.tile.bad{border-color:var(--bad);background:var(--bad-bg)}.tile.gone{opacity:0;transform:scale(.9);pointer-events:none}
button:disabled{opacity:.45;cursor:default}
.diff{font-family:ui-monospace,Menlo,monospace;font-size:.92rem;line-height:1.5;margin-top:.35rem;overflow-wrap:anywhere}.diff span{display:block}.diff small{font-family:Instrument,system-ui,sans-serif;opacity:.7;margin-right:.35rem}
.diff .x{background:var(--bad-bg);color:var(--bad);text-decoration:line-through;border-radius:.2rem}.diff .m{background:var(--good-bg);color:var(--good);text-decoration:underline;border-radius:.2rem}
.pace{font-size:.875rem;color:var(--ink2);margin:-.4rem 0 .9rem}.chip input{border:0;background:none;color:inherit;font:inherit;padding:0;margin-left:.2rem;width:7.6rem}
.tq{border:2px solid var(--line2);border-radius:1rem;padding:.9rem 1rem;margin:0 0 .7rem;background:var(--card)}.tq.ok{border-color:var(--good)}.tq.no{border-color:var(--bad)}
.tq h3{font-size:.8125rem;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:0 0 .3rem}.tq p{margin:0 0 .6rem;font-size:1.05rem;font-weight:600}
.tq label{display:flex;gap:.55rem;align-items:flex-start;padding:.3rem 0;font-size:.95rem;line-height:1.35}.tq input[type=radio]{accent-color:var(--top);margin-top:.2rem}
.tq input[type=text]{width:100%;font:inherit;padding:.65rem .8rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--paper);color:var(--ink)}
.tq .fix{margin:.5rem 0 0;font-size:.875rem;color:var(--bad)}.tq .fix b{color:var(--ink)}
.score{text-align:center;padding:.4rem 0 1rem}.score h2{font-family:Fraunces,Georgia,serif;font-size:1.7rem;margin:0}.score p{margin:.3rem 0 0;color:var(--ink2)}
.modes button{font-size:.875rem;min-height:2.75rem}
/* The makeover (Ethan, 2026-11-24: "Yes, recommended picks"): the set page is an overview (how it is going, the exam
   plan, options, the terms, share and export), and studying is a focus screen with only a close button, the mode and
   an options sheet. Opening a set from "study" or "start studying" goes straight to the last mode used. */
${MASCOT_CSS}
${FRAME_CSS}
${FOOT_CSS}
${PFP_CSS}
#go{margin:0 0 .8rem}#modes{margin:0 0 1.2rem}
.ostats{display:grid;gap:.75rem;grid-template-columns:1fr;margin:0 0 1rem}@media (min-width:560px){.ostats{grid-template-columns:repeat(3,minmax(0,1fr))}}
.stat .chip{background:var(--card)}
#terms{display:grid}.tg{font-size:.875rem;font-weight:650;margin:1rem 0 .3rem;padding-left:.6rem;border-left:3px solid var(--line2)}.tg.learn{border-color:var(--bad)}.tg.known{border-color:var(--good)}.tg:first-child{margin-top:0}
.trow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr) 2.75rem;gap:.8rem;align-items:center;border-bottom:1px solid var(--line);padding:.45rem 0;font-size:1rem;line-height:1.4;overflow-wrap:anywhere}.trow>span:first-child{font-weight:650}.trow>span:has(.katex){min-width:0;overflow:auto hidden;padding:.1rem 0}
.tstar{width:2.75rem;height:2.75rem;border:0;background:none;font-size:1.2rem;color:var(--line2);cursor:pointer}.tstar.on{color:var(--ink)}
.acts2{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:1.4rem 0 .6rem}.acts2 .chip{min-height:2.5rem}
body.focus{background:var(--paper)}
.fbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:.8rem;max-width:46rem;margin:0 auto;padding:max(.7rem,env(safe-area-inset-top)) 1.25rem .6rem;background:var(--paper)}
.fbar b{flex:1;min-width:0;display:flex;gap:.3rem;font-weight:650;font-size:1rem;white-space:nowrap}.fbar b .tl{font-family:Fraunces,Georgia,serif;font-weight:600;overflow:hidden;text-overflow:ellipsis;min-width:0}.fbar b #mName{flex:none}
@media (hover:none){#keys{display:none}}
.xbtn{display:grid;place-items:center;flex:none;width:2.75rem;height:2.75rem;border-radius:50%;border:0;background:var(--soft);color:var(--ink);font-size:1.3rem;line-height:1;cursor:pointer}
.stm{max-width:46rem;margin:0 auto;padding:.4rem 1.25rem max(2rem,env(safe-area-inset-bottom))}
.dlg .lbl{font-size:.875rem;font-weight:650;color:var(--ink);margin:.2rem 0 .5rem}.dlg #chips{margin:0}
.dlg .opts2{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}.dlg .opts2 label{cursor:pointer}.dlg .opts2 input{position:absolute;opacity:0}.dlg .opts2 span{display:flex;align-items:center;min-height:2.25rem;border:1.5px solid var(--line2);border-radius:99px;padding:0 .95rem;font-weight:600;font-size:.875rem}.dlg .opts2 input:checked+span{border-color:var(--ink);background:var(--hl-soft)}
/* Polish (Ethan, 2026-11-24: "could you make it better?"): empty counters take no ink, a shorter card in learn so the
   choices sit higher, choices two by two on wide screens, buttons that press down, a wiggle on a wrong match and a
   green flash on a right one, roomy test answers, compact overview tiles on phones, and the missed cards at round end. */
.pill:empty{visibility:hidden}
.card.learn{height:12rem}@media (min-width:760px){.card.learn{height:14rem}.opts{grid-template-columns:1fr 1fr}}
.row button,.b1,.b2,.opts button,.tile,.xbtn{transition:transform .1s,background .15s,border-color .15s}
.row button:active:not(:disabled),.b1:active,.b2:active,.opts button:active:not(:disabled),.tile:active,.xbtn:active{transform:translateY(2px)}
.tile.ok{border-color:var(--good);background:var(--good-bg)}.tile.bad{animation:wig .3s}
@keyframes wig{0%,100%{transform:rotate(0)}25%{transform:rotate(-3deg)}75%{transform:rotate(3deg)}}
.tq label{min-height:2.75rem;align-items:center;padding:.3rem .6rem;margin:0 -.6rem;border-radius:.7rem;cursor:pointer}.tq label:hover{background:var(--soft)}.tq label:has(input:checked){background:var(--hl-soft)}
.tq input[type=radio]{accent-color:var(--ink);width:1.1rem;height:1.1rem;margin:0;flex:none}
@media (max-width:559px){.ostats{grid-template-columns:1fr 1fr}.ostats .stat:last-child{grid-column:1/-1}}
#missedList{text-align:left;margin-top:1.4rem}#missedList .mh{font-size:.875rem;font-weight:650;color:var(--ink);margin:0 0 .3rem}.mrow{grid-template-columns:minmax(0,1fr) minmax(0,1.6fr)}
#hint,#keys,#sync{display:none}
#done{display:none;text-align:center;padding:1.2rem 0}#done h2{font-family:Fraunces,Georgia,serif;font-size:1.6rem;margin:0 0 .4rem}#done p{color:var(--ink2);margin:0 0 1rem}#done .row{flex-direction:column}#done .link{margin-top:.9rem}#done .keepit{color:var(--ink)}#done .keepit .link{margin:0;font:inherit;color:inherit}
#shareDlg div>p{color:var(--muted);font-size:.875rem;line-height:1.45;margin:.2rem 0 .9rem}#gsUrl{width:100%;font:inherit;font-size:1rem;min-height:2.75rem;padding:0 .8rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--paper);color:var(--ink);margin:0 0 .6rem}#gsHas .vrow{margin-top:.6rem}#gsMsg{margin:.9rem 0 0;color:var(--ink2)}#gsMsg:empty{display:none}
/* Review (the chip in flashcards): again, hard, good and easy with when each comes back, in a bar at the bottom on phones. */
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.fbar .chip{flex:none;min-height:2.75rem;min-width:7.25rem;justify-content:center}
.badge{min-width:1.5rem;padding:0 .4rem;border-radius:99px;background:var(--due-bg);color:var(--due-ink);font-size:.75rem;font-weight:600;line-height:1.5rem;text-align:center;font-variant-numeric:tabular-nums}.badge:empty{display:none}
#undo{flex:none;min-width:2.75rem;min-height:2.75rem;color:var(--ink);font-weight:650;text-decoration:none}#undo[aria-disabled=true]{color:var(--ink-disabled);cursor:default}
.fbar.fl{gap:.5rem}@media (max-width:479px){.fbar.fl b{font-size:0}}
.pill.off{background:var(--soft);color:var(--ink2)}
.meta{min-height:1.5rem}.toast{width:max-content;max-width:calc(100% - 2rem)}
#sbar{margin:0 0 1rem}#sbar .row button{min-height:var(--rv-btn-h);padding-top:.55rem;padding-bottom:.55rem}
.grades{display:grid;grid-template-columns:repeat(4,1fr);gap:.5rem;animation:rvin var(--dur-fast) var(--ease-out)}
.grade{--g-ink:var(--rate-good-ink);--g-bg:var(--rate-good-bg);--g-edge:var(--rate-good-border);position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:var(--rv-btn-h);min-width:2.75rem;padding:.3rem .2rem;border:2px solid var(--g-edge);border-radius:1rem;background-color:var(--g-bg);color:var(--g-ink);font-weight:600;font-size:1rem;line-height:1.4;transition:transform var(--dur-instant) var(--ease-standard),box-shadow var(--dur-instant) var(--ease-standard)}
.grade[data-g="1"]{--g-ink:var(--rate-again-ink);--g-bg:var(--rate-again-bg);--g-edge:var(--rate-again-border)}
.grade[data-g="2"]{--g-ink:var(--rate-hard-ink);--g-bg:var(--rate-hard-bg);--g-edge:var(--rate-hard-border)}
.grade[data-g="3"]{box-shadow:var(--elev-1)}
.grade[data-g="4"]{--g-ink:var(--rate-easy-ink);--g-bg:var(--rate-easy-bg);--g-edge:var(--rate-easy-border)}
.grade .iv{color:var(--ink2);font-size:.8125rem;font-weight:500;font-variant-numeric:tabular-nums}
.grade .kc{display:none;position:absolute;top:.3rem;right:.3rem;width:1.25rem;height:1.25rem;border-radius:.5rem;background:var(--soft);color:var(--ink2);font-style:normal;font-size:.8125rem;font-weight:600;line-height:1.25rem;text-align:center}
.grades:focus-visible{outline:none}
#btns:focus-visible{outline:2px solid var(--ink);outline-offset:4px;border-radius:1rem}
.grades:focus-visible .grade[data-g="3"]{outline:2px solid var(--ink);outline-offset:2px}
@media (hover:hover) and (pointer:fine) and (min-width:560px){.grade .kc{display:block}}
@media (hover:hover) and (pointer:fine){.grade:hover{background-image:linear-gradient(color-mix(in srgb,var(--g-ink) var(--rv-tint-hover),transparent) 0 0)}}
.grade:active{background-image:linear-gradient(color-mix(in srgb,var(--g-ink) var(--rv-tint-press),transparent) 0 0);transform:translateY(2px);box-shadow:none}
.card.nx .f{animation:rvin var(--dur-fast) var(--ease-out)}@keyframes rvin{from{opacity:0}}
#dp{white-space:pre-line}#done:not(.rvd) #rvB,#done.rvd #nextMode,#done.rvd #all{display:none}
@media (max-width:759px){body.focus.sb #sbar{position:fixed;left:0;right:0;bottom:0;z-index:15;margin:0;padding:.75rem .75rem calc(.75rem + env(safe-area-inset-bottom));background:var(--paper);border-top:1px solid var(--line)}body.focus.sb .stm{padding-bottom:calc(7rem + env(safe-area-inset-bottom))}body.focus.sb .toast{bottom:calc(6.4rem + env(safe-area-inset-bottom))}}
@media (orientation:landscape) and (max-height:480px){.grade,#sbar .row button{min-height:var(--rv-btn-h-short)}#sbar .row button{padding-top:.3rem;padding-bottom:.3rem}}
@media (max-width:759px) and (max-height:480px){.card.say{height:max(8rem,calc(100dvh - 14.5rem))}}
@media (max-width:300px){.grades{grid-template-columns:repeat(2,1fr)}}
/* Motion (Ethan, 2026-12-21: "make the transitions on cramdeck more appealing"): the study screen and the set page are each
   shown by taking off their hidden attribute, which starts these again. The card, the match grid, the test and the end
   of a round rise in; the bar above fades. Opacity only on the wrappers, because the answer bar is fixed to the bottom on phones. */
@media (prefers-reduced-motion:no-preference){
#st .fbar,#st .stm{animation:fade-in .3s ease-out backwards}
#st .card,#st #grid,#st #test,#st #done{animation:rise-in .45s cubic-bezier(.16,1,.3,1) .04s backwards}
}
${GAMES_CSS}
</style></head><body class="frame w-study${nav.signed ? ' has-tabs' : ''}">
<div id="ov">
${band({ signed: nav.signed, me: raw.me || nav.me || null, active: raw.own ? 'sets' : nav.active || '', back: nav.back || null, h1: `<span data-title>${esc(deck.title)}</span>`, sub: `<span id="sub">${deck.cards.length} card${deck.cards.length === 1 ? '' : 's'}${deck.by === 'dimpy' ? ' · made by dimpy' : ''}</span>` })}
<main id="main" class="sheet"><div class="in">
<div id="chapHome"><div class="opts-row" id="chaps" role="group" aria-label="chapters to study" hidden></div></div>
<button class="b1 full" id="go" type="button">study</button>
${raw.keep ? '<p class="fine" style="margin:-.2rem 0 .8rem;text-align:center">free, no account needed</p>' : ''}
<div id="modesHome"><div class="modes" id="modes" role="group" aria-label="study mode"><button data-m="flip" class="on">flashcards</button><button data-m="learn" id="learnBtn">learn</button><button data-m="play" id="playBtn" aria-controls="games" aria-expanded="false">play</button><button data-m="test" id="testBtn">test</button></div><div class="opts-row" id="games" role="group" aria-label="games" hidden><button class="chip" type="button" data-m="match">match</button><button class="chip" type="button" data-m="fall">falling cards</button><button class="chip" type="button" data-m="board">clear the board</button></div></div>
${raw.device ? `<div class="plan keep"><div id="devOnly"><b>this set is only in this browser</b><p>it won't show on your other devices, and clearing your browser data deletes it.</p></div><div id="devShared" hidden><b>you shared a copy of this set</b><p>anyone with the link can study it until <span data-until></span>. your own set and progress are only in this browser.</p></div><a class="b2 sm" href="/dimpyonboarding">sign up free</a></div>` : ''}
${raw.link ? `<div class="plan keep" id="gsMine" hidden><div><b>you shared this set</b><p>stopping deletes the copy on our server, and this link ends.</p></div><button class="b2 sm" id="gsStop" type="button">stop sharing</button></div>` : ''}
<div class="ostats"><div class="stat"><b id="oKnown"></b><div class="meter"><i id="oKnownM"></i></div></div><div class="stat"><b id="oDue"></b><span id="oMin"></span></div>
<div class="stat"><b id="oReadyB"></b><label class="chip" id="examChip">exam<input type="date" id="examIn" aria-label="exam date"></label><span id="oReady"></span></div></div>
<div id="paceBox" hidden><p class="pace"><span id="pace"></span> <button class="link" id="planBtn" type="button" aria-expanded="false" aria-controls="planPanel">plan</button></p>
<div class="plan catch" id="catch" hidden><b id="catchH"></b><p id="catchP"></p><div class="vrow"><button class="b1 sm" id="catchYes" type="button">yes, do that</button><button class="b2 sm" id="catchNo" type="button">not now</button></div></div>
<div class="plan" id="planPanel" hidden><b>your exam plan</b><div class="days" id="days"></div><button class="chip" id="finalChip" type="button">crunch mode: weakest cards first in the last 3 days</button></div></div>
<h2 class="sec">options</h2><div id="chipsHome"><div class="opts-row" id="chips"><button class="chip" id="side">answer with: definition</button><button class="chip" id="shuf">shuffle</button><button class="chip" id="stars">starred only</button></div></div>
<h2 class="sec">terms <small id="tCount"></small></h2><div id="terms"></div>
${raw.own ? `<div class="acts2"><button class="b2 sm" id="shareBtn" type="button">share</button><a class="b2 sm" href="/study/edit/${esc(raw.own.id)}?back=${encodeURIComponent(raw.own.back)}">edit</a>${visChip(raw)}<button class="link" id="shareFor" type="button" aria-haspopup="dialog">link length</button></div>
${visPanel(raw)}` : ''}
${raw.device ? `<div class="acts2"><button class="b2 sm" id="gsBtn" type="button" aria-haspopup="dialog">share</button><a class="b2 sm" href="/new?edit=${esc(raw.device)}">edit</a><button class="b2 sm" id="delBtn" type="button" aria-haspopup="dialog">delete</button></div>` : ''}
${raw.save ? '<div class="acts2"><button class="b2 sm" id="saveBtn" type="button">save to my sets</button></div>' : ''}
${raw.keep ? '<div class="acts2"><button class="b2 sm" data-keep type="button">sign up free to save it</button></div>' : ''}
<div class="tools"><button class="link" id="exp">copy for quizlet or knowt</button><button class="link" id="anki">download for anki</button><button class="link" id="reset">reset progress</button></div>
<div id="out" hidden><textarea id="ta" readonly></textarea></div>
<p class="fine" id="sync"></p>${raw.link ? `
<form class="fine" method="post" action="/g/${esc(raw.link)}/report">copied from somewhere, or breaks the rules? <button class="link">report this set</button></form>` : ''}
</div>${foot()}</main>
${nav.signed ? tabs(raw.own ? 'sets' : nav.active || '') : ''}
</div>
<div id="st" hidden>
<header class="fbar"><button class="xbtn" id="close" type="button" aria-label="back to the set">×</button><b><span class="tl" data-title>${esc(deck.title)}</span> · <span id="mName">flashcards</span></b><button class="chip" id="rvChip" type="button" aria-pressed="false" aria-keyshortcuts="r" aria-describedby="rvDue" hidden>review<span class="badge" id="rvN"></span></button><span class="vh" id="rvDue"></span><button class="link" id="undo" type="button" aria-label="undo last grade" aria-keyshortcuts="z Control+z Meta+z" aria-disabled="true" hidden>undo</button><button class="xbtn" id="gear" type="button" aria-label="options" aria-haspopup="dialog">⚙</button></header>
<main class="stm">
<div class="bar"><i id="bar"></i></div>
<div class="meta"><span class="pill l" id="cl"></span><span id="pos"></span><span class="pill k" id="ck"></span></div>
<div id="study">
<div class="card" id="card" role="button" tabindex="0" aria-label="flip card"><button class="star" id="star" aria-label="star this card">★</button><div class="f"><div class="s" id="front"></div><div class="s b" id="back"></div></div></div>
<p class="hint" id="hint"></p>
<div id="sbar"><div class="row" id="btns" role="group" aria-label="how well did you know it?" tabindex="-1"><button id="again">still learning<small id="againIn"></small></button><button class="go" id="got">know it<small id="gotIn"></small></button></div>
<div class="row" id="showRow" hidden><button class="go" id="showA" type="button" aria-keyshortcuts="Space Enter">show answer</button></div>
<div class="grades" id="grades" role="group" aria-label="how well did you know it?" tabindex="-1" hidden>${[[1, 'again'], [2, 'hard'], [3, 'good'], [4, 'easy']].map(([g, l]) => `<button class="grade" type="button" data-g="${g}" aria-keyshortcuts="${g === 3 ? '3 Space Enter' : g}">${l}<small class="iv"></small><i class="kc" aria-hidden="true">${g}</i></button>`).join('')}</div></div>
<div id="teach" hidden><button class="link" id="teachOpen">explain it in your own words</button><form class="typed" id="teachForm" hidden style="margin-top:.5rem"><textarea id="teachText" rows="3" maxlength="1200" placeholder="explain it like you're teaching a friend"></textarea><div class="row"><button class="go" id="teachGo">check my explanation</button></div></form><div class="verdict" id="teachOut" hidden style="margin-top:.5rem"></div></div>
<div class="opts" id="opts" hidden></div>
<form class="typed" id="typed" hidden><input id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="type the answer"><div class="row"><button type="button" id="idk">i don't know</button><button class="go" id="check">check</button></div></form>
<div id="fb" hidden><div class="verdict" id="vd"></div><form class="typed" id="retype" hidden style="margin-top:.6rem"><input id="re" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="type it once to lock it in"></form><div class="row" style="margin-top:.6rem"><button type="button" id="right" hidden>i was right</button><button class="go" type="button" id="next">continue</button></div></div>
</div>
<div id="grid" class="grid" hidden></div>
<div id="game" role="group" aria-label="game" tabindex="-1" hidden></div>
<form id="test" hidden></form>
<div id="done"><div id="cheer" hidden>${MASCOT}</div><h2 id="dh"></h2><p id="dp"></p>${raw.device ? '<p class="keepit">come back in this browser, or <a href="/dimpyonboarding">sign up free</a> to study on any device.</p>' : raw.keep ? '<p class="keepit"><button class="link" data-keep type="button">sign up free</button> to keep this deck and your progress.</p>' : ''}<div class="row"><button class="go" id="more">keep going with the ones you missed</button><button id="nextMode"></button><button id="all">study all again</button><button id="rvB" type="button">browse cards</button></div><button class="link" id="toSet" type="button">back to the set</button><div id="missedList"></div></div>
<p class="fine" id="keys"></p>
</main></div>
<dialog class="dlg" id="gearDlg" aria-labelledby="gearH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="gearH">options</h2><div id="chapGear"></div><p class="lbl">mode</p><div id="modesGear"></div><p class="lbl">study</p><div id="chipsGear"></div></dialog>
${raw.own ? `<dialog class="dlg" id="shareDlg" aria-labelledby="shareH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="shareH">share ${esc(deck.title)}</h2>
<form method="post" action="/study"><input type="hidden" name="u" value="${esc(raw.own.u)}"><input type="hidden" name="act" value="share"><input type="hidden" name="v" value="cards:${esc(raw.own.id)}"><input type="hidden" name="back" value="/me">
<div class="opts2">${[[1, '1 day'], [7, '7 days'], [30, '30 days'], [0, 'no end date']].map(([n, l]) => `<label><input type="radio" name="days" value="${n}"${n === SHARE_DEFAULT_DAYS ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
<button class="b1 full">share</button></form><p>you can see or stop your links under <a href="/me">you</a>.</p></dialog>` : ''}
${raw.device ? '<dialog class="dlg" id="delDlg" aria-labelledby="delH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="delH">delete this set?</h2><p>this deletes the set and your progress for good.<span id="delShared" hidden> its shared link ends too.</span></p><button class="b1 full" id="delYes" type="button">delete it</button></dialog><dialog class="dlg" id="shareDlg" aria-labelledby="shareH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="shareH">share this set</h2><div id="gsNew"><p>this puts a copy of the set on our server. anyone with the link can study it for 30 days, no account needed. then it is deleted.</p><button class="b1 full" id="gsMake" type="button">make the link</button></div><div id="gsHas" hidden><p>anyone with the link can study it until <span data-until></span>. edits you make here reach it only when you press update.</p><input type="text" id="gsUrl" readonly aria-label="link to share"><button class="b1 full" id="gsCopy" type="button">copy link</button><div class="vrow"><button class="b2 sm" id="gsUp" type="button">update the copy</button><button class="b2 sm" id="gsStop" type="button">stop sharing</button></div></div><p id="gsMsg" role="status"></p></dialog>' : ''}
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div><div class="vh" id="sr" aria-live="polite"></div>
<script nonce="${nonce}">
${FRAME_JS}
${raw.own || raw.device ? SHARE_JS : ''}
${raw.device ? DEVICE_JS : ''}
const MASCOT_SVG=${data(MASCOT)},D=${raw.device ? `deviceDeck(${data(raw.device)})` : data(deck)},K='dimpy-cards-'+(D.sid||location.pathname.split('/').pop().split('.')[1]),DAY=864e5,N=D.cards.length,TAB=String.fromCharCode(9),NL=String.fromCharCode(10),ROUND=7;holdFor(D.who||'');
let S=JSON.parse(localStorage.getItem(K)||'{}'),order=D.cards.map((_,i)=>i),q=[],i=0,all=false,mode='flip',onlyStar=false,shuffled=false,known=0,missed=[],busy=false,termFirst=true,brw=false;
// After the owner edits the set, this device's progress follows each card's term to its new place (the server does the same).
try{const F=D.cards.map((c)=>c.front),F0=JSON.parse(localStorage.getItem(K+'-f')||'null');if(F0&&F0.join(NL)!==F.join(NL)){const free=new Map(),T={};F0.forEach((f,k)=>free.set(f,(free.get(f)||[]).concat(k)));F.forEach((f,k)=>{const o=(free.get(f)||[]).shift();if(o!=null&&S[o])T[k]=S[o]});S=T;localStorage.setItem(K,JSON.stringify(S))}localStorage.setItem(K+'-f',JSON.stringify(F))}catch(e){}
let Lv={},seen={},rated={},roundNo=0;
// A guest deck (a community deck while logged out): at the first saved change a copy of its cards is
// kept under K-d, off the grade path, so the sets page can add it to their account once they sign in (guestUp).
// ponytail: when storage is full the copy is not written and that deck stays on this device only.
const $=(x)=>document.getElementById(x),save=()=>{ver++;localStorage.setItem(K,JSON.stringify(S));if(D.guest&&!save.d){save.d=1;setTimeout(()=>{try{localStorage.setItem(K+'-d',JSON.stringify({title:D.title,cards:D.cards.map((c)=>({front:c.front,back:c.back,chapter:c.chapter}))}))}catch(e){}},0)}if(D.exit&&!save.t){save.t=1;const day=new Date().toISOString().slice(0,10);if(localStorage.getItem(K+'-day')!==day){localStorage.setItem(K+'-day',day);fetch(D.exit+'/studied',{method:'POST',keepalive:true}).catch(()=>{})}}push()};
// Signed in: the owner's set page gets the token (O) from the server, never from the address or storage, so a link
// they copy to a friend never carries it (older builds kept it in storage; that copy is cleared here). Progress goes
// up a second after a change and comes back merged (newest review wins, and a review they undid stays undone), so every device they open it on
// agrees. An answer to a send made before their latest change is not taken: that change goes up first.
const M0=new URLSearchParams(location.search).get('m');
const O=${data(raw.own ? raw.own.u : '')};try{localStorage.removeItem(K+'-o')}catch(e){}
// heard: the account's own plan has arrived, so a first goal is worked out from the days they really study.
let heard=!O,syncT=0,examSend,planSend,modeSend,resetSend,ver=0,fails=0;function push(){if(!O)return;clearTimeout(syncT);syncT=setTimeout(sync,1200)}
const retry=()=>{fails++;clearTimeout(syncT);syncT=setTimeout(sync,Math.min(6e4,2e3*2**fails))};
async function sync(){if(!O)return;const v=ver;try{const r=await fetch((D.api||location.pathname)+'/progress',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({o:O,prog:S,exam:examSend,plan:planSend,mode:modeSend,reset:resetSend,rv:rvSend})});
if(!r.ok){if(r.status===403){localStorage.removeItem(K+'-o');syncNote(false)}else retry();netUi();return}const j=await r.json();if(!j||!j.cards)return;fails=0;netUi();if(v!==ver)return push();S=j.cards;localStorage.setItem(K,JSON.stringify(S));
if(typeof j.rv==='boolean')localStorage.setItem(K+'-rv',j.rv?'1':'0');rvSend=undefined;
if(j.exam)localStorage.setItem(K+'-exam',j.exam);else if(examSend==='')localStorage.removeItem(K+'-exam');examSend=undefined;if(j.plan)localStorage.setItem(K+'-plan',JSON.stringify(j.plan));if(j.mode)localStorage.setItem(K+'-mode',j.mode);planSend=modeSend=resetSend=undefined;heard=true;pace();sub();if(!$('ov').hidden)overview();syncNote(true);
if(!rvTouched&&!doneN&&!shown&&!i&&mode==='flip'&&rv!==rvWant()){rv=rvWant();build()}rvUi()}catch(e){retry();netUi()}}
// Signed in (opened from their study page): a way back to it.
function syncNote(on){$('sync').textContent=on?'progress syncs to your account.':'progress stays on this device.'}
// FSRS-6, review() for the two-grade paths and sched() for Review's four grades: src/fsrs.js.
${FSRS_JS}
// A gap as one unit, the way Anki prints it: 6m, 3h, 4d, 4mo, 1.2y. The unit comes from the exact gap (a month is
// 365/12 days), then the amount is rounded, so 59.5 minutes is 60m, 23.5 hours is 24h and 30 days is 30d.
function ivParts(ms){const H=36e5,MO=DAY*365/12,Y=DAY*365;return ms<MIN?[0,'m']:ms<H?[Math.round(ms/MIN),'m']:ms<DAY?[Math.round(ms/H),'h']:ms<MO?[Math.round(ms/DAY),'d']:ms<Y?[Math.round(ms/MO),'mo']:[Math.min(Math.round(ms/DAY/36.5)/10,100),'y']}
const UNIT={m:'minute',h:'hour',d:'day',mo:'month',y:'year'};
const ivLabel=(ms)=>{const [n,u]=ivParts(ms);return!n?'<1m':u==='y'&&n>=100?'100y+':n+u};
const ivSay=(ms)=>{const [n,u]=ivParts(ms);return!n?'less than a minute':u==='y'&&n>=100?'more than 100 years':n+' '+UNIT[u]+(n===1?'':'s')};
// What is stored after a grade (the rating and the last 12 reviews ride along, each as [time, rating, k, cap]: k 1 for
// Review's grades, 0 for the two-grade paths, cap the exam date's limit in days, so the server can replay them), what
// undo puts back (the state from before, plus a mark that the review at time t was undone, so no sync brings it back),
// and the 10 deep undo stack.
const keep=(was,r,g,k=1,cap=0)=>{const o={...r,g,log:[...((was&&was.log)||[]),cap?[r.last,g,k,cap]:[r.last,g,k]].slice(-LOGN)};if(was&&was.star)o.star=true;if(!o.lapses&&was&&was.lapses)o.lapses=was.lapses;return o};
const unkeep=(was,t)=>({...(was||{}),log:[...((was&&was.log)||[]),[t,0]].slice(-LOGN)});
const pushU=(U,e)=>{U.push(e);if(U.length>10)U.shift()};
const due=(n)=>{const s=S[n];return!s||!s.due||s.due<=Date.now()};
function spaced(n,ok){const was=S[n]||{},g=ok?3:1;S[n]=keep(was,capIvl(review(was.s?was:null,g,Date.now())),g,0,capDays());if(!ok)crewOut(n,false);save();pace();if(ok)crewCount(n)}
// A crew's shared goal: card n was just right. Only on a crew's deck while its goal is open (D.count). Each card counts
// once a day (UTC, as on the server), remembered on this device, and only how many goes up, 3 seconds later or when
// the page is left. A send that fails goes with the next one, and nothing here can stop or slow studying.
// A round of tough cards has cards of several decks (D.crewSrc: each card's deck, that deck's version and its number
// there). They count under their own deck, on the same list of the day, so a card never counts twice.
let ccN={},ccT=0,ccAt=0;const crewSrc=(n)=>D.crewSrc?D.crewSrc[n]:['',D.crewAt,n],crewArm=(ms)=>{const at=Date.now()+ms;if(ccT&&ccAt<=at)return;clearTimeout(ccT);ccAt=at;ccT=setTimeout(crewSend,ms)};
function crewCount(n,u){crewOut(n,true,u);if(!D.count)return;try{const [deck,,x]=crewSrc(n),day=new Date().toISOString().slice(0,10),k=(deck?'dimpy-cards-'+deck:K)+'-crew';let c=JSON.parse(localStorage.getItem(k)||'null');if(!c||c.day!==day)c={day,n:[]};
if(c.n.includes(x))return;c.n.push(x);localStorage.setItem(k,JSON.stringify(c));ccN[deck]=(ccN[deck]||0)+1;crewArm(3e3)}catch(e){}}
// Which cards were right and missed, on every deck of a crew, goal or not (src/crew-cards.js). Right is what counts for
// the goal, and a first-try pair in match. Missed is what each mode says was missed. In Review hard is neither, and a grade
// waits (u, its undo entry) for as long as it can be undone, or until the page is left. One send at a time, oldest first,
// so a miss can never arrive after the right answer that followed it.
let coQ=[],coBusy=false;
function crewOut(n,ok,u){if(!D.crewAt&&!D.crewSrc)return;const was=coQ.filter((e)=>e.n===n).pop();if(was&&was.ok===ok&&!was.u&&!u)return;coQ.push({n,ok,u});crewArm(1e4)}
function crewSend(){clearTimeout(ccT);ccT=0;coQ=coQ.filter((e)=>!e.u||!e.u.off);const by={},of=(d,at)=>by[d]||(Object.keys(by).length<10?by[d]={deck:d,at,n:0,ok:[],miss:[]}:null);
for(const d in ccN)if(ccN[d]){const g=of(d);if(g)g.n=Math.min(ccN[d],50)}
const out=coBusy?[]:coQ.filter((e)=>!e.u||document.hidden||!U.includes(e.u)).slice(0,50).filter((e)=>{const [d,at,x]=crewSrc(e.n),g=of(d,at);if(!g)return false;g.at=at;g.miss=g.miss.filter((y)=>y!==x);if(!e.ok)g.miss.push(x);else if(!g.ok.includes(x))g.ok.push(x);return true});
const all=Object.values(by);if(!all.length){if(coQ.length&&!coBusy)crewArm(1e4);return}
all.forEach((g)=>{ccN[g.deck]=(ccN[g.deck]||0)-g.n});coQ=coQ.filter((e)=>!out.includes(e));if(out.length)coBusy=true;
const back=()=>{all.forEach((g)=>{ccN[g.deck]+=g.n});again()},again=()=>{coQ=out.concat(coQ)},g=all[0];
fetch(location.pathname+'/count',{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify(D.crewSrc?{decks:all}:out.length?{n:g.n,at:g.at,ok:g.ok,miss:g.miss}:{n:g.n})})
.then((r)=>{if(out.length)coBusy=false;if(r.status===429||r.status>=500)back();else{if(r.status===202)again();else if(coQ.length)document.hidden?crewSend():crewArm(1e4)}}).catch(()=>{if(out.length)coBusy=false;back()})}
if(D.count||D.crewAt||D.crewSrc)document.addEventListener('visibilitychange',()=>{if(document.hidden)crewSend()});
// The exam date: the student's own pick on this device, else the one exam mode set for this set.
const examDate=()=>localStorage.getItem(K+'-exam')||D.exam||'';
// Days are calendar days on this device's clock, starting at midnight, as on the study page (src/studysync.js).
function daysLeft(){const e=examDate();if(!e)return 0;const t=new Date();t.setHours(0,0,0,0);const d=Math.round((Date.parse(e+'T00:00:00')-t.getTime())/DAY);return d>0?d:0}
const capDays=()=>{const l=daysLeft();return l>0?Math.max(1,l-1):0},capIvl=(r)=>{const c=capDays();if(c&&r.ivl>0){r.ivl=Math.min(r.ivl,c);r.due=r.last+r.ivl*DAY}return r};
// Readiness: FSRS's predicted recall for each card on the exam day, averaged over the set (never studied counts as
// 0). An estimate from default settings, so it is said as "about", never as a grade. Crunch mode: the last 3 days
// before the exam put the weakest cards first everywhere.
function recallOn(n,day){const c=S[n];if(!c||!c.s)return 0;const t=Math.max(0,(day-(c.last||day))/DAY);return(1+F*t/c.s)**-W[20]}
function readiness(){const e=examDate();if(!e)return null;const day=Date.parse(e+'T09:00:00');return Math.round(100*D.cards.reduce((a,_,n)=>a+recallOn(n,day),0)/Math.max(1,N))}
// The exam plan (idea 3 of the teardown, after RemNote's scheduler), kept with the set on the account (and a copy here): the days they study (all
// seven unless they turn some off), the final review in the last 3 days (on unless turned off), and the daily goal.
// The goal is set once; when the cards still to learn need more a day than that, the page offers the new number
// instead of changing it quietly.
const P=()=>{try{return JSON.parse(localStorage.getItem(K+'-plan')||'{}')}catch(e){return{}}},setP=(p)=>{p.at=Date.now();localStorage.setItem(K+'-plan',JSON.stringify(p));planSend=p;push()};
const studyDay=(t)=>{const d=P().days;return!d||d[t.getDay()]!==0};
function studyDaysLeft(){const l=daysLeft(),t=new Date();t.setHours(12,0,0,0);let n=0;for(let k=0;k<l;k++)if(studyDay(new Date(t.getTime()+k*DAY)))n++;return Math.max(1,n)}
const localDay=()=>new Date().toLocaleDateString('en-CA');
const crunch=()=>{const l=daysLeft();return l>0&&l<=3&&P().final!==false};
const weakest=(list)=>{const day=Date.parse((examDate()||'2100-01-01')+'T09:00:00');return list.slice().sort((a,b)=>recallOn(a,day)-recallOn(b,day))};
let perNow=0;
function pace(){const e=examDate(),left=daysLeft();$('examIn').value=e;$('examChip').classList.toggle('on',Boolean(e));if(!e||!left){$('paceBox').hidden=true;return}
const p=P(),todo=D.cards.filter((_,n)=>!(S[n]&&S[n].s>=2)).length,sd=studyDaysLeft(),per=Math.ceil(todo/sd),when=new Date(e+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toLowerCase();perNow=per;
const some=p.days&&p.days.includes(0);$('paceBox').hidden=false;$('pace').textContent='exam '+when+', '+left+' day'+(left===1?'':'s')+' out. '+(crunch()?'crunch mode: your weakest cards come first.':!todo?'every card is known. keep them fresh until then.':!studyDay(new Date())?'today is a rest day in your plan.':'learn about '+per+' card'+(per===1?'':'s')+(some?' a study day':' a day')+' to be ready.');
if(!todo||crunch())$('catch').hidden=true;else if(!p.goal){if(heard)setP({...p,goal:per});$('catch').hidden=true}
else if(per>p.goal&&p.snooze!==localDay()){const behind=(per-p.goal)*sd;$('catchH').textContent='you are about '+behind+' card'+(behind===1?'':'s')+' behind';$('catchP').textContent='to be ready by the exam, learn '+per+' a '+(some?'study ':'')+'day instead of '+p.goal+' for the next '+sd+' '+(some?'study ':'')+'day'+(sd===1?'':'s')+'.';$('catch').hidden=false}
else $('catch').hidden=true;
const dd=$('days');dd.innerHTML='';'smtwtfs'.split('').forEach((c,k)=>{const b=document.createElement('button');b.type='button';b.className='chip'+((!p.days||p.days[k]!==0)?' on':'');b.textContent=c;b.setAttribute('aria-label',['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][k]);
b.onclick=()=>{const q=P(),d=q.days||[1,1,1,1,1,1,1];d[k]=d[k]===0?1:0;if(!d.some((x)=>x!==0))return;q.days=d;delete q.goal;setP(q);pace()};dd.append(b)});
$('finalChip').classList.toggle('on',p.final!==false)}
const ask=(n)=>termFirst?D.cards[n].front:D.cards[n].back,answer=(n)=>termFirst?D.cards[n].back:D.cards[n].front;
const size=(el,t)=>{el.classList.remove('m','sm');if(t.length>220)el.classList.add('sm');else if(t.length>90)el.classList.add('m')};
const shuffle=(a)=>{for(let x=a.length-1;x>0;x--){const y=Math.floor(Math.random()*(x+1));[a[x],a[y]]=[a[y],a[x]]}return a};
// Typed answers: case, punctuation, accents, a leading "the/a/an" and a (parenthetical) don't matter; a few typos are
// fine by length (none under 4 letters, 1 up to 7, 2 up to 14, then 1 per 6); numbers must be exact; and an answer
// closer to another card's answer than to this one is wrong (so "alkene" never passes for "alkane").
const norm=(t)=>String(t).normalize('NFKD').replace(/\\p{M}/gu,'').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu,' ').replace(/^(the|a|an) /,'').trim();
const bare=(t)=>norm(String(t).replace(/[(][^)]*[)]/g,' '));
function dist(a,b){if(a===b)return 0;const m=[];for(let x=0;x<=a.length;x++){m[x]=[x];for(let y=1;y<=b.length;y++)m[x][y]=x?Math.min(m[x-1][y]+1,m[x][y-1]+1,m[x-1][y-1]+(a[x-1]===b[y-1]?0:1)):y}return m[a.length][b.length]}
const budget=(len)=>len<4?0:len<8?1:len<15?2:Math.min(6,Math.floor(len/6));
const nums=(t)=>(norm(t).match(/[0-9]+/g)||[]).join(' ');
function grade(typed,n,want=answer){const t=norm(typed);if(!t)return 0;const a=want(n),forms=[...new Set([norm(a),bare(a)])].filter(Boolean);
if(nums(a)&&nums(typed)!==nums(a))return 0;const d=Math.min(...forms.map((f)=>dist(t,f)));if(d===0)return 2;
if(d>budget(bare(a).length||norm(a).length))return 0;const rival=order.some((x)=>x!==n&&norm(want(x))!==norm(a)&&dist(t,norm(want(x)))<=d);return rival?0:1}
// What learn can't fairly ask them to type: a formula (drawn, or left as typed because it could not be drawn), a
// question, or anything over 36 letters, where grade()'s typo allowance stops growing. "$5 and $10" is two prices.
const sayIt=(n)=>{const t=ask(n);return Boolean(askH(n))||(/[$][^$]+[$]|\\\\[(]/.test(t)&&!/[$][0-9][^$]*[ ][$][0-9]/.test(t))||/[?][ ]*$/.test(t)||(bare(t)||norm(t)).length>36};
// The typed answer over the right one, letter by letter: letters they typed that aren't in the answer are struck
// through, letters they left out are marked in the answer. A longest-common-subsequence match, ignoring case.
function diffView(typed,want){const a=String(typed),b=String(want),A=a.toLowerCase(),B=b.toLowerCase(),m=[];
for(let x=0;x<=a.length;x++){m[x]=[];for(let y=0;y<=b.length;y++)m[x][y]=x&&y?(A[x-1]===B[y-1]?m[x-1][y-1]+1:Math.max(m[x-1][y],m[x][y-1])):0}
const ta=[],tb=[];let x=a.length,y=b.length;while(x||y){if(x&&y&&A[x-1]===B[y-1]){ta.unshift([a[x-1],0]);tb.unshift([b[y-1],0]);x--;y--}else if(y&&(!x||m[x][y-1]>=m[x-1][y])){tb.unshift([b[y-1],1]);y--}else{ta.unshift([a[x-1],1]);x--}}
const wrap=document.createElement('div');wrap.className='diff';
const line=(label,parts,cls)=>{const l=document.createElement('span'),t=document.createElement('small');t.textContent=label;l.append(t);
parts.forEach(([ch,off])=>{if(!off)return l.append(ch);const e=document.createElement('i');e.className=cls;e.style.fontStyle='normal';e.textContent=ch;l.append(e)});wrap.append(l)};
if(a.length*b.length<=40000){line('you',ta,'x');line('answer',tb,'m')}else{const t=document.createElement('span');t.textContent='you typed: '+a;wrap.append(t)}return wrap}
function cheer(on){const c=$('cheer');c.hidden=!on;if(on){const m=c.firstChild;m.classList.remove('hop');void m.offsetWidth;m.classList.add('hop')}}
// When nothing is due: the next day a card comes back on this set, and how many come back that day.
function nextText(){const now=Date.now(),dues=D.cards.map((_,n)=>inCh(n)&&S[n]&&S[n].due).filter((t)=>t>now);if(!dues.length)return'';const day=(t)=>new Date(t).toLocaleDateString('en-CA'),first=day(Math.min(...dues)),k=dues.filter((t)=>day(t)===first).length;
const t0=new Date();t0.setHours(0,0,0,0);const n=Math.round((Date.parse(first+'T00:00:00')-t0.getTime())/DAY);return k+' card'+(k===1?' comes':'s come')+' back '+(n<=1?'tomorrow':n<7?'in '+n+' days':'on '+new Date(first+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}).toLowerCase())+'.'}
function knownCount(){return D.cards.filter((_,n)=>S[n]&&S[n].s>=2).length}
function sub(){$('sub').textContent=N+' card'+(N===1?'':'s')+' · '+knownCount()+' known'+(D.by==='dimpy'?' · made by dimpy':'')}
const KEYS={flip:'space flips, arrow keys sort.',
learn:'pick it, then type it. a typo or two is fine.',
match:'tap a term, then its match. a wrong pair adds a second.',
fall:'answer each card before it lands.',
board:'a right answer earns a piece to place.',
test:'answers show when you submit.'};
// Chapters (the names on the cards, in the order they first appear): none picked means the whole set. The pick is kept
// on this device and holds in every mode; the set's own numbers (known, ready, the exam plan) stay about the whole set.
const chOf=(n)=>D.cards[n].chapter||'',CHS=[...new Set(D.cards.map((c)=>c.chapter||''))];
let picked=new Set();try{picked=new Set(JSON.parse(localStorage.getItem(K+'-ch')||'[]').filter((x)=>CHS.includes(x)))}catch(e){}
const inCh=(n)=>!picked.size||picked.has(chOf(n));
function chapters(){const box=$('chaps');if(CHS.length<2){box.hidden=true;return}box.hidden=false;box.innerHTML='';
const chip=(label,count,on,pressed)=>{const b=document.createElement('button'),t=document.createElement('span'),c=document.createElement('small');b.type='button';b.className='chip'+(pressed?' on':'');b.setAttribute('aria-pressed',String(pressed));t.textContent=label;c.textContent=count;b.append(t,c);b.onclick=on;box.append(b)};
chip('all',N,()=>pickCh(null),!picked.size);
CHS.forEach((c)=>chip(c||'no chapter',D.cards.filter((_,n)=>chOf(n)===c).length,()=>pickCh(c),picked.has(c)))}
function pickCh(c){if(c===null)picked.clear();else if(!picked.delete(c))picked.add(c);if(picked.size===CHS.length)picked.clear();localStorage.setItem(K+'-ch',JSON.stringify([...picked]));all=false;chapters();if($('st').hidden){overview();return}$('gearDlg').close();build()}
function pool(){const p=order.filter((n)=>inCh(n)&&(all||mode!=='flip'||due(n)||crunch())&&(!onlyStar||(S[n]&&S[n].star)));return crunch()?weakest(p):p}
const askH=(n)=>termFirst?D.cards[n].fh:D.cards[n].bh,answerH=(n)=>termFirst?D.cards[n].bh:D.cards[n].fh;
function put(el,t,h){if(h){const s=document.createElement('span');s.innerHTML=h;el.append(s)}else el.append(t)}
function face(el,label,t,h){el.innerHTML='<small>'+label+'</small>';put(el,t,h);size(el,t)}
function build(list){gameStop();i=0;known=0;missed=[];U=[];cnt=[0,0,0,0,0];doneN=0;parked=false;clearTimeout(waitT);$('done').classList.remove('rvd');$('toSet').hidden=false;$('cl').className='pill l';sb(false);rvUi();cheer(false);$('missedList').innerHTML='';$('keys').textContent=KEYS[mode];$('chips').style.display=mode==='match'?'none':'';
$('test').hidden=true;if(mode==='match')return match();if(mode==='test')return test();$('grid').hidden=true;if(mode in GAMES)return gameScreen();
if(mode==='learn'){Lv={};seen={};rated={};roundNo=0;const mc=N>=3;(list||pool()).forEach((n)=>{Lv[n]=mc?0:1});return nextRound()}
q=list||pool();show()}
// Learn: rounds of 7, missed cards first, then ones picked right (typed in the very next round), then new ones.
function nextRound(){const left=Object.keys(Lv).map(Number).filter((n)=>Lv[n]<2);roundNo++;i=0;
const missedFirst=left.filter((n)=>seen[n]&&Lv[n]===0),half=left.filter((n)=>Lv[n]===1),fresh=left.filter((n)=>!seen[n]&&Lv[n]===0);
const line=[...missedFirst,...half,...fresh];q=shuffle((crunch()?weakest(line):line).slice(0,ROUND));show()}
// When a card comes back after each grade (idea 1 of the teardown, as Anki and RemNote show it): the same FSRS step
// spaced() takes, capped by the exam date, worked out without saving.
function nextIvl(n,g){const was=S[n]||{};return capIvl(review(was.s?was:null,g,Date.now())).ivl}
const backIn=(v)=>v<1?'again soon':v===1?'back tomorrow':'back in '+v+' days';
// Review (the chip in flashcards): the cards due now, then the new ones, graded again, hard, good or easy.
// Nothing is queued: what comes next is read from the cards' own state, so a grade or an undo can never skip or repeat one.
const GN=['','again','hard','good','easy'],isNew=(n)=>!(S[n]&&S[n].s),inStep=(n)=>Boolean(S[n]&&S[n].st),dueNow=(n)=>!isNew(n)&&S[n].due<=Date.now(),starOk=(n)=>inCh(n)&&(!onlyStar||Boolean(S[n]&&S[n].star));
const rvWant=()=>{const p=localStorage.getItem(K+'-rv');return p?p==='1':D.cards.some((_,n)=>dueNow(n))};
let rv=rvWant(),rvTouched=false,rvSend,cur=-1,shown=false,lockT=0,U=[],cnt=[0,0,0,0,0],doneN=0,parked=false,waitT=0;
const say=(t)=>{$('sr').textContent=t},plural=(n,a,b)=>n+' card'+(n===1?a:b);
// The bottom bar (the two buttons, or show answer and the grades): the body's sb class says it is on screen, so the
// phone layout pins it and lifts the toast over it only then.
function sb(on){$('sbar').hidden=!on;document.body.classList.toggle('sb',on)}
function rvQ(){const d=order.filter((n)=>starOk(n)&&dueNow(n)&&!inStep(n)).sort((a,b)=>S[a].due-S[b].due);return(crunch()?weakest(d):d).concat(order.filter((n)=>starOk(n)&&isNew(n)))}
const stepL=(ready)=>order.filter((n)=>starOk(n)&&inStep(n)&&(S[n].due<=Date.now())===ready).sort((a,b)=>S[a].due-S[b].due);
// The sync pill while review is on: says so when offline or when sends keep failing, and nothing otherwise.
const net=()=>!O?'':!navigator.onLine?'offline':fails>=3?'not synced':'',netUi=()=>{if(mode==='flip'&&rv)$('cl').textContent=net()};
// While Review is on, #sr says each grade, so the toast is not read out as well.
function rvUi(){const fl=mode==='flip',n=order.filter((k)=>inCh(k)&&dueNow(k)).length;$('rvChip').hidden=$('undo').hidden=!fl;$('toast').setAttribute('aria-live',fl&&rv?'off':'polite');$('st').querySelector('.fbar').classList.toggle('fl',fl);
$('rvChip').setAttribute('aria-pressed',String(rv));$('rvN').textContent=!rv&&n?(n>99?'99+':String(n)):'';$('rvDue').textContent=plural(n,'','s')+' due';
$('undo').style.visibility=rv?'':'hidden';$('undo').setAttribute('aria-disabled',String(!U.length))}
function rvShow(force,flipped){clearTimeout(waitT);const n=force??stepL(true)[0]??rvQ()[0]??-1,left=rvQ().length+stepL(true).length+stepL(false).length,total=doneN+left;cur=n;
$('bar').style.width=(total?Math.round(100*doneN/total):100)+'%';$('cl').className='pill off';$('cl').textContent=net();$('ck').textContent='';$('teach').hidden=true;
if(n<0)return rvEnd();
$('study').style.display='';$('done').style.display='none';sb(true);$('btns').hidden=true;$('pos').textContent=left===1?'last card':(doneN+1)+' of '+total;
const c=$('card'),f=c.querySelector('.f');c.className='card'+(flipped?' on':'');f.style.transition='none';void f.offsetWidth;f.style.transition='';c.classList.add('nx');
face($('front'),termFirst?'term':'definition',ask(n),askH(n));face($('back'),termFirst?'definition':'term',answer(n),answerH(n));$('star').className='star'+(S[n]&&S[n].star?' on':'');
const now=Date.now();for(const b of $('grades').children){const g=Number(b.dataset.g),ms=capIvl(sched(S[n],g,now)).due-now;b.querySelector('.iv').textContent=ivLabel(ms);b.setAttribute('aria-label',GN[g]+', next in '+ivSay(ms))}
shown=Boolean(flipped);$('showRow').hidden=shown;$('grades').hidden=!shown;if(shown)$('back').removeAttribute('aria-hidden');else $('back').setAttribute('aria-hidden','true');if(!$('st').hidden)(shown?$('grades'):$('showA')).focus({preventScroll:true})}
function reveal(){if(shown||cur<0||performance.now()<lockT)return;shown=true;$('card').classList.add('on');$('back').removeAttribute('aria-hidden');$('showRow').hidden=true;$('grades').hidden=false;$('grades').focus({preventScroll:true});say('answer shown. '+answer(cur))}
function rate(g){if(!shown||cur<0||performance.now()<lockT)return;const n=cur,was=S[n]?JSON.parse(JSON.stringify(S[n])):null,now=Date.now(),r=capIvl(sched(was,g,now));S[n]=keep(was,r,g,1,capDays());
try{save()}catch(e){if(was)S[n]=was;else delete S[n];say("couldn't save that grade.");return toast("couldn't save that grade.",6000,'try again',()=>rate(g))}
const e={n,was,t:now,g,s:r.s};pushU(U,e);if(g>2)crewCount(n,e);else if(g===1)crewOut(n,false,e);cnt[g]++;doneN++;lockT=performance.now()+250;pace();rvUi();toast('graded '+GN[g]+'.',6000,'undo',undo);rvShow();
say(GN[g]+'. '+(g===1?'back in ':'next in ')+ivSay(r.due-now)+'. '+(cur<0?$('dh').textContent:($('pos').textContent==='last card'?'last card. ':'card '+$('pos').textContent+'. ')+ask(cur)))}
// Undo (the top bar, the toast or Z), up to the last 10 grades: the card goes back to exactly what it was, flipped, to
// grade again, and its review is marked undone so no sync brings it back. Refused if the card changed since (another
// device, or another tab of this browser, graded it, or a sync replayed another device's review into it). The ring
// sits on good, as after show answer, and space or enter grades good.
function undo(){if(!rv)return;const e=U.pop();rvUi();if(!e)return;let L=S[e.n];try{L=JSON.parse(localStorage.getItem(K)||'{}')[e.n]}catch(x){}
if(!S[e.n]||S[e.n].last!==e.t||S[e.n].s!==e.s||!L||L.last!==e.t){say("can't undo. that card changed.");return toast("can't undo. that card changed.",4000)}
const was=S[e.n],marks=(was.log||[]).filter((x)=>x[1]===0),u=unkeep(e.was,e.t);u.log=[...u.log.filter((x)=>!marks.some((y)=>y[0]===x[0])),...marks].sort((a,b)=>a[0]-b[0]).slice(-LOGN);S[e.n]=u;
try{save()}catch(x){S[e.n]=was;U.push(e);rvUi();say("couldn't undo that.");return toast("couldn't undo that.",6000,'try again',undo)}
e.off=true;cnt[e.g]--;doneN--;parked=false;pace();rvUi();toast('undone. grade it again.',4000);rvShow(e.n,true);say('undone. card '+$('pos').textContent+' is back.')}
// The end of a review: "almost done." while cards in a step wait to come back, else what is next, the session's grades and readiness.
function rvEnd(){const now=Date.now();$('study').style.display='none';sb(false);$('done').style.display='block';$('done').classList.add('rvd');cheer(false);$('missedList').innerHTML='';$('pos').textContent='';
if(stepL(true).length||stepL(false).length){parked=true;return rvWait()}parked=false;
const fut=D.cards.map((_,k)=>inCh(k)&&!isNew(k)&&S[k].due).filter((t)=>t>now),lines=[];
if(fut.length)lines.push('next card due in '+ivLabel(Math.min(...fut)-now)+'.');
if(doneN)lines.push('again '+cnt[1]+' · hard '+cnt[2]+' · good '+cnt[3]+' · easy '+cnt[4]);
if(examDate()&&daysLeft()>0&&D.cards.some((_,k)=>!isNew(k)))lines.push('readiness about '+readiness()+'%');
$('dh').textContent=doneN?'done for now.':'nothing due right now.';$('dp').textContent=lines.join(NL);const m=$('more');m.style.display='';$('toSet').hidden=Boolean(doneN);$('rvB').hidden=!doneN;
if(doneN){m.textContent='back to the set';m.onclick=()=>$('close').click()}else{m.textContent='browse cards';m.onclick=browse}
say($('dh').textContent+' '+(lines[0]||''))}
function rvWait(){clearTimeout(waitT);if(!parked)return;const r=stepL(true),w=stepL(false),m=$('more');$('dh').textContent='almost done.';m.style.display='';$('rvB').hidden=true;$('toSet').hidden=false;
if(!r.length&&!w.length){parked=false;return rvShow()}
if(r.length){$('dp').textContent=plural(r.length,' is','s are')+' ready.';m.textContent='show it';m.onclick=()=>{parked=false;rvShow()};return}
const t=S[w[0]].due-Date.now();$('dp').textContent=(w.length===1?'1 card comes back in ':w.length+' cards are waiting. the first comes back in ')+(t<MIN?'under a minute':ivLabel(t))+'.';m.textContent='show it now';m.onclick=()=>{parked=false;rvShow(w[0])};waitT=setTimeout(rvWait,Math.min(1e4,t+30))}
// Review on or off: saved for this set (here and on the account). Nothing about any card changes. ver moves so an
// answer to a send already on its way can't undo the choice. Turned on, focus goes to show answer, so the next space
// shows the answer instead of pressing the chip again.
function setRv(on,chip){rv=on;brw=false;rvTouched=true;localStorage.setItem(K+'-rv',on?'1':'0');rvSend=on;ver++;push();U=[];cnt=[0,0,0,0,0];doneN=0;parked=false;clearTimeout(waitT);rvUi();
if(on){rvShow();say('review on. '+$('rvDue').textContent+'.')}else{show();toast('review off. your grades are saved.',4000);if(chip)$('rvChip').focus()}}
// "browse cards" on Review's end panels: the whole set to flip through, with Review off. The two buttons read previous
// and next and only move, so browsing never changes when a card comes back. It ends
// when Review goes on, the mode changes, study is pressed on the set page, or "study all again" starts a round.
const browse=()=>{all=true;setRv(false);brw=true;build()};
// The next step after a round (idea 2 of the teardown): the mode they have not tried yet this visit, then the next one.
const NAMES={flip:'flashcards',learn:'learn',match:'match',fall:'falling cards',board:'clear the board',test:'test'},tried=new Set(['flip']);
function nextOf(){const a=['flip','learn','match','test','fall','board'].filter((m)=>m!==mode&&playable(m));return a.find((m)=>!tried.has(m))||a[0]}
function setMode(m){mode=m;brw=false;tried.add(m);markMode(m);clearInterval(timer);build();scrollTo(0,0);
if(!$('st').hidden){rise($('card'),$('grid'),$('test'),$('done'));$('mName').textContent=NAMES[m];localStorage.setItem(K+'-mode',m);modeSend=m;push();history.replaceState({st:true},'','?m='+MURL[m])}}
function missedList(list){const box=$('missedList');box.innerHTML='';if(!list.length)return;const h=document.createElement('p');h.className='mh';h.textContent='the ones you missed';box.append(h);
[...new Set(list)].forEach((n)=>{const r=document.createElement('div'),a=document.createElement('span'),b=document.createElement('span');r.className='trow mrow';put(a,D.cards[n].front,D.cards[n].fh);put(b,D.cards[n].back,D.cards[n].bh);r.append(a,b);box.append(r)})}
function ladder(main){const nm=nextOf(),b=$('nextMode');b.textContent='next: '+NAMES[nm];b.onclick=()=>setMode(nm);b.className=main?'':'go';
if(examDate()&&daysLeft()>0)$('dp').textContent+=' about '+readiness()+'% ready for the exam.'}
// Learn's second step for a sayIt card: the question alone, show answer (or a tap on the card), then how it went. told
// is whether the answer is out. The short lock keeps a double tap from pressing what comes up under the finger.
let told=false;const saying=()=>mode==='learn'&&i<q.length&&Lv[q[i]]===1&&sayIt(q[i]);
function sayShow(n){sb(true);$('showRow').hidden=false;$('back').setAttribute('aria-hidden','true');$('again').firstChild.data='still learning';$('got').firstChild.data='know it';$('again').disabled=false;$('againIn').textContent=$('gotIn').textContent='';
lockT=performance.now()+250;if(!$('st').hidden){$('showA').focus({preventScroll:true});say(ask(n))}}
function tell(){if(told||performance.now()<lockT)return;told=true;lockT=performance.now()+250;const n=q[i],h=document.createElement('p');put(h,ask(n),askH(n));$('back').querySelector('small').after(h);$('card').classList.add('on');$('back').removeAttribute('aria-hidden');$('showRow').hidden=true;$('btns').hidden=false;$('btns').focus({preventScroll:true});say('answer shown. '+answer(q[i]))}
function sayDone(ok){if(told&&saying()&&performance.now()>=lockT)step(ok)}
function show(){told=false;if(mode==='flip'&&rv)return rvShow();
$('done').classList.remove('rvd');$('toSet').hidden=false;$('cl').className='pill l';$('back').removeAttribute('aria-hidden');$('showRow').hidden=$('grades').hidden=true;rvUi();
const c=$('card'),f=c.querySelector('.f');c.className='card'+(saying()?' say':mode==='learn'?' learn':'');f.style.transition='none';void f.offsetWidth;f.style.transition='';busy=false;
['btns','opts','typed','fb','retype'].forEach((x)=>$(x).hidden=true);
const has=i<q.length;$('done').style.display=has?'none':'block';$('study').style.display=has?'':'none';sb(mode==='flip'&&has);sub();
if(mode==='learn'){const t=Object.keys(Lv).length,m=Object.values(Lv).filter((v)=>v>=2).length;$('bar').style.width=(t?Math.round(100*m/t):100)+'%';$('pos').textContent=t&&m<t?'round '+roundNo:'';$('cl').textContent='learning '+(t-m);$('ck').textContent='mastered '+m;
if(!has){cheer(t>0&&m===t);if(m<t){$('dh').textContent='round '+roundNo+' done';$('dp').textContent=m+' of '+t+' mastered. the ones you missed come first next round.';$('more').textContent='next round';$('more').style.display='';$('more').onclick=nextRound;$('all').style.display='none';ladder(true)}
else{$('dh').textContent=t?'you learned all '+t:'nothing to learn';$('dp').textContent='nice. flashcards mode brings each one back right before you would forget it.';$('more').style.display='none';$('all').style.display='';ladder(false)}return}}
else{$('bar').style.width=(q.length?Math.round(100*i/q.length):100)+'%';$('pos').textContent=has?(i+1)+' / '+q.length:'';$('cl').textContent=brw?'':'still learning '+missed.length;$('ck').textContent=brw?'':'know '+known;
if(!has){const n=known+missed.length;cheer(n>0&&known/n>=0.8);$('all').style.display='';$('more').textContent='study the '+missed.length+' you missed';$('more').onclick=()=>build(missed.slice());
$('dh').textContent=n?(missed.length?'you knew '+known+' of '+n:'you knew all '+n):(onlyStar?'no starred cards due':'all caught up');$('dp').textContent=missed.length?'the ones you missed come back sooner. go again while they are fresh?':(nextText()||'come back later and the ones due will be waiting.');$('more').style.display=missed.length?'':'none';missedList(missed);ladder(missed.length>0);return}}
const n=q[i];seen[n]=roundNo||1;face($('front'),termFirst?'term':'definition',ask(n),askH(n));face($('back'),termFirst?'definition':'term',answer(n),answerH(n));
$('star').className='star'+(S[n]&&S[n].star?' on':'');
$('teach').hidden=!(D.teach&&O&&mode==='flip');$('teachForm').hidden=true;$('teachOut').hidden=true;$('teachText').value='';
if(mode==='flip'){$('btns').hidden=false;$('hint').textContent='tap to flip. swipe right if you knew it, left if not';$('again').firstChild.data=brw?'previous':'still learning';$('got').firstChild.data=brw?'next':'know it';$('again').disabled=brw&&!i;$('againIn').textContent=brw?'':backIn(nextIvl(n,1));$('gotIn').textContent=brw?'':backIn(nextIvl(n,3));return}
if(saying())return sayShow(n);
if(Lv[n]<1){$('opts').hidden=false;$('hint').textContent='pick the answer';choices(n)}else{face($('front'),termFirst?'definition':'term',answer(n),answerH(n));$('typed').hidden=false;$('ans').placeholder='type the '+(termFirst?'term':'definition');$('ans').value='';setTimeout(()=>$('ans').focus(),50)}}
// Wrong choices, for learn and the games: other cards' answers, never one equal to or inside the right one, closest in length and words, a bit random.
function wrongs(n,ok=()=>true){const a=answer(n),na=norm(a),wa=new Set(na.split(' '));
const score=(x)=>{const b=norm(answer(x));return-Math.abs(b.length-na.length)/Math.max(na.length,1)+b.split(' ').filter((w)=>wa.has(w)).length*0.15+Math.random()*0.3};
const others=order.filter((x)=>{const b=norm(answer(x));return x!==n&&ok(x)&&b&&b!==na&&!na.includes(b)&&!b.includes(na)}).map((x)=>[x,score(x)]).sort((p,r)=>r[1]-p[1]);
const picked=[];const used=new Set();for(const [x] of others){const b=norm(answer(x));if(used.has(b))continue;used.add(b);picked.push(x);if(picked.length===3)break}return picked}
function choices(n){const p=shuffle(wrongs(n).concat(n));$('opts').innerHTML='';p.forEach((x,k)=>{const b=document.createElement('button');b.innerHTML='<i>'+(k+1)+'</i>';put(b,answer(x),answerH(x));b.onclick=()=>pick(b,x===n,p.indexOf(n));$('opts').append(b)})}
function pick(b,ok,r){if(busy)return;busy=true;b.className=ok?'right':'wrong';if(!ok)$('opts').children[r].className='right';setTimeout(()=>step(ok),ok?500:1300)}
// A right answer moves a card up a step (picked, then typed or said = mastered); a miss moves it down one and brings it back
// 2 to 5 cards later in this round. Spaced review gets one rating per card per session: Again at its first miss,
// Good when mastered with no miss.
function step(ok){const n=q[i];if(ok){Lv[n]=Math.min(2,Lv[n]+1);if(Lv[n]===2){crewCount(n);if(!rated[n]){rated[n]=1;spaced(n,true)}}}
else{Lv[n]=Math.max(N>=3?0:1,Lv[n]-1);if(!rated[n]){rated[n]=1;spaced(n,false)}q.splice(Math.min(i+2+Math.floor(Math.random()*4),q.length),0,n)}i++;show()}
function verdict(score,typed){const n=q[i],ok=score>0;busy=true;$('typed').hidden=true;$('fb').hidden=false;$('right').hidden=ok||!typed;$('vd').className='verdict '+(ok?'good':'bad');$('vd').innerHTML='';
const head=document.createElement('div');head.textContent=ok?(score===2?'got it':'close enough. it is:'):(typed?'not quite. the answer:':'the answer:');$('vd').append(head);
if(score!==2){const b=document.createElement('b');put(b,ask(n),askH(n));$('vd').append(b)}
if(!ok&&typed)$('vd').append(diffView(typed,ask(n)))
// After a miss, typing the right answer once is what unlocks continue (like Quizlet and Knowt); "i was right" skips it.
const lock=!ok;$('retype').hidden=!lock;$('next').disabled=lock;$('re').value='';
$('re').oninput=()=>{const good=grade($('re').value,n,ask)>0;$('re').className=good?'ok':'';$('next').disabled=!good};
$('retype').onsubmit=(e)=>{e.preventDefault();if(!$('next').disabled)step(false)};
$('next').onclick=()=>step(ok);$('right').onclick=()=>step(true);setTimeout(()=>(lock?$('re'):$('next')).focus(),30)}
$('typed').onsubmit=(e)=>{e.preventDefault();if(busy)return;const t=$('ans').value.trim();if(!t)return;verdict(grade(t,q[i],ask),t)};
$('idk').onclick=()=>verdict(0,'');
function test(list){['study','done'].forEach((x)=>$(x).style.display='none');$('grid').hidden=true;const f=$('test');f.hidden=false;f.innerHTML='';window.scrollTo(0,0);
const cards=list||(crunch()?shuffle(pool().slice(0,20)):shuffle(pool().slice()).slice(0,20)),kinds=N>=4?['mc','tf','typed']:['tf','typed'];
$('bar').style.width='0%';$('pos').textContent=cards.length+' question'+(cards.length===1?'':'s');$('cl').textContent='';$('ck').textContent='';
const qs=cards.map((n,k)=>{let kind=kinds[k%kinds.length];if(kind==='typed'&&askH(n))kind=N>=4?'mc':'tf';const box=document.createElement('div');box.className='tq';const h=document.createElement('h3'),pr=document.createElement('p');box.append(h,pr);
const qd={n,kind,box};const opt=(name,value,label,html)=>{const l=document.createElement('label'),r=document.createElement('input'),sp=document.createElement('span');r.type='radio';r.name=name;r.value=value;put(sp,label,html);l.append(r,sp);box.append(l)};
if(kind==='mc'){h.textContent=(k+1)+'. pick the '+(termFirst?'definition':'term');put(pr,ask(n),askH(n));
const others=shuffle(order.filter((x)=>x!==n&&norm(answer(x))!==norm(answer(n)))).slice(0,3);shuffle(others.concat(n)).forEach((x)=>opt('q'+k,String(x),answer(x),answerH(x)))}
else if(kind==='tf'){const truth=Math.random()<0.5||N<2,other=truth?n:shuffle(order.filter((x)=>x!==n&&norm(answer(x))!==norm(answer(n))))[0];qd.truth=truth||other===undefined;
h.textContent=(k+1)+'. true or false';put(pr,ask(n),askH(n));pr.append('  →  ');put(pr,answer(qd.truth?n:other),answerH(qd.truth?n:other));opt('q'+k,'t','true');opt('q'+k,'f','false')}
else{h.textContent=(k+1)+'. type the '+(termFirst?'term':'definition');put(pr,answer(n),answerH(n));const t=document.createElement('input');t.type='text';t.autocomplete='off';t.setAttribute('autocapitalize','off');t.spellcheck=false;box.append(t);qd.input=t}
f.append(box);return qd});
const answered=()=>{const k=qs.filter((qd,x)=>qd.kind==='typed'?qd.input.value.trim():f.querySelector('input[name=q'+x+']:checked')).length;$('bar').style.width=Math.round(100*k/qs.length)+'%';$('pos').textContent='answered '+k+' of '+qs.length};f.oninput=answered;f.onchange=answered;answered();
const go=document.createElement('button');go.className='go';go.type='submit';go.textContent='submit';const row=document.createElement('div');row.className='row';row.append(go);f.append(row);
f.onsubmit=(e)=>{e.preventDefault();let right=0;const wrong=[];
qs.forEach((qd,k)=>{const pick=f.querySelector('input[name=q'+k+']:checked');let ok;
if(qd.kind==='mc')ok=pick&&Number(pick.value)===qd.n;else if(qd.kind==='tf')ok=pick&&(pick.value==='t')===qd.truth;else ok=grade(qd.input.value,qd.n,ask)>0;
qd.box.classList.add(ok?'ok':'no');qd.box.querySelectorAll('input').forEach((x)=>{x.disabled=true});spaced(qd.n,Boolean(ok));
if(ok)right++;else{wrong.push(qd.n);const fix=document.createElement('div');fix.className='fix';fix.append('answer: ');const b=document.createElement('b');
if(qd.kind==='typed')b.textContent=ask(qd.n);else if(qd.kind==='tf'&&qd.truth)b.textContent='true';else{if(qd.kind==='tf')b.append('false, it is ');put(b,answer(qd.n),answerH(qd.n))}fix.append(b);
if(qd.kind==='typed'&&qd.input.value.trim())fix.append(diffView(qd.input.value.trim(),ask(qd.n)));qd.box.append(fix)}});
row.remove();const sc=document.createElement('div');sc.className='score';const h2=document.createElement('h2');h2.textContent=right+' of '+qs.length+' right';
if(right/qs.length>=0.8){const m=document.createElement('div');m.innerHTML=MASCOT_SVG;m.firstChild.classList.add('hop');sc.append(m.firstChild)}
const pp=document.createElement('p');pp.textContent=wrong.length?'the ones you missed come back sooner in flashcards and learn.':'clean sweep.';sc.append(h2,pp);
const r2=document.createElement('div');r2.className='row';r2.style.flexDirection='column';
if(wrong.length){const again=document.createElement('button');again.type='button';again.className='go';again.textContent='retake the '+wrong.length+' you missed';again.onclick=()=>test(shuffle(wrong.slice()));r2.append(again)}
const fresh=document.createElement('button');fresh.type='button';fresh.textContent='new test';fresh.onclick=()=>test();r2.append(fresh);const nm=nextOf(),nb=document.createElement('button');nb.type='button';nb.textContent='next: '+NAMES[nm];nb.onclick=()=>setMode(nm);r2.append(nb);sc.append(r2);f.prepend(sc);
$('bar').style.width=Math.round(100*right/qs.length)+'%';window.scrollTo(0,0)}}
// Match: up to 6 pairs on a grid, tap one then its partner; a wrong pair adds a second. Best time kept on this device.
let mt=0,pen=0,firstTile=null,left=0,timer=null,mMiss=new Set();
function match(){['study','done'].forEach((x)=>$(x).style.display='none');$('grid').hidden=false;$('grid').innerHTML='';clearInterval(timer);
const set=shuffle(pool().slice()).slice(0,6);left=set.length;pen=0;firstTile=null;mMiss=new Set();
const tiles=shuffle(set.flatMap((n)=>[[n,D.cards[n].front,D.cards[n].fh,'back'],[n,D.cards[n].back,D.cards[n].bh,'front']]));
tiles.forEach(([n,t,h,other])=>{const b=document.createElement('button');b.className='tile';put(b,t,h);b.dataset.n=n;b.dataset.other=other;b.onclick=()=>tap(b);$('grid').append(b)});
const best=Number(localStorage.getItem(K+'-best'))||0;$('cl').textContent=best?'best '+(best/10).toFixed(1)+'s':'';$('ck').textContent=left+' pair'+(left===1?'':'s');$('bar').style.width='0%';
$('pos').textContent='0.0s';mt=Date.now();timer=setInterval(()=>{$('pos').textContent=((Date.now()-mt)/1000+pen).toFixed(1)+'s'},100)}
// For a crew's deck: a pair found on the first try is right, unless it was the only one left. A wrong pair is a miss of the
// card tapped first, but not when both tiles are the same side, or when the tile holds the very words it was looking for.
function matched(n,other,m,side){if(n===m){if(left>1&&!mMiss.has(n))crewOut(n,true)}else if(other!==side&&D.cards[n][other]!==D.cards[m][other]){mMiss.add(n);crewOut(n,false)}}
function tap(b){if(b.classList.contains('gone')||b===firstTile)return;if(!firstTile){firstTile=b;b.classList.add('sel');return}
const a=firstTile;firstTile=null;a.classList.remove('sel');matched(Number(a.dataset.n),a.dataset.other,Number(b.dataset.n),b.dataset.other);
if(a.dataset.n===b.dataset.n){[a,b].forEach((x)=>{x.classList.add('ok');setTimeout(()=>x.classList.add('gone'),220)});left--;$('ck').textContent=left+' pair'+(left===1?'':'s');$('bar').style.width=Math.round(100*(1-left/($('grid').children.length/2)))+'%';
if(!left){clearInterval(timer);const t=Math.round(((Date.now()-mt)/1000+pen)*10),best=Number(localStorage.getItem(K+'-best'))||0;if(!best||t<best)localStorage.setItem(K+'-best',String(t));
$('grid').hidden=true;$('done').style.display='block';cheer(!best||t<best);$('dh').textContent=(t/10).toFixed(1)+' seconds';$('dp').textContent=!best||t<best?'new best on this set.':'your best is '+(best/10).toFixed(1)+'s.';$('more').textContent='play again';$('more').style.display='';$('more').onclick=match;$('all').style.display='none';ladder(true)}}
else{pen+=1;[a,b].forEach((x)=>{x.classList.add('bad');setTimeout(()=>x.classList.remove('bad'),450)})}}
function mark(ok){if(brw){i+=ok?1:-1;return show()}const n=q[i];spaced(n,ok);if(ok)known++;else missed.push(n);i++;show()}
function fly(ok){if(busy||i>=q.length||mode!=='flip'||(brw&&!ok&&!i))return;busy=true;$('card').classList.add(ok?'out-r':'out-l');setTimeout(()=>mark(ok),200)}
const flip=()=>{if(saying()){if(!told)return tell()}else if(mode!=='flip')return;else if(rv&&!shown)return reveal();$('card').classList.toggle('on')};
$('card').onclick=flip;$('star').onclick=(e)=>{e.stopPropagation();const n=mode==='flip'&&rv?cur:q[i],s=S[n]||{};s.star=!s.star;S[n]=s;save();$('star').className='star'+(s.star?' on':'')};
let x0=null;$('card').addEventListener('touchstart',(e)=>{x0=e.touches[0].clientX},{passive:true});
$('card').addEventListener('touchend',(e)=>{if(x0===null||mode!=='flip'||rv)return;const dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>70){e.preventDefault();fly(dx>0)}});
document.onkeydown=(e)=>{if(['TEXTAREA','INPUT'].includes(e.target.tagName)||(e.target.closest&&e.target.closest('button,a,select,summary')&&(e.key===' '||e.key==='Enter'))||$('st').hidden||document.querySelector('dialog[open]'))return;if(e.key==='Escape'){$('close').click();return}
if(saying()){if(e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key===' '||e.key==='Enter'){e.preventDefault();tell()}else if(e.key==='1'||e.key==='2')sayDone(e.key==='2');return}
if(mode==='learn'){if(!$('opts').hidden&&/^[1-4]$/.test(e.key)){const b=$('opts').children[Number(e.key)-1];if(b)b.click()}else if(e.key==='Enter'&&!$('fb').hidden&&!$('next').disabled){e.preventDefault();$('next').click()}return}
if(mode!=='flip')return;const k=e.key.toLowerCase(),cm=e.ctrlKey||e.metaKey;
if(rv&&k==='z'&&!e.shiftKey&&!e.repeat&&!e.altKey){e.preventDefault();return undo()}
if(!e.repeat&&!e.isComposing&&!e.altKey&&!cm&&k==='r')return setRv(!rv);
// Review: space or enter shows the answer, and pressed again grades good (as in Anki), after an undo too; 1 to 4
// grade. A held key does nothing.
if(rv){if(e.repeat||e.isComposing||e.altKey||cm)return;if(k===' '||k==='enter'){e.preventDefault();if(shown)rate(3);else reveal()}else if(/^[1-4]$/.test(k))rate(Number(k));return}
if(e.key===' '||e.key==='Enter'){e.preventDefault();flip()}else if(e.key==='ArrowRight')fly(true);else if(e.key==='ArrowLeft')fly(false)};
$('teachOpen').onclick=()=>{$('teachForm').hidden=false;$('teachText').focus()};
$('teachForm').onsubmit=async(e)=>{e.preventDefault();const t=$('teachText').value.trim();if(t.length<8)return;$('teachGo').disabled=true;const o=$('teachOut');o.hidden=false;o.className='verdict';o.textContent='checking...';
try{const r=await fetch((D.api||location.pathname)+'/teach',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({o:O,n:q[i],text:t})});const j=r.ok?await r.json():null;
const why={week:'that was your 5th this week on free. basic and high have no limit.',day:'that is the most for today. try again tomorrow.',off:'not available yet.',short:'say a bit more.'};
if(j&&j.ok){o.className='verdict '+(j.score===2?'good':j.score===1?'part':'bad');o.textContent=(j.score===2?'you got it. ':j.score===1?'partly. ':'not quite. ')+j.feedback}else o.textContent=(j&&why[j.why])||'could not check that right now. try again in a bit.'}catch(err){o.textContent='could not check that right now. try again in a bit.'}$('teachGo').disabled=false};
$('got').onclick=()=>mode==='learn'?sayDone(true):fly(true);$('again').onclick=()=>mode==='learn'?sayDone(false):fly(false);
$('rvChip').onclick=()=>setRv(!rv,true);$('showA').onclick=()=>mode==='learn'?tell():reveal();$('undo').onclick=undo;$('rvB').onclick=browse;$('grades').onclick=(e)=>{const b=e.target.closest('.grade');if(b)rate(Number(b.dataset.g))};
$('all').onclick=()=>{all=true;brw=false;build()};
$('reset').onclick=()=>{if(!confirm('reset your progress on this set?'))return;for(const k in S)S[k]={star:S[k].star};resetSend=Date.now();save();all=false;build()};
$('stars').onclick=()=>{onlyStar=!onlyStar;$('stars').classList.toggle('on',onlyStar);all=onlyStar||all;build()};
$('side').onclick=()=>{termFirst=!termFirst;$('side').textContent='answer with: '+(termFirst?'definition':'term');$('side').classList.toggle('on',!termFirst);if(brw)show();else build(mode==='flip'?q.slice(i):undefined)};
if($('visChip'))$('visChip').onclick=()=>{const p=$('visPanel'),open=p.hidden;p.hidden=!open;$('visChip').setAttribute('aria-expanded',String(open));$('visChip').classList.toggle('on',open)};
$('shuf').onclick=()=>{shuffled=!shuffled;$('shuf').classList.toggle('on',shuffled);if(shuffled)shuffle(order);else order.sort((a,b)=>a-b);build()};
$('modes').onclick=(e)=>{const m=e.target.dataset&&e.target.dataset.m;if(!m)return;if(m==='play'){if($('st').hidden)return pickGame(lastGame());mark(lastGame());if(!isGame(mode))$('games').querySelectorAll('.on').forEach((b)=>{b.className='chip';b.setAttribute('aria-pressed','false')});return}if($('st').hidden)return start(m);$('gearDlg').close();if(m!==mode)setMode(m)};
$('planBtn').onclick=()=>{const o=$('planPanel').hidden;$('planPanel').hidden=!o;$('planBtn').setAttribute('aria-expanded',String(o))};
$('finalChip').onclick=()=>{const p=P();p.final=p.final===false;setP(p);pace();build()};
$('catchYes').onclick=()=>{setP({...P(),goal:perNow});pace()};$('catchNo').onclick=()=>{setP({...P(),snooze:localDay()});pace()};
$('examIn').onchange=()=>{const v=$('examIn').value;const p0=P();delete p0.goal;setP(p0);if(v)localStorage.setItem(K+'-exam',v);else localStorage.removeItem(K+'-exam');examSend=v||'';pace();if(!$('ov').hidden)overview();push()};
// One card a line, front, tab, back: Quizlet and Knowt take it pasted, Anki imports it as a file (File, Import).
// Anki's MathJax wants backslash-bracket and backslash-paren around math, not dollar signs (ANKI_JS below).
const flat=(s)=>s.split(TAB).join(' ').split(NL).join(' '),lines=()=>D.cards.map((c)=>flat(c.front)+TAB+flat(c.back)).join(NL);
${ANKI_JS}
$('anki').onclick=()=>ankiFile(D.title,D.cards);
$('exp').onclick=()=>{$('out').hidden=false;const t=lines();$('ta').value=t;$('ta').select();navigator.clipboard&&navigator.clipboard.writeText(t).then(()=>{toast('copied. paste it into quizlet or knowt')},()=>{})};
${GAMES_JS}
// The overview and the focus screen. ?m= in the address says which: flashcards, learn, match, fall, board, test, or last (the mode
// used last on this device). The close button and the back gesture return to the overview.
const MURL={flip:'flashcards',learn:'learn',match:'match',fall:'fall',board:'board',test:'test'},UMODE={flashcards:'flip',learn:'learn',match:'match',fall:'fall',board:'board',test:'test'};
const lastMode=()=>{const m=localStorage.getItem(K+'-mode');return MURL[m]&&playable(m)?m:'flip'};
// Going into the study screen and back fades one into the other (the browser's view transition, where it has one) and the
// new screen rises into place (the CSS above), instead of cutting. Only a tap or click does that. The first draw of the page
// and the back gesture swap at once: the browser animates a back gesture itself. Reduced motion swaps at once too.
const calm=matchMedia('(prefers-reduced-motion:reduce)');let swapSoft=false,drawn=false;
function rise(...els){if(calm.matches)return;els.forEach((e)=>{if(e&&e.offsetParent&&e.animate)e.animate([{opacity:0,transform:'translateY(.75rem)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.16,1,.3,1)'})})}
function view(st,toHistory){const soft=swapSoft||toHistory;swapSoft=false;
const swap=()=>{$('ov').hidden=st;$('st').hidden=!st;document.body.classList.toggle('focus',st);
if(st){$('chapGear').append($('chaps'));$('modesGear').append($('modes'),$('games'));markMode(mode);$('chipsGear').append($('chips'));$('mName').textContent=NAMES[mode];localStorage.setItem(K+'-mode',mode);modeSend=mode;push();gameFocus()}else{clearInterval(timer);gameStop();$('chapHome').append($('chaps'));$('modesHome').append($('modes'),$('games'));$('chipsHome').append($('chips'));U=[];parked=false;clearTimeout(waitT);crewSend();overview()}
scrollTo(0,0)};
if(drawn&&soft&&document.startViewTransition&&!calm.matches){const h=document.documentElement,t=(h.classList.add('vt-focus'),document.startViewTransition(swap));t.ready.catch(()=>{});t.finished.catch(()=>{}).then(()=>h.classList.remove('vt-focus'))}else swap();
if(toHistory)history.pushState({st},'',st?'?m='+MURL[mode]:location.pathname)}
function start(m){brw=false;sel=null;if(m!==mode)setMode(m);else build();view(true,true)}
// Due counts cards studied before and due now; cards never studied are counted as new, not due.
function overview(){const k=knownCount(),d=D.cards.filter((_,n)=>dueNow(n)).length,nw=D.cards.filter((_,n)=>isNew(n)).length;$('oKnown').innerHTML='';$('oKnown').append(k+' ');const s1=document.createElement('small');s1.textContent='of '+N+' known';$('oKnown').append(s1);$('oKnownM').style.width=Math.round(100*k/Math.max(1,N))+'%';
$('oDue').innerHTML='';$('oDue').append(d+' ');const s2=document.createElement('small');s2.textContent='due';$('oDue').append(s2);$('oMin').textContent=d?'about '+Math.max(1,Math.round(d/3))+' minute'+(Math.max(1,Math.round(d/3))===1?'':'s'):'nothing due. '+(nw?nw+' new card'+(nw===1?'':'s')+' to learn.':nextText()||'come back later.');
const on=examDate()&&daysLeft()>0,rb=$('oReadyB');rb.innerHTML='';rb.append(on?readiness()+'% ':'no exam ');const s3=document.createElement('small');s3.textContent=on?'ready':'yet';rb.append(s3);
$('oReady').textContent=on?'':examDate()?'that exam has passed. pick the next one.':'add your exam date and cramdeck paces you to it.';
const pick=sel||lastMode();markMode(pick);$('go').textContent=(isGame(pick)?'play':'study')+(picked.size?(picked.size===1?' this chapter':' '+picked.size+' chapters'):'')+(isGame(pick)?' ':': ')+NAMES[pick];chapters();terms()}
function terms(){const box=$('terms');box.innerHTML='';const g={learn:[],none:[],known:[]};D.cards.forEach((_,n)=>{if(!inCh(n))return;const s=S[n];(s&&s.s>=2?g.known:s&&s.s?g.learn:g.none).push(n)});const studied=g.learn.length+g.known.length>0;
[['learn','still learning'],['none','not studied yet'],['known','known']].forEach(([k,label])=>{if(!g[k].length)return;if(studied){const h=document.createElement('h3');h.className='tg '+k;h.textContent=label+' ('+g[k].length+')';box.append(h)}
g[k].forEach((n)=>{const r=document.createElement('div'),a=document.createElement('span'),b=document.createElement('span'),st=document.createElement('button');r.className='trow';put(a,D.cards[n].front,D.cards[n].fh);put(b,D.cards[n].back,D.cards[n].bh);
const on=Boolean(S[n]&&S[n].star);st.type='button';st.className='tstar'+(on?' on':'');st.textContent='★';st.setAttribute('aria-label','star this card');st.setAttribute('aria-pressed',String(on));st.onclick=()=>{const s=S[n]||{};s.star=!s.star;S[n]=s;save();terms()};r.append(a,b,st);box.append(r)})});$('tCount').textContent='('+(g.learn.length+g.none.length+g.known.length)+')'}
$('go').onclick=()=>start(sel||lastMode());
// Opened straight on a card from a community deck: closing leads back to the deck's page, where it can be saved.
let out='';
$('close').onclick=()=>{if(out){if(history.length>1&&document.referrer===location.origin+out)history.back();else location.replace(out);return}swapSoft=true;if(history.state&&history.state.st&&history.length>1)history.back();else{view(false,false);history.replaceState({st:false},'',location.pathname)}};
$('toSet').onclick=()=>$('close').click();$('gear').onclick=()=>{markMode(mode);$('gearDlg').showModal()};
if($('shareBtn'))$('shareBtn').onclick=shareForm($('shareDlg'),$('shareFor'),()=>[D.title,N]);
// A signed-in viewer of someone's share link: "save to my sets" adds the deck to their own account with the progress
// made in this browser (POST /merge, the sign-in cookie says whose). Never by itself. Then this browser's copy goes.
if($('saveBtn'))$('saveBtn').onclick=async()=>{const b=$('saveBtn');b.disabled=true;let j=null;
try{const r=await fetch('/merge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({src:K.slice(12),title:D.title,cards:D.cards.map((c)=>({front:c.front,back:c.back,chapter:c.chapter})),prog:S,from:location.pathname.split('/')[2],exam:localStorage.getItem(K+'-exam')||undefined})});j=r.ok?await r.json():null}catch(e){}
if(j&&j.ok){Object.keys(localStorage).filter((k)=>k===K||k.startsWith(K+'-')).forEach((k)=>localStorage.removeItem(k));return location.assign('/study?why=saved')}
b.disabled=false;toast(j&&j.why==='full'?'you have 40 sets, the most an account holds. delete one, then save again.':"couldn't save it. try again.",6000)};
// Signed out: the press keeps the deck in this browser (keep marks a share link's deck as asked for), and the sets page
// adds it with the progress once they are signed in (src/studyhome.js guestUp).
document.querySelectorAll('[data-keep]').forEach((b)=>{b.onclick=()=>{try{localStorage.setItem(K+'-d',JSON.stringify({keep:1,from:location.pathname.split('/')[2],title:D.title,cards:D.cards.map((c)=>({front:c.front,back:c.back,chapter:c.chapter}))}))}catch(e){return toast('this browser has no room to keep the deck. sign in, then open it again to save it.',8000)}
save.d=1;location.assign('/dimpyonboarding')}});
addEventListener('popstate',(e)=>{const st=Boolean(e.state&&e.state.st);if(st!==!$('st').hidden){if(st&&isGame(mode))build();view(st,false)}});
${raw.link ? `${GPOST_JS}
${LINK_JS}` : ''}${raw.device ? `${GPOST_JS}
${GSHARE_JS}
$('delBtn').onclick=()=>{gsDraw();$('delDlg').showModal()};$('delYes').onclick=async()=>{const y=$('delYes');if(y.disabled)return;y.disabled=true;gsDraw();if(gs){const r=await gsEnd();if(r!==true){y.disabled=false;$('delDlg').close();return toast('the shared link could not be stopped, so nothing was deleted. '+r,8000)}}Object.keys(localStorage).filter((k)=>k===K||k.startsWith(K+'-')).forEach((k)=>localStorage.removeItem(k));location.replace('/new')};deviceMath();
// Edited, deleted or moved to an account in another tab: start again from what is stored, never save over it.
addEventListener('storage',(e)=>{if(e.key===null||e.key===K+'-d')location.reload()});addEventListener('pageshow',(e)=>{if(e.persisted)location.reload()});` : ''}
pace();build();syncNote(Boolean(O));sync();
{const m0=M0==='last'?lastMode():UMODE[M0];history.replaceState({st:false},'',D.short||location.pathname);if(m0&&playable(m0)){if(m0!==mode)setMode(m0);if(D.exit){out=D.exit;view(true,false);history.replaceState({st:true},'','?m='+MURL[mode])}else view(true,true)}else view(false,false)}
drawn=true;
window.addEventListener('online',sync);addEventListener('online',netUi);addEventListener('offline',()=>{netUi();if(mode==='flip'&&rv&&!$('st').hidden)say('offline. grades save on this device.')});
setInterval(()=>{if(!$('st').hidden)rvUi()},6e4);if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
</script></body></html>`; };

// Headers for any of these pages: only this page's own script runs, nothing is indexed, nothing is cached.
// Cramdeck's app icon (the deck mark on light orange), for empty states, the end of a round and the 404 page.
export const MASCOT = '<svg class="dimpy" viewBox="0 0 48 48" role="img" aria-label="Cramdeck"><rect width="48" height="48" rx="11" fill="#FFDCA8"/><g fill="none" stroke="#161616" stroke-width="2.2"><rect x="13" y="12" width="26" height="18" rx="3" opacity=".35"/><rect x="10.5" y="15.5" width="26" height="18" rx="3" opacity=".6"/><rect x="8" y="19" width="26" height="18" rx="3" fill="#FBF9F4"/><path d="M14 28h14" stroke-width="2.6" stroke-linecap="round"/></g></svg>';
// Dimpy's logo as on meetdimpy.us (dimpy-site/site/img/favicon.svg: the head with happy eyes peeking over a line).
export const DIMPY_LOGO = '<svg class="dimpy" viewBox="0 0 48 48" role="img" aria-label="Dimpy"><rect width="48" height="48" rx="10" fill="#FF5A36"/><g transform="translate(-1.92 -0.42) scale(1.08)"><g><path d="M8 32a16 19 0 0 1 32 0z" fill="#FBF9F4"/><path d="M13.4 27.6A4.6 4.0 0 0 1 22.6 27.6A1.35 1.35 0 0 1 19.9 27.6A1.8999999999999995 1.2999999999999998 0 0 0 16.1 27.6A1.35 1.35 0 0 1 13.4 27.6zM25.4 27.6A4.6 4.0 0 0 1 34.6 27.6A1.35 1.35 0 0 1 31.9 27.6A1.8999999999999995 1.2999999999999998 0 0 0 28.1 27.6A1.35 1.35 0 0 1 25.4 27.6z" fill="#161616"/></g><path d="M-20 32h88" stroke="#161616" stroke-width="4" stroke-linecap="round" fill="none"/></g></svg>';
export const MASCOT_CSS = '.dimpy{display:block;width:4.2rem;height:4.2rem;margin:0 auto .6rem}.dimpy.hop{animation:hop 1.1s cubic-bezier(.3,.7,.4,1) .15s 2}@keyframes hop{0%,100%{transform:translateY(0)}25%{transform:translateY(-1.1rem)}45%{transform:translateY(0) scaleY(.94)}60%{transform:translateY(-.4rem)}75%{transform:translateY(0)}}';

// Cramdeck's look (Ethan, 2026-11-19: "its own style but like almost a child of what dimpy was cut fro", then "color
// scheme is shit and nauseating, and build up som ebetter logos"): Dimpy's system with one change. Dimpy is orange,
// Cramdeck is a very light orange (Ethan: "a very light yellowish orange"): a band with ink text, the same cream paper, ink buttons, no lines or stripes.
// Accents that carry text stay ink so nothing orange has to be read on cream. The mark is the deck icon.
export const CRAM_CSS = `:root{--top:#FFDCA8;--hl-soft:rgba(255,190,120,.38)}
@media (prefers-color-scheme:dark){:root{--top:#F0B872;--hl-soft:rgba(255,190,120,.2)}}
.top{color:#161616}.top p{color:#3a3936;opacity:1}
.chip.on{border-color:var(--ink)!important;color:var(--ink)!important;background:var(--hl-soft)}.bar i{background:var(--accent)}
.tile.sel,#editor,input:focus,textarea:focus,.typed input:focus{border-color:var(--ink)!important}
.add,.file,.set.new summary b,.pts li b{color:var(--ink)!important}.add{border-color:var(--ink)!important}
.modes .on{background:var(--btn);color:var(--btn-ink)}
.brand{display:flex;align-items:center;gap:.45rem;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.1rem;letter-spacing:-.02em;color:#161616;max-width:26rem;margin:0 auto .55rem}
.brand .cmark{width:1.7rem;height:1.7rem;flex:none}.brand small{font-family:Instrument,system-ui,sans-serif;font-weight:500;font-size:.8125rem;opacity:.6;margin-left:.1rem}`;
export const CRAM_MARK = '<svg class="cmark" viewBox="20 26 72 72" aria-hidden="true"><rect x="28" y="30" width="64" height="44" rx="7" fill="none" stroke="#161616" stroke-width="5" opacity=".35"/><rect x="24" y="40" width="64" height="44" rx="7" fill="none" stroke="#161616" stroke-width="5" opacity=".6"/><rect x="20" y="50" width="64" height="44" rx="7" fill="#FBF9F4" stroke="#161616" stroke-width="5"/><path d="M32 72h40" stroke="#161616" stroke-width="6" stroke-linecap="round"/></svg>';
export const CRAM_BRAND = `<div class="brand">${CRAM_MARK}cramdeck</div>`;

// device: a set kept in the browser, whose page may load KaTeX from this address.
// data: is the student's own uploaded profile picture, in the header.
export const pageHeaders = (nonce, device = false) => ({
  'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'${device ? " 'self'" : ''}; connect-src 'self'; worker-src 'self'; manifest-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://is1-ssl.mzstatic.com https://is2-ssl.mzstatic.com https://is3-ssl.mzstatic.com https://is4-ssl.mzstatic.com https://is5-ssl.mzstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
});

// A set typed or pasted by the student (their plugins page): one card a line, the term and the definition split by a
// Tab (what Quizlet, Knowt and Anki export), else whichever of " - ", ": ", " = " comes first. Lines without both sides are skipped.
// Imports too (Ethan, 2026-11-19: "an easy import feature"): Anki's text export (its "#" header lines are skipped and
// the HTML in its fields becomes plain text), and CSV: quoted first, else split at the first comma when nothing else fits.
// The editor runs this same function in the browser (src/studyhome.js), so what the preview shows is what is saved.
const plain = (t) => String(t).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
function csvPair(l) {
  const m = l.match(/^"((?:[^"]|"")*)"\s*[,;]\s*"((?:[^"]|"")*)"/);
  if (m) return [m[1].replace(/""/g, '"'), m[2].replace(/""/g, '"')];
  const at = l.indexOf(',');
  return at > 0 ? [l.slice(0, at), l.slice(at + 1)] : null;
}
export function parseCards(text, limit = 300) {
  let chapter = '';
  const all = String(text || '').replace(/^\uFEFF/, '').trim();
  // Quizlet can put a semicolon between cards instead of a new line: only when it is all one line and every part is a card.
  const semi = all.replace(/;$/, '').split(';');
  const bySemi = semi.length > 1 && !/[\r\n"]| - |: | = /.test(all) && [/^[^\t]+\t[^\t]+$/, /^[^,\t]+,[^,\t]+$/].some((r) => semi.every((s) => r.test(s)));
  return (bySemi ? semi : all.split(/\r?\n/)).map((line) => {
    const l = line.trim();
    // "## Cells" puts the lines under it in that chapter; a bare "##" ends it.
    const head = /^##(?:\s+(.*))?$/.exec(l);
    if (head) { chapter = (head[1] || '').trim().slice(0, 60); return null; }
    if (!l || /^#[a-z ]+:\S/.test(l)) return null;
    let pair = null;
    const tab = l.indexOf('\t');
    if (tab > 0) pair = [l.slice(0, tab), l.slice(tab + 1)];
    else if (l[0] === '"') pair = csvPair(l);
    if (!pair) {
      const at = [' - ', ': ', ' = '].map((sep) => [l.indexOf(sep), sep]).filter(([k]) => k > 0).sort((a, b) => a[0] - b[0])[0];
      pair = at ? [l.slice(0, at[0]), l.slice(at[0] + at[1].length)] : csvPair(l);
    }
    return pair ? { front: plain(pair[0]).slice(0, 300), back: plain(pair[1]).slice(0, 600), ...(chapter ? { chapter } : {}) } : null;
  }).filter((c) => c && c.front && c.back).slice(0, limit);
}
// Cards as the text file Anki imports, math in Anki's own marks. Used by a set's "download for anki" and the PDF guide.
export const ANKI_JS = `function ankiFile(title,cards){const T=String.fromCharCode(9),L=String.fromCharCode(10),B=String.fromCharCode(92);
const side=(s)=>s.split(T).join(' ').split(L).join(' ').replace(/[$][$]([^$]+)[$][$]/g,(_,m)=>B+'['+m+B+']').replace(/[$]([^$]+?)[$]/g,(_,m)=>B+'('+m+B+')'),a=document.createElement('a');
a.href=URL.createObjectURL(new Blob(['#separator:tab'+L+'#html:false'+L+cards.map((c)=>side(c.front)+T+side(c.back)).join(L)+L],{type:'text/plain'}));
a.download=(title.replace(/[^a-z0-9 ]+/gi,'').replace(/ +/g,' ').trim()||'cramdeck')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1e4)}`;
// The parser above as browser code, for the set editor.
export const PARSE_JS = `const plain=${plain};${csvPair}${parseCards}`;
