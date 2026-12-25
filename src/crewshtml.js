// The crews pages (src/crews.js has the data), in the community pages' look on the shared frame. On phones the crew
// page's sections are tabs made of hidden radio inputs and labels. The one script sends or copies the invite link. No
// account id ever reaches a page: the owner removes a member by the moment they joined.
import { page, pfp, MASCOT } from './community.js';
import { esc, nameLink } from './frame.js';
import { MAX_MEMBERS } from './crews.js';

const WHY = { name: 'pick a different name.', crews: 'you are in 20 crews already. leave one first.', code: "that code didn't match a crew.", full: 'that crew is full (50 members).',
  set: "that set couldn't be added.", decks: 'this crew has 60 decks already. take one out first.', goal: 'pick a number of cards from 1 to 100,000.', slow: 'too many tries. wait a minute, then try again.' };
const TABS = [['decks', 'decks'], ['members', 'members'], ['invite', 'invite']];
const CSS = `.box{border:1.5px solid var(--line2);border-radius:1.1rem;padding:1rem 1.1rem;background:var(--card);margin:0 0 1rem}.box b{display:block;font-size:1rem}.box p{margin:.25rem 0 .8rem;color:var(--muted);font-size:.875rem}
.two{display:grid;gap:1rem;grid-template-columns:minmax(0,1fr)}@media (min-width:760px){.two{grid-template-columns:repeat(2,minmax(0,1fr))}}
.line{display:flex;gap:.5rem}.line input,.line select{flex:1;min-width:0;font:inherit;font-size:1rem;min-height:2.75rem;padding:0 .9rem;border-radius:99px;border:2px solid var(--line2);background:var(--paper);color:var(--ink)}
.line input:focus,.line select:focus,.field input:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}
.go{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:99px;min-height:2.75rem;padding:0 1.2rem;background:var(--btn);color:var(--btn-ink);font:inherit;font-weight:650;font-size:.875rem;cursor:pointer;text-decoration:none;white-space:nowrap}
.endc summary{list-style:none;cursor:pointer}.endc summary::-webkit-details-marker{display:none}.ghost.danger{color:var(--bad);border-color:var(--bad)}.endc[open] summary{background:var(--bad-bg)}
.endp{margin-top:.7rem;padding:1rem 1.1rem;border:1.5px solid var(--bad);border-radius:1.1rem;background:var(--card);max-width:26rem}.endp b{display:block}.endp p{margin:.3rem 0 .8rem;color:var(--muted);font-size:.875rem;line-height:1.45}
.danger-fill{border:0;border-radius:99px;min-height:2.75rem;padding:0 1.2rem;background:var(--bad);color:var(--paper);font:inherit;font-weight:650;font-size:.875rem;cursor:pointer}
.ghost{display:inline-flex;align-items:center;justify-content:center;border:1.5px solid var(--line2);border-radius:99px;min-height:2.75rem;padding:0 1rem;background:none;color:var(--ink);font:inherit;font-weight:600;font-size:.875rem;cursor:pointer;text-decoration:none}.ghost:hover{border-color:var(--ink)}
.rows{display:grid;gap:.5rem;margin:0 0 1.2rem}.r{display:flex;align-items:center;gap:.75rem;border:1.5px solid var(--line2);border-radius:.8rem;padding:.7rem 1rem;background:var(--card);color:inherit;text-decoration:none}
a.r:hover{border-color:var(--ink)}.r>div{flex:1;min-width:0}.r b{display:block;overflow-wrap:anywhere}.r small{color:var(--muted);font-size:.8125rem}.r form{margin:0}
.dk{flex-wrap:wrap}@media (max-width:559px){.dk>div{flex-basis:100%}}
.pane>.acts{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1.2rem}.mb{flex-wrap:wrap}.r .endc[open]{flex-basis:100%}.endc{position:relative}.endc .no,.endc[open]>summary>span{display:none}.endc[open]>summary{position:absolute;right:1.1rem;bottom:1rem;display:inline-flex;align-items:center;min-height:2.75rem;padding:0 .3rem;border:0;background:none;color:var(--muted);font-weight:400;text-decoration:underline}.endc[open]>summary>.no{display:inline}.endc[open]{max-width:26rem}.r .endc[open],.r .endp{max-width:none}.r .endp{margin-top:0}.box .or{margin:.7rem 0 0}.or .code{color:var(--ink);user-select:all}.code{font-family:ui-monospace,Menlo,monospace;font-weight:700;letter-spacing:.12em;font-size:1rem}
.lb{counter-reset:p}.lb .r::before{counter-increment:p;content:counter(p);font-weight:700;color:var(--muted);width:1.2rem}
.x{background:none;border:0;padding:.7rem .2rem;color:var(--muted);text-decoration:underline;font:inherit;font-size:.875rem;cursor:pointer}
.make{display:flex;align-items:center;gap:1rem;border:2px dashed var(--line2);border-radius:1.1rem;padding:1.1rem 1.2rem;margin:0 0 1rem;color:inherit;text-decoration:none;background:var(--card)}.make:hover{border-color:var(--ink)}
.make .plus{display:grid;place-items:center;width:2.75rem;height:2.75rem;border-radius:50%;background:var(--btn);color:var(--btn-ink);font-size:1.5rem;font-weight:600;flex:none}.make b{display:block;font-size:1rem}.make small{color:var(--muted);font-size:.875rem}
.field{display:block;margin:0 0 1rem}.field span{display:block;font-weight:650;font-size:.875rem;margin:0 0 .4rem}.field small{display:block;color:var(--muted);font-size:.8125rem;margin:.35rem 0 0}
.field input{display:block;width:100%;font:inherit;font-size:1rem;min-height:3rem;padding:0 1rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--card);color:var(--ink)}
.wide{display:flex;width:100%;min-height:3rem;font-size:1rem}.narrow{max-width:32rem}
.pane>h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;margin:1.4rem 0 .6rem}.pane:first-of-type>h2{margin-top:0}
.err{background:var(--bad-bg);color:var(--bad);border-radius:.8rem;padding:.6rem .9rem;font-size:.875rem;margin:0 0 1rem}
.ender{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin:.6rem 0 0}.ender form{margin:0;display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}.ender .small{font-size:.875rem}
.gbar{display:block;height:.5rem;border-radius:99px;background:var(--line);overflow:hidden}.gbar i{display:block;height:100%;border-radius:99px;background:var(--accent)}.gbar.won i{background:var(--good)}
.r .gbar{margin:.5rem 0 .3rem;max-width:22rem}.goal p{margin:.25rem 0 .7rem;font-size:1rem;color:var(--ink2);font-variant-numeric:tabular-nums}
.gset{margin:.3rem 0 -.6rem}.gset[open]{margin-bottom:0}.gset>summary{display:inline-flex;align-items:center;min-height:2.75rem;list-style:none;cursor:pointer;color:var(--muted);text-decoration:underline;font-size:.875rem}.gset>summary::-webkit-details-marker{display:none}.gset .x{display:inline-flex;align-items:center;min-height:2.75rem;padding:0}.gset .endc[open] .x{background:none}.gset .endp{margin:.7rem 0 0}.gset .line{max-width:26rem}
.gset.new{margin:0 0 1rem}.gset.new>summary{padding:0 1rem;border:1.5px solid var(--line2);border-radius:99px;color:var(--ink);text-decoration:none;font-weight:600}.gset.new>summary:hover{border-color:var(--ink)}.gset.new[open]>summary{margin:0 0 .7rem}.gset .box .line{margin:.7rem 0 0}
.goal .wks{margin:.6rem 0 0}.wkl{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;margin:.5rem 0 0;max-width:26rem}.wkl label{display:inline-flex;align-items:center;gap:.5rem;min-height:2.75rem;font-size:.875rem;cursor:pointer}.wkl input{width:1.25rem;height:1.25rem;margin:0;accent-color:var(--ink)}
.lnk{margin:.2rem 0 -.5rem}.lnk .x{display:inline-flex;align-items:center;min-height:2.75rem;padding:0}.lnk .endp{margin:.4rem 0 .5rem}
.vh{position:absolute;opacity:0;pointer-events:none}.seg{display:none}
@media (max-width:759px){
.seg{display:flex;background:var(--soft);border-radius:99px;padding:.25rem;margin:0 0 1.1rem}
.seg label{flex:1;display:flex;align-items:center;justify-content:center;min-height:2.75rem;padding:0 .3rem;border-radius:99px;font-weight:650;font-size:.875rem;color:var(--muted);text-align:center;cursor:pointer}
.pane{display:none}.pane>h2{display:none}
${TABS.map(([k]) => `#ct-${k}:checked~.p-${k}{display:block}#ct-${k}:checked~.seg label[for=ct-${k}]{background:var(--btn);color:var(--btn-ink)}#ct-${k}:focus-visible~.seg label[for=ct-${k}]{outline:2px solid var(--ink);outline-offset:2px}`).join('\n')}}`;
const day = (e) => new Date(`${e}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
export const form = (path, act, inner, extra = '') => `<form method="post" action="${path}"${extra}><input type="hidden" name="act" value="${act}">${inner}</form>`;
// The crew's shared goal: one total for everyone, never who did how much.
const num = (n) => Number(n).toLocaleString('en-US');
const goalText = (g) => `${g.weekly ? 'this week: ' : ''}${num(Math.min(g.done, g.target))} of ${num(g.target)} right answer${g.target === 1 ? '' : 's'}`;
const goalBar = (g) => `<span class="gbar${g.done >= g.target ? ' won' : ''}" aria-hidden="true"><i style="width:${Math.min(100, Math.floor(100 * g.done / g.target))}%"></i></span>`;
const goalForm = (path, g) => form(path, 'goal', `<div class="line"><input type="number" name="goal" min="1" max="100000" step="1" inputmode="numeric" required aria-label="cards to clear together" ${g ? `value="${g.target}"` : 'placeholder="500"'}></div><div class="wkl"><label><input type="checkbox" name="weekly" value="1"${g?.weekly ? ' checked' : ''}>start again every monday</label><button class="go">${g ? 'save' : 'set goal'}</button></div>`);
// A button that asks first. While it is open its own label reads "cancel", beside the yes.
export const sure = (cls, label, ask, what, yes) => `<details class="endc"><summary class="${cls}"><span>${label}</span><span class="no">cancel</span></summary><div class="endp"><b>${ask}</b><p>${what}</p>${yes}</div></details>`;
function goalHtml(g, { path, owner, exam }) {
  if (!g) return owner ? `<details class="gset new"><summary>set a crew goal</summary><div class="box"><b>cards to clear together</b>${goalForm(path, null)}</div></details>` : '';
  const won = g.done >= g.target, by = !won && !g.weekly && exam && exam >= new Date().toISOString().slice(0, 10) ? ` by ${day(exam)}` : '';
  return `<section class="box goal"><b>${won ? 'goal reached' : 'crew goal'}</b><p>${goalText(g)}${by}</p>${goalBar(g)}${g.weekly && g.weeks ? `<p class="wks">${num(g.weeks)} week${g.weeks === 1 ? '' : 's'} reached</p>` : ''}${owner ? `<details class="gset"><summary>change goal</summary>${goalForm(path, g)}${sure('x', 'end this goal', 'end this goal for everyone?', `the crew's total ${g.weekly && g.weeks ? 'and weeks reached go' : 'goes'} with it. this can't be undone.`, form(path, 'goal_end', '<input type="hidden" name="sure" value="yes"><button class="danger-fill">yes, end it</button>'))}</details>` : ''}</section>`;
}
// On a phone the link goes to the share sheet, else it is copied. When neither works it is selected, ready to copy.
const INVITE_JS = `const b=document.getElementById('send'),i=document.getElementById('inv'),phone=Boolean(navigator.share)&&matchMedia('(pointer:coarse)').matches;if(phone)b.textContent='send link';
b.onclick=async()=>{if(phone){try{await navigator.share({title:'join '+b.dataset.name+' on cramdeck',url:i.value});return}catch(e){if(e.name==='AbortError')return}}
try{await navigator.clipboard.writeText(i.value);b.textContent='copied';setTimeout(()=>{b.textContent=phone?'send link':'copy link'},2000)}catch(e){i.focus();i.select()}}`;
const err = (why) => (WHY[why] ? `<p class="err">${WHY[why]}</p>` : '');

// What can stop a join: said at the code box, with what they typed still in it.
const JOIN_WHY = ['code', 'full'];

// /crews: theirs, make one, join with a code.
export function crewsHtml({ crews = [], why = '', code = '', prof = null }) {
  return page({ title: 'your crews · cramdeck', signed: true, me: prof, active: 'crews', h1: 'your crews', sub: 'study groups and classes. only members see a crew.', css: CSS, body: `
${JOIN_WHY.includes(why) ? '' : err(why)}
${crews.length ? `<div class="rows">${crews.map((c) => `<a class="r" href="/crews/${esc(c.id)}"><div><b>${esc(c.name)}</b><small>${c.members} member${c.members === 1 ? '' : 's'} · ${c.decks} deck${c.decks === 1 ? '' : 's'}${c.exam ? ` · exam ${day(c.exam)}` : ''}${c.mine ? ' · yours' : ''}</small>${c.target ? `${goalBar(c)}<small>${c.done >= c.target ? 'goal reached · ' : ''}${goalText(c)}</small>` : ''}</div><span class="ghost">open</span></a>`).join('')}</div>` : `<div class="empty-s">${MASCOT}<h3>no crews yet</h3><p>make one for your class or study group, or join one with a code.</p></div>`}
<a class="make" href="/crews/new"><span class="plus" aria-hidden="true">+</span><div><b>make a crew</b></div></a>
<div class="box" id="join"><b>join a crew</b><p>type the 6-letter code someone sent you.</p>${JOIN_WHY.includes(why) ? err(why) : ''}${form('/crews', 'join', `<div class="line"><input type="text" name="code" value="${esc(code)}" maxlength="8" placeholder="ABCDEF" aria-label="crew code" autocapitalize="characters" required><button class="go">join</button></div>`)}</div>` });
}

// /crews/new: the crew creation page.
export function crewNewHtml({ why = '', prof = null } = {}) {
  return page({ title: 'make a crew · cramdeck', signed: true, me: prof, active: 'crews', w: 'w-study', back: { href: '/crews', label: 'your crews' }, h1: 'make a crew', sub: 'a private space for your class or study group: shared decks and one exam date.', css: CSS, body: `
${err(why)}
<div class="box narrow">${form('/crews', 'make', `<label class="field"><span>crew name</span><input type="text" name="name" maxlength="40" placeholder="bio 101, fall" required autofocus></label>
<label class="field"><span>exam date <i style="font-style:normal;color:var(--muted);font-weight:500">(optional)</i></span><input type="date" name="exam"></label>
<button class="go wide">make the crew</button>`)}</div>
` });
}

// /crews/<id>: one crew, for a member. On phones the four panes are tabs; on a desktop they stack.
// slots: ready HTML from the features in their own files: acts (buttons over the decks), chapters (over the deck list),
// under (by deck id: a line below that deck), css.
export function crewHtml({ crew, members, decks, goal }, { me, slots = {}, mySets = [], link, why = '', tab = '', nonce = '', prof = null }) {
  const owner = crew.owner === me, path = `/crews/${esc(crew.id)}`, on = TABS.some(([k]) => k === tab) ? tab : 'decks';
  return page({ title: `${crew.name} · cramdeck crew`, signed: true, me: prof, active: 'crews', back: { href: '/crews', label: 'your crews' }, h1: esc(crew.name), sub: `${members.length} member${members.length === 1 ? '' : 's'}${crew.exam ? ` · exam ${day(crew.exam)}` : ''}`, css: CSS + (slots.css || ''), body: `
${err(why)}
${goalHtml(goal, { path, owner, exam: crew.exam })}
${TABS.map(([k], i) => `<input class="vh" type="radio" name="ct" id="ct-${k}"${k === on ? ' checked' : ''} aria-label="${TABS[i][1]}">`).join('')}
<div class="seg" aria-hidden="true">${TABS.map(([k, t]) => `<label for="ct-${k}">${t}</label>`).join('')}</div>
<section class="pane p-invite"><div class="two"><div class="box"><b>invite your crew</b><p>anyone with the link or the code can join, up to 50.</p><div class="line"><input type="text" id="inv" readonly value="${esc(link)}" aria-label="invite link"><button class="go" type="button" id="send" data-name="${esc(crew.name)}">copy link</button></div><p class="or">code <span class="code">${esc(crew.code)}</span></p>${owner ? `<div class="lnk">${sure('x', 'new link', 'make a new link?', 'the old link and code stop working.', form(path, 'new_link', `<input type="hidden" name="old" value="${esc(crew.code)}"><button class="danger-fill">yes, new link</button>`))}</div>` : ''}</div>
<div class="box"><b>exam date</b><p>${crew.exam ? `copies saved from this crew pace to ${day(crew.exam)}, then crunch mode in the last 3 days.` : 'set one and every copy saved from this crew paces to it.'}</p>
${owner ? form(path, 'exam', `<div class="line"><input type="date" name="exam" value="${esc(crew.exam || '')}" aria-label="exam date"><button class="go">save</button></div>`) : '<p>only the crew\'s maker can change it.</p>'}</div></div></section>
<section class="pane p-decks">${slots.acts ? `<div class="acts">${slots.acts}</div>` : ''}${slots.chapters || ''}<h2>decks</h2>
${decks.length ? `<div class="rows">${decks.map((d) => `<div class="r dk"><div><b>${esc(d.title)}</b><small>${d.n} card${d.n === 1 ? '' : 's'} · added by ${esc(d.by)}</small>${slots.under?.[d.id] || ''}</div><a class="go" href="${path}/study.${esc(d.id)}">study</a>${form(path, 'save', `<input type="hidden" name="deck" value="${esc(d.id)}"><button class="ghost">save a copy</button>`)}${d.owner === me || owner ? sure('x', 'take out', `take out ${esc(d.title)}?`, 'it goes for the whole crew. copies people saved stay.', form(path, 'remove_deck', `<input type="hidden" name="deck" value="${esc(d.id)}"><button class="danger-fill">yes, take out</button>`)) : ''}</div>`).join('')}</div>` : `<p class="empty">no decks yet.${mySets.length ? ' add one of your sets below.' : ''}</p>`}
${mySets.length ? `<div class="box"><b>add one of your sets</b><p>the crew gets a copy of it as it is now. add it again later to update it.</p>${form(path, 'add_deck', `<div class="line"><select name="set" aria-label="your set">${mySets.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')}</select><button class="go">add</button></div>`)}</div>` : '<a class="go" href="/study/new">make a set to add</a>'}</section>
<section class="pane p-members"><h2>members</h2>
<div class="rows">${members.map((m) => `<div class="r mb">${pfp(m.name, m.pic)}<div><b>${nameLink(m.name)}</b>${m.uid === crew.owner ? '<small>made this crew</small>' : ''}</div>${owner && m.uid !== me ? `${sure('x', 'remove', `remove ${esc(m.name)}?`, 'the decks they added go too. they can come back with the old link until you make a new one.', form(path, 'remove', `<input type="hidden" name="at" value="${m.at}"><button class="danger-fill">yes, remove</button>`))}` : ''}</div>`).join('')}</div>
<div class="ender">${owner ? sure('ghost danger', 'end this crew', 'end this crew for everyone?', "its members, decks, chapters, exam date and goal go. copies people saved to their own sets stay. this can't be undone.", form(path, 'end', '<input type="hidden" name="sure" value="yes"><button class="danger-fill">yes, end it</button>')) : sure('ghost', 'leave this crew', 'leave this crew?', 'the decks you added go with you.', form(path, 'leave', '<button class="danger-fill">yes, leave</button>'))}</div></section>
<script nonce="${nonce}">${INVITE_JS}</script>` });
}

// /crews/join/<code>: the crew's name and a button. Joining shows their name and picture to everyone in the crew, so
// it takes a press (a link alone never joins: Ethan, 2026-11-24, "Yes, add a confirm"). Logged out, the log-in buttons;
// they come back here after logging in.
export const crewJoinHtml = (crew, { signed = false, members = 0, prof, origin = '' } = {}) => page({ title: `join ${crew.name} · cramdeck`, og: origin ? { url: `${origin}/crews/join/${crew.code}`, title: `join ${crew.name}`, desc: 'a study crew on cramdeck, for sharing flashcard decks' } : {}, signed, me: prof, active: signed ? 'crews' : '', w: 'w-study', h1: `join ${esc(crew.name)}`, sub: `a cramdeck crew · ${members} member${members === 1 ? '' : 's'}`, css: CSS, body: `
<div class="box narrow" style="margin:0 auto;text-align:center;padding:1.6rem 1.2rem">${members >= MAX_MEMBERS ? `<p style="margin-bottom:0">${WHY.full}</p>` : `<p>your name and picture show to everyone in this crew.</p>${signed
    ? form('/crews', 'join', `<input type="hidden" name="code" value="${esc(crew.code)}"><div class="btns" style="justify-content:center;margin:0"><button class="btn dark">join crew</button><a class="btn light" href="/study">not now</a></div>`)
    : '<div class="btns" style="justify-content:center;margin:0"><a class="btn dark" href="/dimpyonboarding">sign in to join</a></div>'}`}</div>` });
