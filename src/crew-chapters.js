// Split the chapters (Ethan, 2026-12-22: "I like everything but 4"): the crew's maker lists the exam's chapters, each
// member claims one and fills it with one of their sets. A chapter is open, claimed (uid) or filled (deck). Filling it
// clears the claim, so when that deck goes, or a claimer leaves, it is simply open again. A deck counts only while it is
// in crew_decks and a claim only while its member is in the crew, so nothing left behind is ever shown. rev goes up with
// every change, so "take it over" on an old page never takes a chapter from someone that page did not name.
import { SWEAR } from './profanity.js';
import { addDeck } from './crews.js';
import { NAMED, shown } from './usernames.js';
import { esc } from './frame.js';
import { form, sure } from './crewshtml.js';

export const MAX_CHAPTERS = 30;
export const MAX_NAME = 80;
const FOLD = 8, SHOWN = 5; // a longer list than FOLD shows their own chapters and the next open ones, SHOWN in all
const ID = /^[0-9a-f]{12}$/;
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');

const FILLED = 'EXISTS (SELECT 1 FROM crew_decks d WHERE d.id = crew_chapters.deck AND d.crew = crew_chapters.crew)';
const HELD = 'EXISTS (SELECT 1 FROM crew_members h WHERE h.crew = crew_chapters.crew AND h.uid = crew_chapters.uid)';
const MEMBER = 'EXISTS (SELECT 1 FROM crew_members m WHERE m.crew = crew_chapters.crew AND m.uid = ?)';

// Every chapter as the page shows it: mine, who has it, or the deck in it. No account id comes back.
export async function getChapters(db, crew, uid) {
  const rows = (await db.prepare(`SELECT c.id, c.name, c.rev, c.deck IS NOT NULL AND d.id IS NULL AS gone, d.id AS deck, d.title, d.n, d.owner = ? AS added, ${shown('a.name', 'au')} AS by,
    d.id IS NULL AND m.uid IS NOT NULL AND m.uid = ? AS mine, CASE WHEN d.id IS NULL THEN ${shown('m.name', 'mu')} END AS who
    FROM crew_chapters c LEFT JOIN crew_decks d ON d.id = c.deck AND d.crew = c.crew LEFT JOIN crew_members a ON a.crew = c.crew AND a.uid = d.owner
    LEFT JOIN crew_members m ON m.crew = c.crew AND m.uid = c.uid
    ${NAMED('a.uid', 'au')} ${NAMED('m.uid', 'mu')} WHERE c.crew = ? ORDER BY c.pos, c.id`).bind(uid, uid, crew).all()).results || [];
  if (rows.some((r) => r.gone)) await db.prepare(`UPDATE crew_chapters SET deck = NULL WHERE crew = ? AND deck IS NOT NULL AND NOT ${FILLED}`).bind(crew).run();
  return rows;
}
const one = async (db, crew, id, uid) => (await getChapters(db, crew, uid)).find((c) => c.id === id);
const changed = async (st) => (await st.run()).meta.changes > 0;

// The typed list, one chapter a line: { names } or { why }. Control and direction characters go, so a name can't be
// blank or turn the text around it.
export function readNames(text) {
  const names = [], seen = new Set();
  for (const line of String(text || '').split(/\r\n|\r|\n/)) {
    const name = line.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();
    if (!/[^\s\p{C}\p{M}]/u.test(name) || seen.has(name.toLowerCase())) continue;
    if ([...name].length > MAX_NAME) return { why: 'long' };
    if (SWEAR.test(name)) return { why: 'words' };
    seen.add(name.toLowerCase());
    names.push(name);
  }
  return names.length ? { names } : { why: 'empty' };
}
// All of the list or none of it, in one statement: only the crew's maker, never more than 30, names already there skipped.
export async function addChapters(db, crew, uid, text) {
  const { names, why } = readNames(text);
  if (why) return { why };
  if (names.length > MAX_CHAPTERS) return { why: 'many' };
  const ok = await changed(db.prepare(`INSERT OR IGNORE INTO crew_chapters (id, crew, name, pos)
    SELECT json_extract(j.value, '$.id'), c.id, json_extract(j.value, '$.name'), (SELECT coalesce(max(pos), 0) FROM crew_chapters WHERE crew = c.id) + 1 + j.key
    FROM crews c, json_each(?) j WHERE c.id = ? AND c.owner = ? AND (SELECT count(*) FROM crew_chapters WHERE crew = c.id)
      + (SELECT count(*) FROM json_each(?) k WHERE NOT EXISTS (SELECT 1 FROM crew_chapters x WHERE x.crew = c.id AND x.name = json_extract(k.value, '$.name'))) <= ${MAX_CHAPTERS}`)
    .bind(...((list) => [list, crew, uid, list])(JSON.stringify(names.map((name) => ({ id: newId(), name }))))));
  if (ok) return {};
  const have = new Set((await getChapters(db, crew, uid)).map((c) => c.name.toLowerCase()));
  return { why: names.every((n) => have.has(n.toLowerCase())) ? 'same' : 'many' };
}
export const dropChapter = (db, crew, uid, id) => db.prepare('DELETE FROM crew_chapters WHERE crew = ? AND id = ? AND ? = (SELECT owner FROM crews WHERE id = ?)').bind(crew, id, uid, crew).run();

// What to tell someone whose press changed nothing. A second press of a button that worked says nothing.
const lost = (c) => (!c ? { why: 'gone' } : c.deck ? { why: 'filled' } : c.mine ? {} : c.who ? { why: 'taken' } : {});
// Two claims at once: the first one's statement leaves nothing for the second to change.
export async function claim(db, crew, uid, id) {
  if (await changed(db.prepare(`UPDATE crew_chapters SET uid = ?, deck = NULL, rev = rev + 1 WHERE crew = ? AND id = ? AND NOT ${FILLED} AND NOT ${HELD} AND ${MEMBER}`).bind(uid, crew, id, uid))) return {};
  return lost(await one(db, crew, id, uid));
}
// Only from the person the page named (rev), or when it has opened since.
export async function takeOver(db, crew, uid, id, rev) {
  if (await changed(db.prepare(`UPDATE crew_chapters SET uid = ?, deck = NULL, rev = rev + 1 WHERE crew = ? AND id = ? AND NOT ${FILLED} AND (rev = ? OR NOT ${HELD}) AND ${MEMBER}`).bind(uid, crew, id, /^\d{1,9}$/.test(rev || '') ? Number(rev) : -1, uid))) return {};
  return lost(await one(db, crew, id, uid));
}
export const giveBack = (db, crew, uid, id) => db.prepare('UPDATE crew_chapters SET uid = NULL, rev = rev + 1 WHERE crew = ? AND id = ? AND uid = ?').bind(crew, id, uid).run();
// One of the claimer's sets goes into the crew like any deck and fills the chapter. A chapter that is no longer theirs
// stops it before the set is added. If it is taken over in between, the last statement decides: the set stays in the
// crew's decks and they are told so. load gets the set, tell lets the others know about a new deck.
export async function fill(db, crew, uid, id, setId, { load, tell }) {
  const c = await one(db, crew, id, uid);
  if (!c || (c.deck && !c.added) || (c.who && !c.mine)) return lost(c);
  // Filled by them already, with another set (a page left open): that set stays out of the crew.
  if (c.deck && !(await db.prepare('SELECT 1 AS ok FROM crew_decks WHERE crew = ? AND id = ? AND set_id = ?').bind(crew, c.deck, setId).first())) return lost(c);
  const r = await addDeck(db, crew, uid, setId, await load(setId));
  if (r.why) return { why: r.why };
  const mine = '(SELECT id FROM crew_decks WHERE crew = ? AND owner = ? AND set_id = ?)';
  const ok = await changed(db.prepare(`UPDATE crew_chapters SET deck = ${mine}, uid = NULL, rev = rev + 1 WHERE crew = ? AND id = ? AND NOT ${FILLED} AND (uid = ? OR NOT ${HELD}) AND ${MEMBER} AND ${mine} IS NOT NULL`)
    .bind(crew, uid, setId, crew, id, uid, uid, crew, uid, setId));
  if (r.added) await tell(r.title);
  return ok || (await one(db, crew, id, uid))?.added ? {} : { why: 'late' };
}

// Rows that go with a member (crew: in that one, else in all) and with a crew: src/crews.js memberRows and crewRows.
export const chapterMemberRows = (db, uid, crew = null) => [db.prepare('UPDATE crew_chapters SET uid = NULL, rev = rev + 1 WHERE uid = ? AND crew = coalesce(?, crew)').bind(uid, crew)];
export const chapterCrewRows = (db, crew) => [db.prepare('DELETE FROM crew_chapters WHERE crew = ?').bind(crew)];

// One press on the crew page, for a member. Returns where to go next.
export async function chapterAct(db, { crew, uid, f, slow, load, tell }) {
  const act = f.get('act'), id = ID.test(f.get('chapter') || '') ? f.get('chapter') : '', path = `/crews/${crew}`;
  const edit = act === 'chap_add' || act === 'chap_drop';
  const to = (why) => (edit || !id ? (why ? `${path}?ch=${why}#ch-edit` : `${path}#chapters`) : `${path}?c=${id}${why ? `&ch=${why}` : ''}#ch-${id}`);
  if (await slow()) return to('slow');
  if (act === 'chap_add') return to((await addChapters(db, crew, uid, f.get('chapters'))).why);
  if (act === 'chap_drop') { if (id && f.get('sure') === 'yes') { await dropChapter(db, crew, uid, id); return to('out'); } return to(); }
  if (!id) return to('gone');
  if (act === 'chap_claim') return to((await claim(db, crew, uid, id)).why);
  if (act === 'chap_take') return to((await takeOver(db, crew, uid, id, f.get('rev'))).why);
  if (act === 'chap_give') { await giveBack(db, crew, uid, id); return to(); }
  if (act === 'chap_fill') return to((await fill(db, crew, uid, id, String(f.get('set') || ''), { load, tell })).why);
  return to();
}

// The page. A result is said in the chapter's own row, or above the list when that chapter is gone.
const SAY = { taken: 'someone else has this chapter now.', filled: 'this chapter already has a deck.', gone: 'that chapter was taken out.', late: "this chapter isn't yours any more. your set is with the crew's decks.",
  set: "that set couldn't be added.", decks: 'this crew has 60 decks already. take one out first.', slow: 'too many presses in a row. try again in a minute.' };
const SAY_EDIT = { empty: 'type at least one chapter.', long: 'a chapter name can have 80 letters at most.', words: 'pick different words for that chapter.', many: 'a crew can have 30 chapters at most.', same: 'those chapters are already on the list.', out: 'chapter taken out.', slow: SAY.slow };
export const CHAPTERS_CSS = `.chaps{margin:0 0 1.4rem}.chaps h2,.chaps.on~h2{display:block!important;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;margin:0 0 .2rem}.chaps.on~h2{margin:0 0 .6rem}.chaps:focus,#ch-edit:focus,.chsay:focus{outline:none}
.chsum{margin:0 0 .7rem;color:var(--muted);font-size:.875rem}.chaps ul{list-style:none;padding:0;margin:0 0 .5rem}
.ch{flex-wrap:wrap;scroll-margin:1rem;gap:.35rem .75rem}.ch:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}.ch>div{flex:1 1 0}.ch small{display:block;overflow-wrap:anywhere}.ch.me{border-color:var(--ink);background:var(--hl-soft)}.ch.me small{color:var(--ink2)}
.chm{flex:none;display:grid;place-items:center;width:1.5rem;height:1.5rem;border-radius:50%;border:2px dashed var(--line2)}.chm.on{border:2px solid var(--accent)}.chm.on::after{content:"";width:.6rem;height:.6rem;border-radius:50%;background:var(--accent)}.chm.done{border:0;background:var(--good);color:var(--card)}.chm svg{width:.9rem;height:.9rem}
.ch>.cha{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .9rem}.chaps .x{display:inline-flex;align-items:center;min-height:2.75rem;padding:0;text-align:left}
.chaps .rows{grid-template-columns:minmax(0,1fr)}.cadd{min-width:0;max-width:100%}.cadd summary{list-style:none}.cadd summary::-webkit-details-marker{display:none}.cadd[open]{flex-basis:100%}.cadd[open] summary{display:none}.cadd p{margin:.2rem 0 -.4rem}.chlink{width:100%;font:inherit;font-size:1rem;min-height:2.75rem;padding:0 .9rem;border-radius:99px;border:2px solid var(--line2);background:var(--paper);color:var(--ink)}
.chaps .chsay{flex-basis:100%;margin:0;font-size:.875rem;color:var(--bad);font-weight:600}.chaps .chsay.ok{color:var(--ink2)}.chaps .chtop{margin:0 0 .7rem}
.chsr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.gset .chta{display:block;width:100%;max-width:26rem;box-sizing:border-box;font:inherit;font-size:1rem;line-height:1.5;padding:.7rem .9rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--paper);color:var(--ink);margin:.4rem 0 .7rem;resize:vertical}.chta:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}
.chl{display:block;font-weight:650;font-size:.875rem}.chaps .gset{margin:0}.chaps .gset ul{margin:1rem 0 0}.more-ch>summary{display:flex;align-items:center;justify-content:center;min-height:2.75rem;border:1.5px solid var(--line2);border-radius:99px;font-weight:600;font-size:.875rem;cursor:pointer;list-style:none;margin:0 0 .5rem}.more-ch>summary::-webkit-details-marker{display:none}.more-ch>summary:hover{border-color:var(--ink)}.more-ch[open]>summary>.a,.more-ch:not([open])>summary>.z{display:none}
@media (min-width:560px){.ch>.cha{flex:none;max-width:60%;justify-content:flex-end}.ch>.cha:has(details[open]){flex:1 0 100%;max-width:none;justify-content:flex-start}}
@media (max-width:559px){.ch>.cha{flex:0 0 100%}}`;
const MARK = { open: '<span class="chm" aria-hidden="true"></span>', on: '<span class="chm on" aria-hidden="true"></span>', done: '<span class="chm done" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' };
const say = (text, cls = '') => `<p class="chsay${cls}" role="status" tabindex="-1">${text}</p>`;

// Sending the invite link: the share sheet on a phone, else copied, else shown and selected (as the invite button does).
// Then the row that was just changed gets the focus, so a screen reader reads its new state, and the result leaves the
// address, so a reload does not say it again. A list that was refused comes back as it was typed.
const JS = `(()=>{const phone=Boolean(navigator.share)&&matchMedia('(pointer:coarse)').matches,box=document.getElementById('chapters'),live=document.getElementById('ch-live');
for(const b of box.querySelectorAll('.ch-send'))b.onclick=async()=>{const u=box.dataset.link,t=b.firstChild;
if(phone){try{await navigator.share({title:'join '+box.dataset.crew+' on cramdeck',text:'can you make the cards for '+b.dataset.name+'?',url:u});return}catch(e){if(e.name==='AbortError')return}}
try{await navigator.clipboard.writeText(u);const was='send this to someone';t.data='link copied';live.textContent='link copied';setTimeout(()=>{t.data=was;live.textContent=''},2000)}
catch(e){const i=document.createElement('input');i.className='chlink';i.readOnly=true;i.value=u;i.setAttribute('aria-label','invite link');b.replaceWith(i);i.focus();i.select()}};
const q=new URLSearchParams(location.search),ta=box.querySelector('.chta'),key='chapters-'+location.pathname;
try{if(ta&&['empty','long','words','many','slow'].includes(q.get('ch'))&&!q.get('c'))ta.value=sessionStorage.getItem(key)||'';sessionStorage.removeItem(key);if(ta){ta.form.addEventListener('submit',()=>sessionStorage.setItem(key,ta.value))}}catch(e){}
if(location.hash.startsWith('#ch')){const at=document.getElementById(location.hash.slice(1))||box;(at.querySelector(':scope>.chsay')||at).focus({preventScroll:true});if(at!==box)at.scrollIntoView({block:at.offsetHeight<innerHeight/2?'center':'start'})}
if(q.has('ch')||q.has('c')){q.delete('ch');q.delete('c');const s=String(q);history.replaceState(history.state,'',location.pathname+(s?'?'+s:''))}})()`;

function row(c, { path, crew, sets, note }) {
  const name = esc(c.name), id = `<input type="hidden" name="chapter" value="${c.id}">`, of = `<span class="chsr">: ${name}</span>`;
  const [mark, small, acts] = c.deck ? [MARK.done, `${esc(c.title)} · ${c.n} card${c.n === 1 ? '' : 's'} · added by ${esc(c.by || 'a former member')}`, `<a class="ghost" href="${path}/study.${c.deck}">study${of}</a>`]
    : c.mine ? [MARK.on, "you're making this one", `${sets.length ? `<details class="cadd"><summary class="go">add your set${of}</summary>${form(path, 'chap_fill', `${id}<div class="line"><select name="set" aria-label="your set for ${name}">${sets.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')}</select><button class="go">add</button></div>`)}<p><a class="x" href="/study/new?back=${path}">make a new set</a></p></details>` : `<a class="go" href="/study/new?back=${path}">make a set${of}</a>`}${form(path, 'chap_give', `${id}<button class="x">give it back${of}</button>`)}`]
    : c.who ? [MARK.on, `${esc(c.who)} is making this one`, sure('x', `take it over${of}`, `take over ${name}?`, `you make it instead of ${esc(c.who)}.`, form(path, 'chap_take', `${id}<input type="hidden" name="rev" value="${c.rev}"><button class="go">yes, take it over</button>`))]
    : [MARK.open, 'no one is making this yet', `${form(path, 'chap_claim', `${id}<button class="go">i'll make it${of}</button>`)}<button type="button" class="x ch-send" data-name="${name}">send this to someone${of}</button>`];
  return `<li class="r ch${c.mine ? ' me' : ''}" id="ch-${c.id}" tabindex="-1">${mark}<div><b>${name}</b><small>${small}</small></div>${note ? say(note) : ''}<div class="cha">${acts}</div></li>`;
}

// The chapters part of the crew page, or '' when there is nothing in it for this member. q: the address's own c and ch.
export function chaptersHtml(list, { crew, owner, sets = [], link, q, nonce }) {
  const path = `/crews/${esc(crew.id)}`, why = q.get('ch') || '', at = list.find((c) => c.id === q.get('c'));
  const told = q.has('c') ? (Object.hasOwn(SAY, why) ? SAY[why] : '') : '', eWhy = !q.has('c') && Object.hasOwn(SAY_EDIT, why) ? why : '';
  if (!list.length && !owner) return told || why === 'gone' ? say(SAY.gone).replace('class="', 'class="chtop ') : '';
  const top = !at && told ? `<p class="chsay chtop" role="status" tabindex="-1">${told}</p>` : '';
  const rows = (l) => `<ul class="rows">${l.map((c) => row(c, { path, crew, sets, note: c === at ? told : '' })).join('')}</ul>`;
  // A long list: theirs, then the next open ones, in the maker's order. The rest is one press away.
  let first = list;
  if (list.length > FOLD) {
    const mine = list.filter((c) => c.mine), open = list.filter((c) => !c.deck && !c.who);
    const show = new Set([...mine, ...open.slice(0, Math.max(0, SHOWN - mine.length))]);
    for (const c of list) if (show.size < SHOWN) show.add(c);
    first = list.filter((c) => show.has(c));
  }
  const rest = list.filter((c) => !first.includes(c)), done = list.filter((c) => c.deck).length;
  const out = (c) => sure('x', `take out<span class="chsr">: ${esc(c.name)}</span>`, `take out ${esc(c.name)}?`, c.deck ? 'its deck stays in the crew.' : c.mine ? "you're making this one." : c.who ? `${esc(c.who)} is making this one.` : 'it comes off the list for the whole crew.', form(path, 'chap_drop', `<input type="hidden" name="chapter" value="${c.id}"><input type="hidden" name="sure" value="yes"><button class="danger-fill">yes, take out</button>`));
  const add = list.length < MAX_CHAPTERS ? form(path, 'chap_add', `<label class="chl" for="ch-names">${list.length ? 'add chapters' : "the exam's chapters"}, one per line</label><textarea class="chta" id="ch-names" name="chapters" rows="4" maxlength="3000" required placeholder="cells&#10;genetics&#10;evolution"></textarea><button class="go">${list.length ? 'add' : 'add chapters'}</button>`) : '';
  const eSay = eWhy ? `<p class="chsay chtop${eWhy === 'out' ? ' ok' : ''}" role="status" tabindex="-1">${SAY_EDIT[eWhy]}</p>` : '';
  const edit = !owner ? '' : list.length ? `<details class="gset"${eWhy ? ' open' : ''}><summary>change chapters</summary><div id="ch-edit" tabindex="-1">${eSay}${add}<ul class="rows">${list.map((c) => `<li class="r mb"><div><b>${esc(c.name)}</b></div>${out(c)}</li>`).join('')}</ul></div></details>`
    : `<details class="gset new"${eWhy ? ' open' : ''}><summary>split the chapters</summary><div class="box" id="ch-edit" tabindex="-1">${eSay}${add}</div></details>`;
  return `<section class="chaps${list.length ? ' on' : ''}" id="chapters" tabindex="-1" data-link="${esc(link)}" data-crew="${esc(crew.name)}">${list.length ? `<h2>chapters</h2><p class="chsum">${done} of ${list.length} ${done === 1 ? 'has' : 'have'} a deck</p>` : ''}${top}
${first.length ? rows(first) : ''}${rest.length ? `<details class="more-ch"${rest.includes(at) ? ' open' : ''}><summary><span class="a">show the other ${rest.length}</span><span class="z">show fewer</span></summary>${rows(rest)}</details>` : ''}
${edit}<span class="chsr" id="ch-live" role="status"></span></section><script nonce="${nonce}">${JS}</script>`;
}
