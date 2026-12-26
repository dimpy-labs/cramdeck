// The study home (Ethan, 2026-11-19: "making its own page that students can use", "That also links to dimpy?", then
// "build the card by card editor, and try to take up the whole space on desktop"): one page per student with every
// flashcard set, theirs to open, make, edit or delete. Sets Dimpy makes land here too. Free on every plan: studying and
// the sets they write themselves. Dimpy writing a set for them is the paid part (src/plugins.js). Reached from a signed
// link only the student gets (text "study"), good for 30 days and bound to their calendar key. No "text dimpy to make a
// set" button (Ethan, 2026-11-23: "Remove the text dimpy to make you a set").
// Three pages: Sets (/study) has today's numbers, the streak and a grid of sets, each with "study"
// and a "..." menu (open, share, edit, delete). You (/me): profile, plan, shared links, log out, delete. The editor
// (/study/new, /study/edit/<id>): a focus page with no bars, card by card or a pasted list with a preview.
import { AVATARS } from './avatars.js';
import { PAGE_CSS, MASCOT, MASCOT_CSS, CRAM_CSS, CRAM_BRAND, PARSE_JS, SHARE_DEFAULT_DAYS } from './cards.js';
import { VENDOR } from './vendor.js';
import { QUIZLET_STEPS } from './landing.js';
import { connectSteps, STEPS_CSS } from './connect.js';
import { esc, foot, FOOT_CSS, pfp, PFP_CSS, band, tabs, FRAME_CSS, FRAME_JS, SHARE_JS, ogPic } from './frame.js';
import { studyDay } from './studysync.js';
export { FOOT_CSS, foot, esc } from './frame.js';
const data = (v) => JSON.stringify(v).replace(/</g, '\\u003c').split(String.fromCharCode(0x2028)).join('\\u2028').split(String.fromCharCode(0x2029)).join('\\u2029');

const head = (title, found = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)">${found || '<meta name="robots" content="noindex">'}<link rel="manifest" href="/study.webmanifest"><link rel="apple-touch-icon" href="/img/study-icon.png"><meta name="apple-mobile-web-app-title" content="cramdeck"><meta name="apple-mobile-web-app-capable" content="yes">`;
// Buttons, fields and section heads the three pages share (the spec's primary, secondary and text buttons).
const UI_CSS = `${PAGE_CSS}
${CRAM_CSS}
${MASCOT_CSS}
${FRAME_CSS}
${FOOT_CSS}
${PFP_CSS}
input[type=text],input[type=search],textarea{display:block;width:100%;font:inherit;font-size:1rem;padding:.7rem .9rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--card);color:var(--ink)}
input:focus,textarea:focus{outline:2px solid var(--hl-soft);border-color:var(--ink)}
.fine{color:var(--muted)}`;
const hidden = (u, act, v = '', back = '') => `<input type="hidden" name="u" value="${esc(u)}"><input type="hidden" name="act" value="${act}"><input type="hidden" name="v" value="${esc(v)}">${back ? `<input type="hidden" name="back" value="${esc(back)}">` : ''}`;
const meOf = (d) => (d.profile ? { name: d.profile.name, pic: d.profile.pic } : d.name ? { name: d.name } : null);
const planLine = (d) => (d.paid ? 'dimpy makes sets for you whenever you ask.' : d.weekLeft ? 'on free, dimpy makes you one set a week. making your own is always free.' : "on free, dimpy makes you one set a week, and this week's is used. making your own is always free.");

// Reading a file on the device, for the editor and the PowerPoint guide (src/guidetools.js). The page defines say() first.
// pdf.js and the text reader for scans and photos load only when a file needs them.
export const READER_JS = `let reader=null,ocr=null;
const tools={say,canvas:(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c},
pdf:async()=>{const p=await import('${VENDOR}/pdf.mjs');p.GlobalWorkerOptions.workerSrc='${VENDOR}/pdf.worker.mjs';return p},
ocr:async(src)=>{if(!ocr){say('getting the text reader (about 7 MB, the first time only)');const T=(await import('${VENDOR}/ocr.mjs')).default;ocr=await T.createWorker('eng',1,{workerPath:'${VENDOR}/ocr.worker.js',corePath:'${VENDOR}/ocr.core.js',langPath:'${VENDOR}',workerBlobURL:false});await ocr.setParameters({preserve_interword_spaces:'1'})}return(await ocr.recognize(src)).data.text}};
const WHY={old:'that is an older office file. open it, save it as .pptx, .docx or .xlsx, then add it again.',apple:'export it as a pdf or powerpoint first, then add that.',locked:'that pdf has a password. save a copy without one.',kind:"that kind of file can't be read. try a powerpoint, pdf, word, excel, photo or text file.",damaged:"that file couldn't be opened.",big:'that file is too big. split it into smaller parts.'};
const importer=async()=>reader=reader||(await import('/import.js')).default;
async function readFile(f){if(f.size>4e7)throw new Error('big');return(await importer()).read(f,tools)}
const whyNot=(e)=>WHY[e&&e.message]||"couldn't read that file. check your connection and try again.";`;

// A set made without an account, kept in this browser under the same limits the account uses (src/cards.js cleanCard), so
// nothing changes when it moves there. The page runs holdFor first.
export const OWN_SET_JS = `const newId=()=>[...crypto.getRandomValues(new Uint8Array(6))].map((b)=>b.toString(16).padStart(2,'0')).join('');
function putOwn(id,title,cards){const cut=(t,n)=>String(t||'').trim().slice(0,n);
localStorage.setItem('dimpy-cards-'+id+'-d',JSON.stringify({own:1,title:cut(title,80)||'Flashcards',cards:cards.map((c)=>{const ch=cut(String(c.chapter||'').replace(/\\s+/g,' '),60);return{front:cut(c.front,300),back:cut(c.back,600),...(ch?{chapter:ch}:{})}})}))}`;

// Cards the PowerPoint guide just read, handed over in this tab's storage. Taken out at once, so nothing stays behind on
// a shared computer, and before holdFor, which clears what an earlier student left.
const HANDED_JS = `const HANDED=(()=>{try{const t=sessionStorage.getItem('cram-file');sessionStorage.removeItem('cram-file');return JSON.parse(t)}catch(e){return null}})();`;

// d = { name, paid (Basic or High), weekLeft (Free: a Dimpy-made set left this week), sets: [{ id,
// title, n, url, cards: [{ front, back }], and from src/studysync.js studyStats: known, due, studied, exam, ready }],
// streak, shares, profile, now, today (their date) }. u = the page's own token, sent back with each change. Every number
// shown is real: the today tile's due counts cards never studied too, a set's tile shows due (studied, due by now) and
// new apart, the same as the set page, "known" is FSRS stability of 2 days or more, ready is the set
// page's own estimate.
export function studyHomeHtml(d, u, nonce = '') {
  const sets = d.sets || [];
  const go = (p) => `${p.url}?m=${{ flip: 'flashcards', learn: 'learn', match: 'match', fall: 'fall', board: 'board', test: 'test' }[p.mode] || 'last'}`;
  const DAY = 864e5, pct = (a, b) => Math.round((100 * a) / Math.max(1, b));
  const daysTo = (e) => Math.round((Date.parse(e) - Date.parse(d.today || e)) / DAY);
  const md = (e) => new Date(`${e}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
  const inDays = (e) => { const n = daysTo(e); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`; };
  // Days are calendar days in their time zone, the same as the streak's (Ethan, 2026-11-24: "fix that").
  const dayOf = (t) => studyDay(t, d.tz || 'America/New_York');
  const when = (t) => { if (!t) return 'not studied yet'; const ago = d.today ? -daysTo(dayOf(t)) : 0; return ago < 1 ? 'studied today' : ago === 1 ? 'studied yesterday' : `studied ${ago} days ago`; };
  // When nothing is due: the next day cards come back, and how many.
  const back = (e) => { const n = daysTo(e); return n <= 1 ? 'tomorrow' : n < 7 ? `in ${n} days` : `on ${md(e)}`; };
  const soonest = sets.map((p) => p.next).filter(Boolean).sort()[0];
  const soonN = soonest ? sets.filter((p) => p.next === soonest).reduce((a, p) => a + (p.nextN || 0), 0) : 0;
  const due = sets.reduce((a, p) => a + (p.due ?? p.n), 0), cardsAll = sets.reduce((a, p) => a + p.n, 0), known = sets.reduce((a, p) => a + (p.known || 0), 0);
  const top = [...sets].sort((a, b) => (b.due ?? b.n) - (a.due ?? a.n))[0];
  const next = sets.filter((p) => p.exam && daysTo(p.exam) >= 0).sort((a, b) => a.exam.localeCompare(b.exam))[0];
  // The streak (src/studysync.js streakOf): a fourth tile, hidden on this device with "hide my streak".
  const sk = d.streak || { n: 0, week: [] };
  const wk = sk.week.map((on, k) => { const t = new Date(Date.parse(`${d.today || '2026-01-01'}T12:00:00Z`) - (6 - k) * DAY); return `<span class="${on ? 'on' : ''}">${'smtwtfs'[t.getUTCDay()]}</span>`; }).join('');
  const streakTile = sk.n ? `<button class="stat skt" type="button" id="streakBtn" aria-haspopup="dialog" hidden><b>${sk.n} <small>day${sk.n === 1 ? '' : 's'} in a row</small></b><div class="wk" aria-hidden="true">${wk}</div><span>${sk.today ? 'you studied today' : 'study any set today to keep it going'}</span></button>` : '';
  const streakDlg = sk.n ? `<dialog class="dlg" id="streakDlg" aria-labelledby="skH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="skH">${sk.n} day streak</h2>
<p>${sk.n >= 30 ? '30 days or more. that is a real habit. ' : sk.n >= 7 ? 'a week straight. nice. ' : ''}${sk.today ? 'you studied today. see you tomorrow.' : 'study any set today to keep it going.'}</p>
<div class="wk">${wk}</div>
<p>${sk.froze ? 'you missed a day and your free freeze covered it. it comes back after 7 more days of studying.' : 'miss a day and a free freeze covers it, once a week.'}</p>
<button class="link" type="button" id="streakOff">hide my streak</button></dialog>` : '';
  const today = sets.length ? `<div class="today">
<div class="stat"><b>${due}</b><span>${due ? `card${due === 1 ? '' : 's'} to study today, about ${Math.max(1, Math.round(due / 3))} minute${Math.round(due / 3) > 1 ? 's' : ''}${top ? `. first up: ${esc(top.title.toLowerCase())}` : ''}` : `nothing due. you're caught up.${soonest ? ` ${soonN} card${soonN === 1 ? '' : 's'} come${soonN === 1 ? 's' : ''} back ${back(soonest)}.` : ''}`}</span>${due && top ? `<a class="b1 sm" href="${esc(go(top))}">start studying</a>` : ''}</div>
<div class="stat"><b>${known} <small>of ${cardsAll}</small></b><span>card${cardsAll === 1 ? '' : 's'} known across your sets</span><div class="meter"><i style="width:${pct(known, cardsAll)}%"></i></div></div>
${next ? `<div class="stat"><b>${next.ready ?? 0}% <small>ready</small></b><span>${esc(next.title.toLowerCase())} exam ${inDays(next.exam)}${daysTo(next.exam) <= 3 ? '. crunch mode is on: weakest cards first' : ''}</span><div class="meter"><i style="width:${next.ready ?? 0}%"></i></div></div>` : '<div class="stat"><b>no exam <small>yet</small></b><span>set an exam date on a set and cramdeck paces you to it, then shows how ready you are</span></div>'}
${streakTile}</div>` : '';
  const tile = (p, i) => `<article class="set" data-i="${i}" data-due="${p.due ?? p.n}" data-name="${esc(p.title.toLowerCase())}"><div class="head"><a class="tt" href="${esc(p.url)}">${esc(p.title)}</a><span class="pct">${pct(p.known || 0, p.n)}%</span></div>
<div class="meter"><i style="width:${pct(p.known || 0, p.n)}%"></i></div>
<div class="meta"><span>${p.known || 0} of ${p.n} known</span>${p.dueNow != null ? `<span>${p.dueNow} due</span>${p.newN > 0 ? `<span>${p.newN} new</span>` : ''}` : p.due != null ? `<span>${p.due} due</span>` : ''}</div>
<div class="sub">${when(p.studied)}${!p.due && p.next ? ` · next ${back(p.next)}` : ''}${p.exam && daysTo(p.exam) >= 0 ? ` · exam ${md(p.exam)}, about ${p.ready ?? 0}% ready` : ''}</div>
<div class="row"><a class="b1 sm" href="${esc(go(p))}">study</a><span class="gap"></span><button class="more" type="button" data-more="${esc(p.id)}" aria-label="more for ${esc(p.title)}">···</button></div></article>`;
  return `${head(`${d.name ? `${d.name}'s` : 'your'} study sets`)}
<style>${UI_CSS}
.mk{margin:0 0 .5rem}.planl{font-size:.875rem;color:var(--muted);margin:0 0 1.4rem;text-align:center}
@media (min-width:760px){.mk,.planl{display:none}}
.today{display:grid;gap:.75rem;grid-template-columns:1fr;margin:.2rem 0 .4rem}@media (min-width:760px){.today{grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))}}
.stat .b1{margin-top:auto;align-self:stretch;white-space:normal;text-align:center;line-height:1.25;padding:.55rem 1rem;max-width:100%}
.skt{cursor:pointer}.skt:hover{outline:1.5px solid var(--line2)}
.wk{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.3rem;width:100%;max-width:16rem;margin:.1rem 0}.wk span{display:grid;place-items:center;width:100%;max-width:2rem;aspect-ratio:1;justify-self:center;border-radius:50%;border:1.5px solid var(--line2);font-size:.8125rem;font-weight:650;color:var(--muted)}.wk .on{background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}
dialog .wk{margin:.2rem 0 .8rem}dialog .wk span{max-width:2.4rem}
.sethead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1rem;margin:1.8rem 0 .8rem}.sethead .sec{margin:0}
.sort{display:flex;gap:.4rem;flex-wrap:wrap}#find{margin:0 0 .8rem}
.sets{display:grid;gap:.8rem;grid-template-columns:1fr}@media (min-width:560px){.sets{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (min-width:1100px){.sets{grid-template-columns:repeat(3,minmax(0,1fr))}}
.set{border:1.5px solid var(--line2);border-radius:1.1rem;padding:1.1rem 1.15rem .9rem;background:var(--card);display:flex;flex-direction:column;gap:.55rem;transition:border-color .15s,transform .15s}
.set:hover{border-color:var(--ink);transform:translateY(-2px)}
/* The whole tile opens the set page (Ethan, 2026-11-24: "i should be able to click on a set and have it bring me to the set page"); study and the menu sit above it. */
.set{position:relative;cursor:pointer}.set .tt::after{content:"";position:absolute;inset:0;border-radius:inherit}.set .row .b1,.set .more{position:relative;z-index:1}.newt{cursor:pointer}
.set .head{display:flex;align-items:baseline;justify-content:space-between;gap:.8rem}.set .tt{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;letter-spacing:-.01em;line-height:1.2;color:var(--ink);text-decoration:none;overflow-wrap:anywhere}.set .tt:hover{text-decoration:underline}
.set .pct{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;color:var(--muted)}
.set .meta{display:flex;gap:1rem;font-size:.875rem;font-weight:600}.set .sub{color:var(--muted);font-size:.8125rem}
.set .row{display:flex;align-items:center;gap:.6rem;margin-top:auto;padding-top:.3rem}.set .gap{flex:1}
.more{width:2.75rem;height:2.75rem;border-radius:50%;border:0;background:none;color:var(--ink);font-size:1.2rem;font-weight:700;letter-spacing:.05em;cursor:pointer}.more:hover{background:var(--soft)}
.newt{border-style:dashed;justify-content:center;align-items:center;text-align:center;min-height:9rem;color:var(--ink);text-decoration:none}.newt b{font-weight:650}.newt span{color:var(--muted);font-size:.875rem}.newt:hover{transform:none}
.menu{display:grid;gap:.5rem}.menu form{margin:0}.menu .b2{width:100%}.menu .bad{color:var(--bad);border-color:var(--bad)}
.opts{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}.opts label{cursor:pointer}.opts input{position:absolute;opacity:0}.opts span{display:flex;align-items:center;min-height:2.25rem;border:1.5px solid var(--line2);border-radius:99px;padding:0 .95rem;font-weight:600;font-size:.875rem}
.opts input:checked+span{border-color:var(--ink);background:var(--hl-soft)}.opts input:focus-visible+span{outline:2px solid var(--ink)}
.dlgrow{display:flex;gap:.6rem;flex-wrap:wrap}
</style></head><body class="frame w-app has-tabs">
${band({ signed: true, active: 'sets', me: meOf(d), h1: `${d.name ? `${esc(d.name.toLowerCase())}'s` : 'your'} study sets` })}
<main id="main" class="sheet"><div class="in">
<a class="b2 full mk" href="/study/new">+ make a set yourself</a>
${today}
${sets.length ? `<div class="sethead"><h2 class="sec">your sets</h2><div class="sort" role="group" aria-label="sort your sets"><button class="chip" type="button" data-sort="due" aria-pressed="true">due first</button><button class="chip" type="button" data-sort="new" aria-pressed="false">newest</button><button class="chip" type="button" data-sort="name" aria-pressed="false">name</button></div></div>
${sets.length > 6 ? '<input type="search" id="find" placeholder="search your sets" aria-label="search your sets">' : ''}
<div class="sets" id="grid">${sets.map(tile).join('\n')}
<a class="set newt" href="/study/new"><b>+ new set</b><span>type cards, paste a list or upload a file</span></a></div>`
    : `<div class="empty-s">${MASCOT}<h3>make your first set</h3><p>type cards one by one, paste a list from your notes or another app${d.google ? '' : ', or ask dimpy'}.</p><div class="dlgrow"><a class="b1" href="/study/new">make a set</a><a class="b2" href="/study/new?upload=1">upload a file</a><a class="b2" href="/study/new?paste=1">paste a list</a></div></div>`}
<p class="fine" id="streakOn" hidden>your streak is hidden. <button class="link" type="button" id="streakShow">show it</button></p>
</div>${foot()}</main>
${tabs('sets')}
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
${streakDlg}
<dialog class="dlg" id="moreDlg" aria-labelledby="moreH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="moreH"></h2>
<div class="menu" id="menuMain"><a class="b2" id="mOpen">open the set</a><button class="b2" type="button" id="mShare">share</button><button class="link" type="button" id="mFor" aria-haspopup="dialog">link length</button><a class="b2" id="mEdit">edit cards</a><button class="b2 bad" type="button" id="mDel">delete</button></div>
<div class="menu" id="menuDel" hidden><p>delete this set and its progress? this can't be undone.</p><form method="post" action="/study" id="delForm">${hidden(u, 'delete')}<button class="b1 full">delete it</button></form><button class="b2" type="button" data-close>cancel</button></div></dialog>
<dialog class="dlg" id="shareDlg" aria-labelledby="shareH"><button class="x" type="button" data-close aria-label="close">×</button><h2 id="shareH">share</h2>
<form method="post" action="/study">${hidden(u, 'share', '', '/me')}<div class="opts">${[[1, '1 day'], [7, '7 days'], [30, '30 days'], [0, 'no end date']].map(([n, l]) => `<label><input type="radio" name="days" value="${n}"${n === SHARE_DEFAULT_DAYS ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
<button class="b1 full">share</button></form><p>you can see or stop your links under <a href="/me">you</a>.</p></dialog>
<script type="application/json" id="sets">${data(sets.map((p) => ({ id: p.id, title: p.title, open: p.url, n: p.n })))}</script>
<script nonce="${nonce}">
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
${FRAME_JS}
${SHARE_JS}
holdFor(${data(u.split('.')[0])});
// Account settings (src/studysync.js setPrefs): sort order and a hidden streak follow the student to any device.
const PREFS=${data(d.prefs || {})},pref=(b)=>fetch('/prefs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({u:${data(u)},...b})}).catch(()=>{});
// A Google account has no time zone from Dimpy: the browser says which, so the study day ends at their midnight.
${d.google ? "try{const z=Intl.DateTimeFormat().resolvedOptions().timeZone;if(z&&z!==PREFS.tz)pref({tz:z})}catch(e){}" : ""}
const $=(x)=>document.getElementById(x),SETS=JSON.parse($('sets').textContent);
// Sort and search the grid on this page; the newest set is first in the list the page came with.
const grid=$('grid');function order(by){if(!grid)return;const t=[...grid.querySelectorAll('article.set')],n=grid.querySelector('.newt');
t.sort((a,b)=>by==='name'?a.dataset.name.localeCompare(b.dataset.name):by==='new'?a.dataset.i-b.dataset.i:(b.dataset.due-a.dataset.due)||(a.dataset.i-b.dataset.i)).forEach((x)=>grid.insertBefore(x,n));
document.querySelectorAll('[data-sort]').forEach((b)=>b.setAttribute('aria-pressed',String(b.dataset.sort===by)))}
document.querySelectorAll('[data-sort]').forEach((b)=>{b.onclick=()=>{order(b.dataset.sort);PREFS.sort=b.dataset.sort;pref({sort:b.dataset.sort})}});order(PREFS.sort||'due');
if($('find'))$('find').oninput=()=>{const q=$('find').value.trim().toLowerCase();grid.querySelectorAll('article.set').forEach((x)=>{x.hidden=Boolean(q)&&!x.dataset.name.includes(q)})};
// The "..." menu of a set: open, share, edit, delete (delete asks first).
let cur=null;document.querySelectorAll('[data-more]').forEach((b)=>{b.onclick=()=>{cur=SETS.find((s)=>s.id===b.dataset.more);$('moreH').textContent=cur.title;$('mOpen').href=cur.open;$('mEdit').href='/study/edit/'+cur.id;
$('menuMain').hidden=false;$('menuDel').hidden=true;$('delForm').querySelector('[name=v]').value='cards:'+cur.id;$('shareH').textContent='share '+cur.title;$('shareDlg').querySelector('[name=v]').value='cards:'+cur.id;$('moreDlg').showModal()}});
$('mDel').onclick=()=>{$('menuMain').hidden=true;$('menuDel').hidden=false};
{const press=shareForm($('shareDlg'),$('mFor'),()=>[cur.title,cur.n]);$('mShare').onclick=()=>{$('moreDlg').close();press()};$('mFor').onclick=()=>{$('moreDlg').close();$('shareDlg').showModal()}}
// The streak: shown unless hidden on this device; the tile opens its details.
const sOff=()=>PREFS.streakOff===true;function streakView(){const b=$('streakBtn');if(!b)return;b.hidden=sOff();$('streakOn').hidden=!sOff()}
if($('streakBtn')){streakView();$('streakBtn').onclick=()=>$('streakDlg').showModal();
$('streakOff').onclick=()=>{PREFS.streakOff=true;pref({streakOff:true});$('streakDlg').close();streakView()};$('streakShow').onclick=()=>{PREFS.streakOff=false;pref({streakOff:false});streakView()}}
// What this browser kept before signing in: sets made here (the editor below keeps each as dimpy-cards-<id>-d),
// community decks studied here (their set page keeps the same copy), and a share-link deck they pressed save on (24 hex,
// marked keep; without the press a share-link deck never goes in). Each goes to /merge in its own request and becomes
// one of their sets, with its progress. A deck that went in is removed from the browser; one that did not stays and is
// sent again on the next visit, when the connection comes back, or from "try again". Sending one twice lands on the
// same set (src/studysync.js mergeGuest).
async function guestUp(){if(guestUp.on)return;guestUp.on=1;let n=0,full=0,bad=0;const slow=setTimeout(()=>toast('saving your progress to your account...',60000),1000);
for(const kd of Object.keys(localStorage).filter((k)=>/^dimpy-cards-([0-9a-f]{12}|[0-9a-f]{24})-d$/.test(k))){const K=kd.slice(0,-2);
try{const d=JSON.parse(localStorage.getItem(kd));if(K.length>24&&!d.keep)continue;const r=await fetch('/merge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({u:${data(u)},src:K.slice(12),from:d.from,title:d.title,cards:d.cards,prog:JSON.parse(localStorage.getItem(K)||'{}'),exam:localStorage.getItem(K+'-exam')||undefined,plan:JSON.parse(localStorage.getItem(K+'-plan')||'null')||undefined})}),j=r.ok?await r.json():null;
if(j&&j.ok){n++;Object.keys(localStorage).filter((k)=>k===K||k.startsWith(K+'-')).forEach((k)=>localStorage.removeItem(k))}else if(j&&j.why==='full')full++;else bad++}catch(e){bad++}}
clearTimeout(slow);guestUp.on=0;if(n)return location.replace('/study?why=merged');
if(full)toast('your account has 40 sets, so a deck from this device was not added. delete a set, then open this page again. logging out deletes it from this device.',12000);
else if(bad)toast("couldn't save your progress to your account yet. it is still on this device.",8000,'try again',guestUp)}
guestUp();addEventListener('online',guestUp);
</script>
</body></html>`;
}

// The form on /me to change a username they claimed, once the wait is over. One we gave them is changed on /welcome.
const nameForm = (u, user) => `<form id="uform" method="post" action="/study">${hidden(u, 'username', '', '/me')}<label for="uname">change your username</label>
<div class="uline"><span class="ufield"><span>@</span><input type="text" id="uname" name="name" maxlength="21" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="uSay"></span><button class="b1 sm">change it</button></div>
<p id="uSay" role="status"></p>
<p>links to @${esc(user.name)} will stop working. you can change it again in 30 days.</p></form>`;

// You (/me): the profile shown on published decks, the plan, shared links, appearance, log out and deleting the account.
export function meHtml(d, u, nonce = '') {
  const shares = d.shares || [];
  const tally = (s) => { const t = [['opened', s.opens], ['saved', s.saves]].filter((x) => x[1] > 0).map(([w, n]) => `${w} ${n} time${n === 1 ? '' : 's'}`).join(', '); return t && `<br>${t}`; };
  const day = (at) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase();
  const mine = d.profile?.user?.name && { path: `/@${d.profile.user.name}`, url: `${new URL(d.mcp).origin}/@${d.profile.user.name}` };
  const wait = d.profile?.user?.next ? day(d.profile.user.next) : '';
  return `${head('you · cramdeck')}
<style>${UI_CSS}
.box{border:1.5px solid var(--line2);border-radius:1.1rem;background:var(--card);padding:1.1rem 1.2rem;margin:0 0 .8rem}.box h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;margin:0 0 .35rem}
.box p{margin:.2rem 0;color:var(--ink2);line-height:1.45}.box code{overflow-wrap:anywhere;font-size:.9375rem}${STEPS_CSS}.box .share{margin-top:.6rem}.box .fine{margin:.5rem 0 0;font-size:.875rem}
.prow{display:flex;align-items:center;gap:1rem}.prow .pfp{width:3.4rem;height:3.4rem;font-size:1.3rem}.prow b{font-size:1.125rem}.prow .gap{flex:1}
#profile{margin-top:1rem;display:grid;gap:.7rem}.picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(3rem,1fr));gap:.4rem}.pick{border:2px solid transparent;border-radius:50%;padding:2px;background:none;cursor:pointer}.pick img{display:block;width:100%;border-radius:50%}.pick[aria-pressed=true]{border-color:var(--ink)}#profile label,#uform label{font-size:.875rem;font-weight:650}#uform,.box .uoff{margin-top:1.1rem;padding-top:1.1rem;border-top:1px solid var(--line)}
.uline{display:flex;align-items:center;gap:.6rem;margin:.4rem 0 0}.ufield{position:relative;flex:1;min-width:0;max-width:20rem}.ufield span{position:absolute;left:.95rem;top:50%;transform:translateY(-50%);color:var(--muted)}.ufield input[type=text]{padding-left:2rem}#uform p{margin:.5rem 0 0;font-size:.875rem}#uSay{font-weight:600;color:var(--good)}#uSay:empty{display:none}#uSay.no{color:var(--bad)}.file:focus-within{outline:2px solid var(--ink);outline-offset:3px;border-radius:.2rem}
.box .uoff{font-size:.875rem}.box .uoff{margin-bottom:0}.prow a{text-underline-offset:.3em}
.prow a{color:var(--ink2);font-size:.875rem;overflow-wrap:anywhere}
.file{font-size:.875rem;font-weight:650;color:var(--ink);cursor:pointer;text-decoration:underline}.file input{position:absolute;opacity:0;width:1px;height:1px}
.share{display:flex;align-items:center;gap:.8rem;border-top:1px solid var(--line);padding:.7rem 0}.share:first-of-type{border-top:0}.share>div{flex:1;min-width:0}.share b{display:block;overflow-wrap:anywhere}.share small{color:var(--muted);font-size:.8125rem}.share form{margin:0}.b2[hidden]{display:none}@media (max-width:559px){.sl{flex-wrap:wrap}.sl>div{flex-basis:100%}}
.rowb{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin-top:.6rem}.rowb form{margin:0}.gone{font-size:.875rem;color:var(--ink2);line-height:1.45}.gone label{display:block;margin:.2rem 0 .6rem}
</style></head><body class="frame w-study has-tabs">
${band({ signed: true, active: 'you', me: meOf(d), h1: 'you' })}
<main id="main" class="sheet"><div class="in">
${d.profile ? `<section class="box"><h2>profile</h2><div class="prow">${pfp(d.profile.name, d.profile.pic)}<div><b>${esc(d.profile.name)}</b>${mine ? `<br><a href="${esc(mine.path)}">${esc(mine.url.replace(/^https?:\/\//, ''))}</a>` : ''}</div></div>
<div class="rowb" id="meRow">${mine && d.profile.user.given && !wait ? '<a class="b1 sm" href="/welcome">claim your username</a>' : mine ? `<button class="b1 sm" type="button" id="uShare" data-url="${esc(mine.url)}">share my page</button>` : ''}<button class="b2 sm" type="button" id="meBtn">edit profile</button></div>
<form id="profile" method="post" action="/study" hidden>${hidden(u, 'profile', '', '/me')}
<div class="prow"><span id="picShow">${pfp(d.profile.name, d.profile.pic)}</span><div><label class="file">choose a picture<input type="file" id="picFile" accept="image/*"></label>${d.profile.pic ? '<br><label class="fine"><input type="checkbox" id="picNone"> remove my picture</label>' : ''}</div></div>
<div class="picks" role="group" aria-label="or pick a picture">${AVATARS.map((_, n) => `<button type="button" class="pick" aria-pressed="false" aria-label="picture ${n + 1}"><img src="/img/pfp/${n + 1}.jpg" alt="" loading="lazy"></button>`).join('')}</div>
<input type="hidden" name="pic" id="pic" value="">${mine ? '' : `<label for="pname">your name</label><input type="text" id="pname" name="name" value="${esc(d.profile.own)}" maxlength="30" required>`}
<div class="rowb"><button class="b1 sm">save profile</button><button class="link" type="button" id="meCancel">cancel</button></div></form>
${mine && d.profile.user.given && wait ? `<p class="uoff">you can claim a username from ${wait}.</p>` : ''}${mine && !d.profile.user.given ? `<div id="uedit" hidden>${wait ? `<p class="uoff">you can change your username from ${wait}.</p>` : nameForm(u, d.profile.user)}</div>` : ''}</section>` : ''}
${d.google ? '' : `<section class="box"><h2>your plan</h2><p>${planLine(d)}</p></section>`}
<section class="box"><h2>shared links</h2>${shares.length ? shares.map((s) => `<div class="share sl"><div><b>${esc(s.title)}</b><small>${s.until ? `works until ${new Date(s.until).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase()}` : 'no end date'}${tally(s)}</small></div>
<button class="b1 sm" type="button" data-copy="${esc(s.url)}">copy link</button><button class="b2 sm" type="button" data-send="${esc(s.url)}" data-title="${esc(s.title)}" data-n="${s.n}" hidden>send</button><form method="post" action="/study">${hidden(u, 'unshare', s.sh, '/me')}<button class="link">stop sharing</button></form></div>`).join('\n') : '<p class="fine">none yet. to share a set, open the menu on it on your sets page.</p>'}</section>
<section class="box" id="connections"><h2>manage connections</h2>
${d.google ? '' : '<div class="share"><div><b>dimpy</b><small>texts you your study link and reminders</small></div></div>'}
${(d.apps || []).map((a) => `<div class="share"><div><b>${esc(a.name)}</b><small>${a.v >= 3 ? 'can read and add sets, change and remove their cards, share and publish them, set exam dates, and see and make crews' : a.v >= 2 ? 'can read and add sets, share and publish them, set exam dates, and see and make crews' : 'can read your sets and add cards. disconnect and connect it again for crews, sharing and the community'}. connected ${day(a.at)}, last used ${day(a.used)}</small></div><form method="post" action="/study">${hidden(u, 'disconnect', a.id, '/me')}<button class="link">disconnect</button></form></div>`).join('\n')}
${(d.apps || []).length || !d.google ? '' : '<p class="fine">nothing is connected yet.</p>'}</section>
<section class="box" id="ai"><h2>add cramdeck to your ai</h2><p>have your claude or chatgpt write sets straight into this account. copy this address, then follow the steps for your app.</p>
<div class="rowb" style="margin-bottom:.8rem"><code>${esc(d.mcp)}</code><button class="b1 sm" type="button" data-copy="${esc(d.mcp)}">copy address</button></div>
${connectSteps(d.mcp)}
<p class="fine"><a href="/connect">the full guide</a></p></section>
<p class="fine" id="streakOn" hidden>your streak is hidden. <button class="link" type="button" id="streakShow">show it</button></p>
<section class="box"><h2>account</h2><div class="rowb"><form method="post" action="/logout"><button class="b2 sm">log out</button></form><a class="chip" href="/privacy">privacy</a><a class="chip" href="/terms">terms</a></div>
${d.google ? `<form class="gone" method="post" action="/study" style="margin-top:1rem">${hidden(u, 'delete_account')}<label><input type="checkbox" name="sure" value="yes" required> delete my cramdeck account and every set in it. this can't be undone.</label><button class="b2 sm" style="color:var(--bad);border-color:var(--bad)">delete my account</button></form>` : '<p>to delete your account, text dimpy "delete my account".</p>'}</section>
</div>${foot()}</main>
${tabs('you')}
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script nonce="${nonce}">
${FRAME_JS}
${SHARE_JS}
// Account settings (src/studysync.js setPrefs): sort order and a hidden streak follow the student to any device.
const PREFS=${data(d.prefs || {})},pref=(b)=>fetch('/prefs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({u:${data(u)},...b})}).catch(()=>{});
const $=(x)=>document.getElementById(x);
if(navigator.share)document.querySelectorAll('[data-send]').forEach((b)=>{b.hidden=false;b.onclick=()=>shareLink(b.dataset.send,shareText(b.dataset.title,Number(b.dataset.n)))});
document.querySelectorAll('[data-copy]').forEach((b)=>{b.onclick=async()=>{try{await navigator.clipboard.writeText(b.dataset.copy);toast('link copied')}catch(e){prompt('copy this link',b.dataset.copy)}}});
if(PREFS.streakOff){$('streakOn').hidden=false;$('streakShow').onclick=()=>{pref({streakOff:false});$('streakOn').hidden=true;toast('streak shown on your sets')}}
const prof=$('profile');if(prof){const edit=(on)=>{prof.hidden=!on;$('meRow').hidden=on;if($('uedit'))$('uedit').hidden=!on};$('meBtn').onclick=()=>{edit(true);($('pname')||$('picFile')).focus()};$('meCancel').onclick=()=>{edit(false);$('meBtn').focus()};
if($('uShare'))$('uShare').onclick=()=>shareLink($('uShare').dataset.url,'my flashcard decks on cramdeck');
// A username is checked as it is typed, a moment after the last key. Only the answer to what is in the field now shows.
const uf=$('uform');if(uf){const un=$('uname'),say=$('uSay'),on=(d)=>new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric'}).toLowerCase();
const WHY={shape:()=>'use 3 to 20 letters, numbers or _, with at least one letter.',name:()=>'that username is not allowed. try another.',taken:(n)=>'@'+n+' is taken. try another.',soon:(n,j)=>'you can claim one again from '+on(j.next)+'.',slow:()=>'too many tries. wait a minute.'};
const show=(n,j)=>{const w=j&&WHY[j.why];say.className=j&&j.why?'no':'';say.textContent=w?w(n,j):j&&j.has?'@'+n+' is already yours.':j&&j.name?'@'+n+' is free.':"couldn't check that. try again."};
let wait;un.oninput=()=>{const v=un.value.toLowerCase().replace(/[@\\s]/g,'');if(v!==un.value)un.value=v;clearTimeout(wait);say.className='';say.textContent='';if(v.length<3)return;
wait=setTimeout(async()=>{let j=null;try{j=await(await fetch('/me/username?n='+encodeURIComponent(v))).json()}catch(e){}if(un.value===v&&!uf.busy)show(v,j)},350)};
uf.onsubmit=async(e)=>{e.preventDefault();if(uf.busy)return;clearTimeout(wait);uf.busy=true;const n=un.value;let j=null;
try{const r=await fetch('/study',{method:'POST',headers:{accept:'application/json'},body:new URLSearchParams(new FormData(uf))});j=await r.json()}catch(x){}
uf.busy=false;if(j&&j.ok)return location.replace('/me?why=claimed');show(n,j&&j.why?j:null);un.focus()}}
const picks=[...document.querySelectorAll('.pick')],pressed=(b)=>picks.forEach((x)=>x.setAttribute('aria-pressed',String(x===b)));
if($('picNone'))$('picNone').onchange=(e)=>{$('pic').value=e.target.checked?'none':'';pressed(null)};
// A chosen file or one of ours: cut square, 128 px, small enough to store.
const use=(img)=>{if($('picNone'))$('picNone').checked=false;const c=document.createElement('canvas');c.width=c.height=128;const w=img.naturalWidth,h=img.naturalHeight,k=Math.min(w,h);c.getContext('2d').drawImage(img,(w-k)/2,(h-k)/2,k,k,0,0,128,128);
let q=.85,v=c.toDataURL('image/jpeg',q);while(v.length>23000&&q>.3){q-=.15;v=c.toDataURL('image/jpeg',q)}$('pic').value=v;$('picShow').innerHTML='<img class="pfp" alt="">';$('picShow').firstChild.src=v};
picks.forEach((b)=>{b.onclick=()=>{const i=b.firstChild;if(i.complete&&i.naturalWidth){use(i);pressed(b)}}});
$('picFile').onchange=()=>{const f=$('picFile').files[0];if(!f)return;const img=new Image();img.onload=()=>{use(img);pressed(null);URL.revokeObjectURL(img.src)};img.src=URL.createObjectURL(f)}}
</script>
</body></html>`;
}

// The editor (/study/new, /study/edit/<id>): a focus page with no bars, a close button and save. Card by card, or a
// pasted list (and a file upload) with a preview of what it makes; both save the same set. back: where save returns to.
// guest ({ origin }): the same editor at /new for a visitor who is not signed in (Ethan, 2026-12-22, on "make a set
// without signing up": "yup start building it"). The set is kept in this browser (dimpy-cards-<id>-d) and never sent;
// /new/<id> studies it, /new?edit=<id> edits it, and the sets page adds it to their account once they sign in (guestUp).
export function editorHtml(d, u, nonce = '', set = null, back = '', guest = null) {
  return `${guest ? head('free flashcard maker, no sign-up · cramdeck', `<meta name="description" content="Make a flashcard set and study it right away, without an account. Type cards, paste a list from Quizlet or Anki, or turn a PowerPoint or PDF into cards."><link rel="canonical" href="${esc(guest.origin)}/new"><meta property="og:title" content="make a flashcard set"><meta property="og:description" content="type, paste or upload your notes and study right away. free, no sign-up."><meta property="og:site_name" content="Cramdeck"><meta property="og:url" content="${esc(guest.origin)}/new">${ogPic(guest.origin)}`) : head(set ? `edit ${set.title}` : 'new set')}
<style>${UI_CSS}
body.focus{background:var(--paper)}
.fbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:.8rem;max-width:46rem;margin:0 auto;padding:max(.7rem,env(safe-area-inset-top)) 1.25rem .7rem;background:var(--paper)}
.fbar b{flex:1;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem}
.xbtn{display:grid;place-items:center;width:2.75rem;height:2.75rem;border-radius:50%;background:var(--soft);color:var(--ink);text-decoration:none;font-size:1.4rem;line-height:1}
main{max-width:46rem;margin:0 auto;padding:.4rem 1.25rem max(2rem,env(safe-area-inset-bottom));width:100%}
label.lbl{display:block;font-size:.875rem;font-weight:650;margin:0 0 .35rem}.title{font-size:1.125rem!important;font-weight:650;margin:0 0 1rem}
.seg{display:flex;background:var(--soft);border-radius:99px;padding:.25rem;margin:0 0 1rem;max-width:22rem}.seg button{flex:1;border:0;background:none;min-height:2.5rem;border-radius:99px;font:inherit;font-weight:650;font-size:.875rem;color:var(--muted);cursor:pointer}.seg button[aria-pressed=true]{background:var(--btn);color:var(--btn-ink)}
.cards{display:grid;gap:.6rem;counter-reset:c}
.chrow{display:grid;grid-template-columns:1.6rem 1fr auto;gap:.5rem;align-items:center;margin-top:.8rem}.chrow:first-child{margin-top:0}.chrow::before{content:'§';font-family:Fraunces,Georgia,serif;text-align:right;color:var(--muted)}.chrow input{font-weight:650}
.cardrow{display:grid;grid-template-columns:1.6rem 1fr auto;gap:.5rem;align-items:start;counter-increment:c}
.cardrow::before{content:counter(c);font-size:.8125rem;color:var(--muted);padding-top:.8rem;text-align:right}
.cardrow .two{display:grid;gap:.4rem;grid-template-columns:1fr}@media (min-width:560px){.cardrow .two{grid-template-columns:1fr 1.6fr}}
.cardrow textarea{min-height:2.9rem;resize:vertical;field-sizing:content}
.x{border:0;background:none;color:var(--muted);font-size:1.3rem;line-height:1;width:2.75rem;height:2.75rem;cursor:pointer}
.bar2{display:flex;flex-wrap:wrap;gap:.8rem;align-items:center;justify-content:space-between;margin-top:1rem}.bar2 .link{min-height:2.75rem}
.add{border:2px dashed var(--ink);background:none;border-radius:.8rem;min-height:2.75rem;padding:0 1.1rem;color:var(--ink);font:inherit;font-weight:650;cursor:pointer}
.file{font-size:.875rem;font-weight:650;color:var(--ink);cursor:pointer;text-decoration:underline}.file input{position:absolute;opacity:0;width:1px;height:1px}
.xrow{margin:0 0 1rem}.xrow .chip input{border:0;background:none;color:inherit;font:inherit;padding:0;margin-left:.2rem;width:7.6rem}
#pasteText{min-height:13rem}#quizlet{background:var(--soft);border-radius:1.1rem;padding:.9rem 1rem;margin:0 0 1rem;font-size:.875rem;line-height:1.45}#quizlet ol{margin:.35rem 0 0;padding-left:1.2rem}
.drop{display:block;text-align:center;padding:2rem 1.1rem;cursor:pointer}.drop input{position:absolute;opacity:0;width:1px;height:1px}.drop.over,.drop:focus-within{background:var(--card)}
#upStat{margin:.8rem 0 0;font-weight:650;font-size:.875rem}#note{margin:0 0 .8rem;font-size:.875rem;line-height:1.45}
#left{margin-top:1.2rem;font-size:.875rem}#left summary{font-weight:650;cursor:pointer;min-height:2.75rem;display:flex;align-items:center}#left div div{display:flex;gap:.8rem;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:.5rem 0}#left span{min-width:0;overflow-wrap:anywhere;color:var(--ink2)}.sep{margin:.45rem 0 0;font-size:.875rem;color:var(--muted)}
.tip{display:flex;gap:.8rem;align-items:flex-start;background:var(--soft);border-radius:1.1rem;padding:.9rem 1rem;margin:0 0 .8rem;color:var(--ink);text-decoration:none}.tip i{flex:none;display:grid;place-items:center;width:1.5rem;height:1.5rem;border-radius:50%;background:var(--btn);color:var(--btn-ink);font:600 .95rem/1 Fraunces,Georgia,serif}.tip span{display:grid;gap:.25rem}.tip b{font-size:.875rem;font-weight:650;line-height:1.4}.tip small{font-size:.8125rem;color:var(--muted);text-decoration:underline}
#prev b{display:block;font-size:.875rem;margin:.8rem 0 .4rem}#prev .pv{display:grid;grid-template-columns:1fr 1.6fr;gap:.4rem .8rem;font-size:.875rem;border:1.5px solid var(--line2);border-radius:.8rem;padding:.6rem .8rem;background:var(--card)}#prev .pv span{overflow-wrap:anywhere}#prev .pv span:nth-child(odd){font-weight:650}#prev small{color:var(--muted);font-size:.8125rem}
${guest ? '.guest{margin:0 0 1rem;line-height:1.45;color:var(--ink2)}.lost{display:flex;flex-wrap:wrap;align-items:center;gap:.7rem 1rem;border:1.5px solid var(--line2);border-radius:1.1rem;background:var(--card);padding:1rem 1.1rem;margin:0 0 1.2rem}.lost div{flex:1 1 14rem}.lost p{margin:.25rem 0 0;font-size:.875rem;line-height:1.45;color:var(--ink2)}#mine{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:0 0 1.2rem}#mine b{flex-basis:100%;font-size:.875rem;font-weight:650}#mine .chip{max-width:100%;min-height:2.75rem}#mine .chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' : ''}
</style></head><body class="focus">
<form id="editor"${guest ? '' : ' method="post" action="/study"'}>${guest ? '' : `${hidden(u, set ? 'cards_edit' : 'cards_new', set ? set.id : '', back)}<input type="hidden" name="cards" id="cardsJson">`}
<header class="fbar"><a class="xbtn" id="shut" href="${guest ? '/' : esc(back || '/study')}" aria-label="close without saving">×</a><b id="what">${set ? 'edit set' : 'new set'}</b><button class="b1 sm" id="saveBtn">save set</button></header>
<main id="main">${guest ? `${guest.lost ? '\n<div class="lost" role="status"><div><b>that set is not in this browser</b><p>it may be on the device you made it on, or in your account.</p></div><a class="b2 sm" href="/dimpyonboarding">sign in</a></div>' : ''}
<nav id="mine" aria-label="sets in this browser" hidden><b>your sets in this browser</b></nav>
<p class="guest">no sign-up needed. this set stays in this browser.</p>` : ''}
<label class="lbl" for="title">set name</label><input type="text" class="title"${guest ? '' : ' name="title"'} id="title" placeholder="like bio ch 3" maxlength="80" required>
<div class="xrow" id="examRow" hidden><label class="chip on">exam<input type="date" name="exam" id="exam" aria-label="exam date"></label><input type="hidden" name="off" id="off"></div>
<div class="seg" role="group" aria-label="how to add cards"><button type="button" id="toRows" aria-pressed="true">card by card</button><button type="button" id="toPaste" aria-pressed="false">paste a list</button><button type="button" id="toUp" aria-pressed="false">upload a file</button></div>
<div id="rows"><p id="note" aria-live="polite" hidden></p><div class="cards" id="cardList"></div><div class="bar2"><button class="add" type="button" id="addCard">+ add card</button><button class="link" type="button" id="addChap">+ add chapter</button></div><details id="left" hidden><summary></summary><div></div></details></div>
<div id="paste" hidden><div id="quizlet" hidden><b>from quizlet</b><ol>${QUIZLET_STEPS}<li>paste it in the box below.</li></ol></div><label class="lbl" for="pasteText">one card a line</label><textarea id="pasteText" placeholder="term - definition. quizlet, knowt and anki exports work. a line like ## cells starts a chapter."></textarea><div id="prev" aria-live="polite"></div>
</div>
<div id="up" hidden>${guest ? '' : '<a class="tip" href="/connect" target="_blank" rel="noopener"><i aria-hidden="true">i</i><span><b>we recommend using your own ai to upload these for the best results.</b><small>connect claude or chatgpt</small></span></a>'}
<label class="add drop" id="drop">choose a file<input type="file" id="file" accept=".pptx,.pdf,.docx,.xlsx,.odp,.odt,.ods,.txt,.md,.csv,.tsv,.html,.htm,.rtf,image/*"></label>
<p class="sep">powerpoint, pdf, word, excel, a photo of notes or a text file. it is read on your device and never uploaded.</p><p id="upStat" role="status"></p></div>
</main></form>${guest ? '\n<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>' : ''}
<script type="application/json" id="set">${data(set ? { title: set.title, cards: set.cards || [] } : null)}</script>
<script nonce="${nonce}">
${guest ? `${FRAME_JS}
${HANDED_JS}
holdFor('');
const EDIT=(new URLSearchParams(location.search).get('edit')||'').match(/^[0-9a-f]{12}$/)?.[0]||'',kept=(id)=>{try{return JSON.parse(localStorage.getItem('dimpy-cards-'+id+'-d'))}catch(e){return null}};` : HANDED_JS}
const $=(x)=>document.getElementById(x),SET=${guest ? "[EDIT&&kept(EDIT)].find((s)=>s&&s.own)||null" : "JSON.parse($('set').textContent)"},list=$('cardList');
function row(front,back){const r=document.createElement('div');r.className='cardrow';r.innerHTML='<div class="two"><textarea rows="1" maxlength="300" placeholder="term" aria-label="term"></textarea><textarea rows="1" maxlength="600" placeholder="definition" aria-label="definition"></textarea></div><button type="button" class="x" aria-label="delete card">×</button>';
const [a,b]=r.querySelectorAll('textarea');a.value=front||'';b.value=back||'';r.querySelector('.x').onclick=()=>{r.remove();if(!list.querySelector('.cardrow'))row()};
b.addEventListener('keydown',(e)=>{if(e.key==='Enter'&&!e.shiftKey&&r===list.lastElementChild){e.preventDefault();row().querySelector('textarea').focus()}});list.append(r);return r}
// A chapter is a heading row: the cards under it, down to the next one, belong to it.
function chap(name){const r=document.createElement('div');r.className='chrow';r.innerHTML='<input type="text" maxlength="60" placeholder="chapter name" aria-label="chapter name"><button type="button" class="x" aria-label="remove chapter heading">×</button>';r.querySelector('input').value=name||'';r.querySelector('.x').onclick=()=>{r.remove();count()};list.append(r);return r}
function fill(cards){let at='';for(const r of list.children)if(r.className==='chrow')at=r.querySelector('input').value;for(const c of cards){const ch=c.chapter||'';if(ch!==at){chap(ch);at=ch}row(c.front,c.back)}}
// The server's own parser (src/cards.js parseCards), every card (the preview says when it is over 300).
${PARSE_JS}
function parse(text){return parseCards(text,1e9)}
function rowsNow(){const out=[];let ch='';for(const r of list.children){if(r.className==='chrow'){ch=r.querySelector('input').value.trim();continue}const[a,b]=[...r.querySelectorAll('textarea')].map((t)=>t.value.trim());if(a&&b)out.push(ch?{front:a,back:b,chapter:ch}:{front:a,back:b})}return out}
function asText(cards){let at='';return cards.map((c)=>{const ch=c.chapter||'',head=ch===at?'':('## '+ch).trim()+'\\n';at=ch;return head+c.front+'\\t'+c.back}).join('\\n')}
const pasting=()=>!$('paste').hidden;
// Every box shows all of its words, so a card can be checked at a glance (browsers without field-sizing get this).
const fit=(t)=>{if(!CSS.supports('field-sizing','content')&&t.offsetParent){t.style.height='auto';t.style.height=t.scrollHeight+3+'px'}};
function mode(m){for(const [id,b] of [['rows','toRows'],['paste','toPaste'],['up','toUp']]){$(id).hidden=id!==m;$(b).setAttribute('aria-pressed',String(id===m))}if(m==='paste')preview();else{count();list.querySelectorAll('textarea').forEach(fit)}}
function count(){const n=Math.min(rowsNow().length,300);$('saveBtn').textContent=!$('rows').hidden&&n&&!$('note').hidden?'save '+n+' card'+(n===1?'':'s'):'save set'}
// The paste preview: how many cards the list makes and the first three, before saving.
function preview(){const t=$('pasteText').value,p=parse(t),lines=t.split(/\\r?\\n/).filter((l)=>l.trim()&&!/^#[a-z ]+:\\S|^##(\\s|$)/.test(l.trim())).length,skip=Math.max(0,lines-p.length),box=$('prev');box.innerHTML='';if(!lines){$('saveBtn').textContent='save set';return}
const b=document.createElement('b');b.textContent=p.length+' card'+(p.length===1?'':'s')+' found'+(skip?', '+skip+' line'+(skip===1?'':'s')+' skipped (no term and definition)':'')+(p.length>300?'. a set holds 300, so the first 300 are saved':'');box.append(b);
const chs=new Set(p.map((c)=>c.chapter).filter(Boolean)).size;if(chs)b.textContent+=', in '+chs+' chapter'+(chs===1?'':'s');
if(p.length){const g=document.createElement('div');g.className='pv';p.slice(0,3).forEach((c)=>{const x=document.createElement('span'),y=document.createElement('span');x.textContent=c.front;y.textContent=c.back;g.append(x,y)});box.append(g);if(p.length>3){const m=document.createElement('small');m.textContent='and '+(p.length-3)+' more';box.append(m)}}
const n=Math.min(p.length,300);$('saveBtn').textContent=n?'save '+n+' card'+(n===1?'':'s'):'save set'}
$('pasteText').addEventListener('input',preview);
$('toPaste').onclick=()=>{if(pasting())return;$('pasteText').value=asText(rowsNow());mode('paste');$('pasteText').focus()};
$('toRows').onclick=()=>{if(pasting()){const p=parse($('pasteText').value);list.innerHTML='';fill(p.length?p:[{}])}mode('rows')};
$('toUp').onclick=()=>{if(pasting()){const p=parse($('pasteText').value);if(p.length){list.innerHTML='';fill(p)}}mode('up')};
list.addEventListener('input',(e)=>{fit(e.target);count()});list.addEventListener('click',count);
$('addCard').onclick=()=>row().querySelector('textarea').focus();
$('addChap').onclick=()=>{const last=list.lastElementChild,h=chap('');if(last&&last.className==='cardrow'&&![...last.querySelectorAll('textarea')].some((t)=>t.value.trim()))last.remove();row();h.querySelector('input').focus()};
// A file becomes cards here on the device (src/importer.js, served as /import.js).
let busy=false,firstFile='';
const say=(t)=>{$('upStat').textContent=t};
${READER_JS}
async function take(f){if(!f||busy)return;busy=true;say('reading your file');
try{place(await readFile(f),f.name)}catch(e){say(whyNot(e));console.error(e)}
finally{busy=false;$('file').value=''}}
// The cards a file made, into the editor. r is the reader's answer.
function place(r,file){const name=file.replace(/[.][^.]+$/,'').slice(0,80);
if(r.list!==undefined){$('pasteText').value=r.list;if(!$('title').value)$('title').value=name;say('');mode('paste');return}
if(!r.cards.length&&!r.left.length){say("no words found in that file.");return}
if(!$('title').value)$('title').value=name;
list.querySelectorAll('.cardrow').forEach((x)=>{if([...x.querySelectorAll('textarea')].every((t)=>!t.value.trim()))x.remove()});
const had=list.querySelectorAll('.cardrow').length;if(!had)list.innerHTML='';
const room=Math.max(0,300-had),over=r.cards.slice(room),made=r.cards.slice(0,room);
// A second file without chapters of its own: each file is a chapter.
if(had&&!made.some((c)=>c.chapter)){if(firstFile&&!list.querySelector('.chrow'))list.prepend(chap(firstFile));made.forEach((c)=>{c.chapter=name.slice(0,60)})}else if(!had)firstFile=made.some((c)=>c.chapter)?'':name.slice(0,60);
fill(made);if(!list.querySelector('.cardrow'))row();
$('note').textContent=(made.length?made.length+' card'+(made.length===1?'':'s')+' from '+file+'. check them before you save.':'nothing in '+file+' was set out as cards. make them from the lines below.')+(over.length?' a set holds 300, so '+over.length+' are listed below.':'')+(r.notes.length?' '+r.notes.join(' '):'');
$('note').hidden=false;leftover([...over.map((c)=>c.front+': '+c.back),...r.left],!made.length);say('');mode('rows')}
// What did not become a card is listed, one press from being one.
function leftover(lines,open){const box=$('left'),into=box.lastElementChild;into.innerHTML='';box.hidden=!lines.length;box.open=open;
const head=()=>{const n=into.children.length;box.firstElementChild.textContent=n+' line'+(n===1?'':'s')+" didn't become cards";box.hidden=!n};
for(const t of lines){const d=document.createElement('div'),x=document.createElement('span'),b=document.createElement('button');x.textContent=t;b.type='button';b.className='chip';b.textContent='make a card';
b.onclick=()=>{const short=t.length<=80,r=row(short?t:'',short?'':t);d.remove();head();count();r.querySelectorAll('textarea')[short?1:0].focus()};d.append(x,b);into.append(d)}head()}
$('file').onchange=()=>take($('file').files[0]);
const drop=$('drop');['dragenter','dragover'].forEach((n)=>drop.addEventListener(n,(e)=>{e.preventDefault();drop.classList.add('over')}));['dragleave','drop'].forEach((n)=>drop.addEventListener(n,(e)=>{e.preventDefault();drop.classList.remove('over')}));drop.addEventListener('drop',(e)=>take(e.dataTransfer.files[0]));
$('editor').onsubmit=(e)=>{const cards=(pasting()?parse($('pasteText').value):rowsNow()).slice(0,300);if(!cards.length){e.preventDefault();alert('add at least one card with both a term and a definition.');return}${guest ? 'e.preventDefault();keepHere(cards)' : "$('cardsJson').value=JSON.stringify(cards)"}};
${guest ? `${OWN_SET_JS}
// A set that left this browser while it was being edited (signed in from another tab) is kept as a new one.
function keepHere(cards){const id=SET&&kept(EDIT)?EDIT:newId();
try{putOwn(id,$('title').value,cards);if($('exam').value){localStorage.setItem('dimpy-cards-'+id+'-exam',$('exam').value);if($('off').value)localStorage.setItem('dimpy-cards-'+id+'-plan',JSON.stringify({at:Date.now(),days:[0,1,2,3,4,5,6].map((k)=>$('off').value.includes(k)?0:1)}))}}catch(e){$('toPaste').click();toast("this browser has no room to keep the set. your cards are here as text, so you can copy them.",15000);return}
location.replace('/new/'+id)}
if(SET){$('what').textContent='edit set';$('shut').href='/new/'+EDIT}else for(const k of (()=>{try{return Object.keys(localStorage)}catch(e){return[]}})()){const id=(k.match(/^dimpy-cards-([0-9a-f]{12})-d$/)||[])[1],s=id&&kept(id);if(!s||!s.own)continue;
const a=document.createElement('a'),t=document.createElement('span');a.className='chip';a.href='/new/'+id;t.textContent=s.title;a.append(t);$('mine').append(a);$('mine').hidden=false}` : ''}
$('title').value=SET?SET.title:'';fill(SET&&SET.cards.length?SET.cards:[{},{},{}]);
const Q=new URLSearchParams(location.search);if(Q.get('paste'))mode('paste');else if(Q.get('upload'))mode('up');
// From the calculator guide: the exam date and the weekdays off, kept with the new set. From the PowerPoint guide: the
// cards it read, handed over in this tab's own storage.
if(!SET&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(Q.get('exam')||'')){$('exam').value=Q.get('exam');$('off').value=(Q.get('off')||'').replace(/[^0-6]/g,'');$('examRow').hidden=!$('exam').value}
if(!SET&&Q.get('from')==='file'){if(HANDED)place(HANDED.r,HANDED.name);else mode('up')}
const quizlet=!SET&&Q.get('paste')==='quizlet';$('quizlet').hidden=!quizlet;(SET?list.querySelector('textarea'):$(quizlet?'pasteText':'title')).focus();
</script>
</body></html>`;
}

// cramdeck.fyi before launch (src/soon.js): the name, one line and "coming soon", nothing else (Ethan, 2026-11-23:
// "Lets push out a coming soon page", then "give less info"). No sign-in and no legal links.
export function soonHtml(env) {
  const home = env.PUBLIC_URL ? esc(env.PUBLIC_URL.replace(/\/$/, '')) : '';
  const origin = home || 'https://cramdeck.fyi';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>cramdeck, coming soon</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)">
<meta name="description" content="cramdeck, flashcards from dimpy labs. coming soon.">${home ? `<link rel="canonical" href="${home}/">` : ''}<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"><link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180"><meta property="og:type" content="website"><meta property="og:title" content="cramdeck"><meta property="og:description" content="know it by exam day. coming soon."><meta property="og:url" content="${origin}/"><meta property="og:image" content="${origin}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="cramdeck: know it by exam day."><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="cramdeck"><meta name="twitter:description" content="know it by exam day. coming soon."><meta name="twitter:image" content="${origin}/og-image.png"><meta name="twitter:image:alt" content="cramdeck: know it by exam day.">
<style>${PAGE_CSS}
${CRAM_CSS}
${FOOT_CSS}
.top{padding-bottom:3.2rem}.top .brand{font-size:1.5rem;margin:0 auto;justify-content:center}.top .brand .cmark{width:2.3rem;height:2.3rem}
.sheet{display:grid;place-items:center;text-align:center}
.hero{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2.5rem;line-height:1.02;letter-spacing:-.03em;margin:0 0 1.4rem;text-wrap:balance}
.soon{display:inline-block;border-radius:99px;background:var(--hl-soft);border:1.5px solid var(--ink);font-weight:650;font-size:1.05rem;padding:.6rem 1.2rem;margin:0}
@media (min-width:860px){.hero{font-size:3.5rem}}
</style></head><body>
<div class="top">${CRAM_BRAND}</div>
<div class="sheet"><div class="in"><h1 class="hero">know it by exam day.</h1><p class="soon">coming soon</p></div></div>
${foot(false)}
</body></html>`;
}
