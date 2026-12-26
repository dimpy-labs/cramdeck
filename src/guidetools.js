// The guides with something to use at the top (Ethan, 2026-12-22: "yup build the three pages, show me previews", and
// 2026-12-25: "yup find the three searches and show me previews"): how many cards a day, a PowerPoint into cards, a prompt
// for Claude or ChatGPT, learn from a pasted list, a PDF into an Anki file, and cards on paper. src/guides.js puts each one
// above its text. js may be a function of whether the visitor is signed in. tool: { html, js, css, reads (its script loads the file reader) }. The scripts run after the page is drawn.
import { READER_JS, OWN_SET_JS } from './studyhome.js';
import { ANKI_JS, PARSE_JS } from './cards.js';
import { esc, HOLD_JS } from './frame.js';

const ACCEPT = '.pptx,.pdf,.docx,.xlsx,.odp,.odt,.ods,.txt,.md,.csv,.tsv,.html,.htm,.rtf,image/*';
export const TOOL_CSS = `.tool{background:var(--soft);border-radius:1.4rem;padding:1.25rem;margin:0 0 1.8rem;color:var(--ink)}.tool .btn{white-space:normal;text-align:center}.tool .btns{margin:1rem 0 0}.tool p{margin:0;line-height:1.45}
.tool :focus-visible{outline:2px solid var(--ink);outline-offset:2px}.doc .how summary{justify-content:space-between}.doc .how summary::-webkit-details-marker{display:none}.doc .how summary::after{content:'+';font-size:1.35rem;font-weight:500}.doc .how[open] summary::after{content:'\\2212'}`;

// ---------- how many a day ----------
// The same sum as the set page (src/cards.js pace): cards not known yet, over the study days from today up to the day
// before the exam, rounded up. It is printed into the page, and the build wraps
// functions in __name, so the script defines a stand-in.
export function perDay(cards, today, exam, off = []) {
  const at = (iso) => Date.parse(`${iso}T12:00:00Z`), left = Math.round((at(exam) - at(today)) / 864e5);
  let days = 0;
  for (let k = 0; k < left; k++) if (!off.includes(new Date(at(today) + k * 864e5).getUTCDay())) days++;
  return { left, days, per: days ? Math.ceil(cards / days) : 0 };
}
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const CALC = {
  css: `.calc{display:grid;gap:1.1rem}.calc .two{display:grid;gap:1rem;grid-template-columns:repeat(2,minmax(0,1fr))}.calc label,.calc .lb{display:block;font-size:.875rem;font-weight:650;margin:0 0 .35rem}
.calc input{width:100%;min-width:0;min-height:3rem;font:inherit;font-size:1rem;padding:0 .9rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--card);color:var(--ink);-webkit-appearance:none;appearance:none}.calc input:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}
.wdays{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.35rem;max-width:22rem}.wdays button{min-height:2.75rem;padding:0;border-radius:99px;border:1.5px solid var(--line2);background:var(--card);color:var(--ink2);font-size:.875rem;font-weight:600}.wdays [aria-pressed=true]{background:var(--btn);border-color:var(--btn);color:var(--btn-ink)}
.calc .btns{margin:0}.ans{border-top:1px solid var(--line2);padding-top:1.1rem}.ans b{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2rem .6rem;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem;line-height:1.1}.ans b span{font-size:4rem;line-height:.95;letter-spacing:-.03em;font-variant-numeric:lining-nums tabular-nums}.ans p{margin:.6rem 0 0;color:var(--ink2)}`,
  html: `<form class="tool calc" id="calc"><div class="two"><div><label for="cN">cards to learn</label><input type="number" id="cN" inputmode="numeric" min="1" max="9999" step="1" value="120"></div><div><label for="cD">exam date</label><input type="date" id="cD"></div></div>
<div><span class="lb" id="cL">days you study</span><div class="wdays" role="group" aria-labelledby="cL">${DAYS.map((d) => `<button type="button" aria-pressed="true" aria-label="${d}">${d[0]}</button>`).join('')}</div></div>
<div class="ans" role="status"><b id="cB" hidden><span id="cP"></span><i id="cW" style="font-style:normal"></i></b><p id="cT">this calculator needs javascript. the table below has the common answers.</p></div>
<div class="btns" id="cGo" hidden><a class="btn dark" id="cA" href="/new">make a set for this exam</a></div></form>`,
  js: `const __name=(f)=>f,perDay=${perDay};
const $=(x)=>document.getElementById(x),iso=(d)=>d.toLocaleDateString('en-CA'),plus=(n)=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+n);return iso(d)},wd=[...document.querySelectorAll('.wdays button')],s=(n,w)=>n+' '+w+(n===1?'':'s');
function calc(){const n=Math.floor(Number($('cN').value)),e=$('cD').value,off=wd.flatMap((b,k)=>b.getAttribute('aria-pressed')==='true'?[]:[k]);let say='',r=null;
if(!(n>0&&n<10000))say='type how many cards you still have to learn.';else if(!/^20[0-9][0-9]-/.test(e))say='pick your exam date.';else{r=perDay(n,iso(new Date()),e,off);if(r.left<1)say='pick a date after today.';else if(!r.days)say='none of the days you study come before the exam. turn one on.'}
const ok=!say;$('cB').hidden=$('cGo').hidden=!ok;
if(ok){$('cP').textContent=r.per;$('cW').textContent='new card'+(r.per===1?'':'s')+(off.length?' a study day':' a day');
const when=new Date(e+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toLowerCase();
say='your exam is '+when+', '+s(r.left,'day')+' away'+(off.length?', and you study on '+r.days+' of them':'')+'. today counts, exam day does not.'+(n>300?' a set holds 300 cards, so split them into '+Math.ceil(n/300)+' sets.':'');
$('cA').href='/new?exam='+e+(off.length?'&off='+off.join(''):'')}
$('cT').textContent=say}
$('cD').min=plus(1);if(!$('cD').value)$('cD').value=plus(14);
wd.forEach((b)=>{b.onclick=()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));calc()}});
$('calc').addEventListener('input',calc);$('calc').onsubmit=(e)=>e.preventDefault();addEventListener('pageshow',calc);calc();`,
};
const SPANS = [7, 14, 21, 30];
export const PER_DAY_TABLE = `<table><thead><tr><th scope="col">cards</th>${SPANS.map((d) => `<th scope="col">${d} days</th>`).join('')}</tr></thead><tbody>${[50, 100, 150, 200, 300].map((n) => `<tr><th scope="row">${n}</th>${SPANS.map((d) => `<td>${Math.ceil(n / d)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// ---------- a file ----------
// what: the file the box asks for. also: the line under it. empty: said when no words are found. anki: the main button downloads the cards for Anki.
const fileTool = ({ what, also, empty, anki }) => ({
  reads: true,
  css: `.drop{display:grid;justify-items:center;gap:.3rem;border:2px dashed var(--ink);border-radius:1rem;padding:2rem 1rem;text-align:center;cursor:pointer;line-height:1.4}.drop b{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem}.drop>span{color:var(--ink2);font-size:.9375rem}.touch{display:none}@media (hover:none){.touch{display:inline}.mouse{display:none}}.drop input{position:absolute;opacity:0;width:1px;height:1px}.drop.over,.drop:hover{background:var(--card)}.drop:focus-within{outline:2px solid var(--ink);outline-offset:3px}
.drop.done{padding:.9rem 1rem}.drop.done b{font-size:1.125rem}.drop.done>span{display:none}
#pStat{font-weight:650;margin-top:.9rem}#pStat:empty{display:none}#pOut h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem;line-height:1.2;margin:1.2rem 0 .7rem;overflow-wrap:anywhere}.tool #pH:focus{outline:none}
.got{list-style:none;margin:0;padding:0;border:1.5px solid var(--line2);border-radius:1rem;background:var(--card);max-height:17rem;overflow:auto}.got li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:.8rem;padding:.7rem .9rem;border-top:1px solid var(--line);font-size:.9375rem;line-height:1.4;overflow-wrap:anywhere}.got li:first-child{border-top:0}.got b{font-weight:650}.got span{color:var(--ink2)}#pMore,#pElse,#pPhone{margin-top:.7rem;color:var(--ink2);font-size:.9375rem}#pElse a{color:var(--ink);font-weight:600}#pMore:empty,#pPhone[hidden]{display:none}@media (hover:none){#pPhone.touch:not([hidden]){display:block}}`,
  html: `<div class="tool"><label class="drop" id="pDrop"><b><span class="mouse">drop your ${what} here</span><span class="touch">choose your ${what}</span></b><span>${also}</span><input type="file" id="pFile" accept="${ACCEPT}"></label><p id="pStat" role="status"></p>
<div id="pOut" hidden><h2 id="pH" tabindex="-1"></h2><ul class="got" id="pList" tabindex="0" aria-labelledby="pH"></ul><p id="pMore"></p>${anki ? '<p id="pElse"><a href="/guides/flashcards-with-claude-or-chatgpt">use our prompt with claude or chatgpt</a> if it is a chapter or an article.</p><p id="pPhone" class="touch">anki on a phone can\'t open this file. import it on a computer.</p>' : ''}<div class="btns">${anki ? '<button class="btn dark" id="pAnki" type="button">download for anki</button><a class="btn light" id="pGo" href="/new?from=file">fix them first</a>' : '<a class="btn dark" id="pGo" href="/new?from=file">check and save them</a>'}</div></div></div>`,
  js: `const $=(x)=>document.getElementById(x),say=(t)=>{$('pStat').textContent=t};
${READER_JS}
${anki ? `${ANKI_JS}\n$('pAnki').onclick=()=>ankiFile(got.name.replace(/[.][^.]+$/,''),got.r.cards);` : ''}
let busy=false,got=null;
// Kept in this tab's storage only for the step to the editor, which takes it out again.
const hand=()=>{try{sessionStorage.setItem('cram-file',JSON.stringify(got));return true}catch(e){$('pOut').hidden=true;say('that file has too many words to carry over from here. add it on the new set page instead.');return false}};
$('pGo').onclick=(e)=>{if(!hand())e.preventDefault()};
async function take(f){if(!f||busy)return;busy=true;$('pOut').hidden=true;say('reading your file');
try{const r=await readFile(f),name=f.name,n=(r.cards||[]).length,left=(r.left||[]).length;
if(r.list===undefined&&!n&&!left){say(${JSON.stringify(empty)});return}
got={name,r};if(r.list!==undefined){if(hand())location.assign('/new?from=file');return}
$('pH').textContent=n?n+' card'+(n===1?'':'s')+' from '+name:'nothing in '+name+' was set out as cards';
$('pList').replaceChildren(...r.cards.map((c)=>{const li=document.createElement('li'),a=document.createElement('b'),b=document.createElement('span');a.textContent=c.front;b.textContent=c.back;li.append(a,b);return li}));$('pList').hidden=!n;
$('pMore').textContent=[left?left+' line'+(left===1?'':'s')+' did not fit a card. you can still use '+(left===1?'it':'them')+' on the next page.':'',n>300?'${anki ? 'the anki file gets all of them. a cramdeck set holds 300.' : 'a set holds 300 cards. the rest are listed on the next page.'}':'',...(r.notes||[])].filter(Boolean).join(' ');
${anki ? "$('pAnki').hidden=!n;$('pElse').hidden=n>0;$('pPhone').hidden=!n;" : ''}$('pGo').textContent=n?'${anki ? 'fix them first' : 'check and save them'}':'make the cards yourself';$('pOut').hidden=false;$('pDrop').classList.add('done');$('pDrop').firstElementChild.textContent='use a different file';say('');$('pH').focus({preventScroll:true})}
catch(e){say(whyNot(e));console.error(e)}
finally{busy=false;$('pFile').value=''}}
$('pFile').onchange=()=>take($('pFile').files[0]);
const drop=$('pDrop');['dragenter','dragover'].forEach((n)=>drop.addEventListener(n,(e)=>{e.preventDefault();drop.classList.add('over')}));['dragleave','drop'].forEach((n)=>drop.addEventListener(n,(e)=>{e.preventDefault();drop.classList.remove('over')}));drop.addEventListener('drop',(e)=>take(e.dataTransfer.files[0]));
importer().catch(()=>{});`,
});
export const SLIDES = fileTool({ what: 'powerpoint', also: 'a pdf, word file or photo of notes works too.', empty: 'no words found in that file. if the slides are pictures, save the powerpoint as a pdf and drop that.' });
export const PDF_ANKI = fileTool({ what: 'pdf', also: 'a powerpoint, word file or photo of notes works too.', empty: 'no words found in that file.', anki: true });

// ---------- a pasted list ----------
const SAMPLE = `mitochondrion - makes most of the cell's atp
ribosome - builds proteins from mrna
nucleus - holds most of the cell's dna
lysosome - breaks down waste and worn out cell parts
chloroplast - turns light into sugar in plant cells
enzyme - speeds up a reaction without being used up
osmosis - water moving across a membrane
diffusion - particles spreading from high to low concentration`;
const LIST_CSS = `.tool .from{font-size:.9375rem;color:var(--ink2);margin:0 0 .5rem}.from a{color:var(--ink);font-weight:600}.list label,.list .lb{display:block;font-size:.875rem;font-weight:650;margin:0 0 .35rem}.list textarea{display:block;width:100%;min-height:10rem;font:inherit;font-size:1rem;line-height:1.5;padding:.7rem .9rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--card);color:var(--ink);resize:vertical}.list textarea:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}
.under{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.2rem 1rem;min-height:2.75rem;font-size:.9375rem;color:var(--ink2)}.under button{border:0;background:none;padding:0;min-height:2.75rem;font:inherit;font-weight:600;color:var(--ink);text-decoration:underline;text-underline-offset:.2em;cursor:pointer}.list .btn:disabled{opacity:.45;cursor:default;transform:none}`;
const listBox = `<label for="lT">your cards, one on each line</label><p class="from">from quizlet: <b>more</b>, <b>export</b>, <b>copy text</b>. <a href="/guides/export-quizlet-set">full steps</a></p><textarea id="lT" spellcheck="false" placeholder="term - definition"></textarea><div class="under"><span id="lN" role="status"></span><button type="button" id="lS">use sample cards</button></div>`;
// Runs draw() each time the cards change. A set holds 300, so the first 300 are used.
const LIST_JS = `const $=(x)=>document.getElementById(x),__name=(f)=>f;
${PARSE_JS}
let cards=[];
function read(){const all=parseCards($('lT').value,1e9),typed=$('lT').value.trim();cards=all.slice(0,300);
$('lN').textContent=!typed?'':!all.length?'no cards yet. put " - " or a tab between the term and the definition.':all.length>300?all.length+' cards. the first 300 are used.':all.length+' card'+(all.length===1?'':'s');$('lS').hidden=Boolean(typed);draw()}
$('lT').addEventListener('input',read);$('lS').onclick=()=>{$('lT').value=${JSON.stringify(SAMPLE)};read()};addEventListener('pageshow',read);
const give=()=>{try{sessionStorage.setItem('cram-file',JSON.stringify({name:'',r:{list:$('lT').value}}));location.assign('/new?from=file')}catch(e){$('lN').textContent='that list is too long to carry over. copy it and paste it on the new set page.'}};`;

// ---------- learn from a list ----------
// Signed out, the set is kept in this browser and learn opens at once. Signed in, it goes to the editor to be named and saved.
export const LEARN = {
  css: LIST_CSS,
  html: `<div class="tool list">${listBox}<div class="btns" style="margin-top:.4rem"><button class="btn dark" id="lGo" type="button" disabled>start learning</button></div></div>`,
  js: (signed) => `${LIST_JS}
function draw(){$('lGo').disabled=!cards.length}
${signed ? "$('lGo').onclick=give;" : `${HOLD_JS}
${OWN_SET_JS}
$('lGo').onclick=()=>{holdFor('');const id=newId();try{putOwn(id,cards.length===8&&$('lT').value===${JSON.stringify(SAMPLE)}?'cell biology sample':'my cards',cards)}catch(e){$('lN').textContent='this browser has no room to keep the set.';return}location.assign('/new/'+id+'?m=learn')};`}
read();`,
};

// ---------- on paper ----------
// Every size is in inches and fits both letter and a4 with a .4in margin, so nothing asks which paper it is. small: 8 on a
// page, two across. index: 3 by 5 inch cards, 3 on a page. Two-sided backs are swapped left and right, which is what
// flipping on the long edge undoes. One-sided puts the back beside the front, to fold.
export const PRINT = {
  css: `${LIST_CSS}.pick{display:grid;gap:.9rem;margin:.4rem 0 1rem}.pick>div>div{display:flex;flex-wrap:wrap;gap:.5rem}.pick .chip{min-height:2.75rem;cursor:pointer;font-family:inherit;background:var(--card)}.pick .chip[aria-pressed=true]{border-color:var(--btn);background:var(--btn);color:var(--btn-ink)}.pick .chip:disabled{opacity:.45;cursor:default}
.pvs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem;margin:0 0 1rem}.pvs figure{margin:0;min-width:0}.pvs figcaption{font-size:.875rem;color:var(--ink2);margin:0 0 .35rem}.pg{position:relative;overflow:hidden;aspect-ratio:8.5/11;background:#fff;border:1.5px solid var(--line2);border-radius:.4rem}.pg>.sh{position:absolute;left:0;top:0;transform-origin:0 0}
#paper{position:absolute;left:-99in;top:0;visibility:hidden;color:#000}.sh{display:grid;align-content:start;color:#000;background:#fff}.sh.small{width:7.4in;grid-template-columns:3.7in 3.7in;grid-auto-rows:2.4in}.sh.index{width:5in;grid-template-columns:5in;grid-auto-rows:3in}
.sh>div{display:grid;place-items:center;padding:.16in;overflow:hidden;text-align:center;line-height:1.3;border:1px solid transparent}.sh>div>span{max-width:100%;overflow-wrap:anywhere}.sh>.cut{border:1px dashed #9a9a9a}.sh>.cut.l{border-right-width:0}.sh>.cut.r{position:relative;border-left-width:0}.sh>.cut.r::before{content:'';position:absolute;inset:0 auto 0 0;border-left:1px dotted #9a9a9a}.sh>.t{font-weight:650}
@media print{@page{margin:.4in}html,body.has{background:#fff!important;margin:0!important;padding:0!important}body.has>*:not(#paper){display:none!important}body.has #paper{position:static;visibility:visible}#paper .sh{margin:0 auto;break-after:page;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}#paper .sh:last-child{break-after:auto}}`,
  html: `<div class="tool list">${listBox}<div class="pick"><div role="group" aria-labelledby="rA"><span class="lb" id="rA">size</span><div><button type="button" class="chip" data-size="small" id="rSm" aria-pressed="true">small, 8 a page</button><button type="button" class="chip" data-size="index" aria-pressed="false">3 x 5 inches, 3 a page</button></div></div>
<div role="group" aria-labelledby="rB"><span class="lb" id="rB">your printer</span><div><button type="button" class="chip" data-side="two" aria-pressed="true">prints both sides</button><button type="button" class="chip" data-side="one" aria-pressed="false">prints one side</button></div></div></div>
<div class="pvs" id="rP" hidden><figure><figcaption id="rF"></figcaption><div class="pg" id="rPf"></div></figure><figure id="rBk"><figcaption>back of sheet 1</figcaption><div class="pg" id="rPb"></div></figure></div>
<p id="rH"></p><div class="btns"><button class="btn dark" id="rGo" type="button" disabled>print</button><button class="btn light" id="rS2" type="button" disabled>study them on screen</button></div></div>`,
  js: `${LIST_JS}
const paper=document.createElement('div');paper.id='paper';paper.setAttribute('aria-hidden','true');document.body.append(paper);
let size='small',side='two',wait=0;
const cell=(text,cls)=>{const d=document.createElement('div'),s=document.createElement('span');d.className=cls;s.textContent=text||'';d.append(s);return d};
const sheet=(cells)=>{const d=document.createElement('div');d.className='sh '+(side==='one'?'small':size);d.append(...cells);paper.append(d)};
// The biggest type that fits its card, from 34px down to 9px.
function fit(d,top){const s=d.firstElementChild,w=d.clientWidth-31,h=d.clientHeight-31;for(const z of [34,30,26,23,20,17,15,13,12,11,10,9]){if(z>top)continue;s.style.fontSize=z+'px';if(s.offsetHeight<=h&&s.scrollWidth<=w+1)return}}
function build(){paper.replaceChildren();const per=side==='one'?4:size==='small'?8:3;
for(let k=0;k<cards.length;k+=per){const some=cards.slice(k,k+per);
if(side==='one'){sheet(some.flatMap((c)=>[cell(c.front,'t cut l'),cell(c.back,'cut r')]));continue}
sheet(some.map((c)=>cell(c.front,'t cut')));let b=some.map((c)=>cell(c.back,''));
if(size==='small'){if(b.length%2)b.push(cell('',''));b=b.flatMap((x,n)=>n%2?[]:[b[n+1],x])}sheet(b)}
paper.querySelectorAll('.sh>div').forEach((d)=>fit(d,d.classList.contains('t')?34:23));document.body.classList.toggle('has',cards.length>0)}
function show(){const s=paper.children;$('rP').hidden=!s.length;if(!s.length)return;const two=side==='two';$('rBk').hidden=!two;
[[$('rPf'),s[0]],...(two?[[$('rPb'),s[1]]]:[])].forEach(([box,from])=>{const c=from.cloneNode(true),z=box.clientWidth/816;c.style.transform='translate('+(816*z-from.offsetWidth*z)/2+'px,'+38*z+'px) scale('+z+')';box.replaceChildren(c)})}
function draw(){clearTimeout(wait);wait=setTimeout(()=>{const two=side==='two',per=two?(size==='small'?8:3):4,n=Math.ceil(cards.length/per);build();
document.querySelectorAll('[data-size]').forEach((b)=>{b.disabled=!two;b.setAttribute('aria-pressed',String(b.dataset.size===(two?size:'small')))});document.querySelectorAll('[data-side]').forEach((b)=>b.setAttribute('aria-pressed',String(b.dataset.side===side)));
$('rSm').textContent=two?'small, 8 a page':'small, 4 a page';$('rF').textContent=two?'front of sheet 1':'sheet 1';show();$('rGo').disabled=$('rS2').disabled=!n;$('rGo').textContent=n?'print '+n+' sheet'+(n===1?'':'s'):'print';
$('rH').textContent=two?'in the print window, turn on two-sided, pick flip on the long edge, and leave the scale at 100%.'+(n>1?' print pages 1 to 2 first to test it.':''):'print it, cut along the dashed lines, then fold each strip down the middle and glue or tape it shut.'},120)}
document.querySelector('.pick').onclick=(e)=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.size)size=b.dataset.size;if(b.dataset.side)side=b.dataset.side;draw()};
$('rGo').onclick=()=>print();$('rS2').onclick=give;addEventListener('resize',show);if(document.fonts)document.fonts.ready.then(draw);read();`,
};

// ---------- a prompt ----------
export const PROMPT = `make flashcards from my notes below.
write one card a line, like this: term - definition
keep each definition to one short sentence, and put one fact on each card.
never use the same term twice.
put a line like ## topic before each new topic.
use only what is in my notes. no numbers, bullets, bold or extra text.

my notes:`;
export const ASK = {
  css: `.ask pre{margin:0;padding:1rem 1.1rem;border-radius:1rem;border:1.5px solid var(--line2);background:var(--card);font:inherit;font-size:1rem;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}.ask #kSay{margin-top:.7rem;color:var(--ink2);font-size:.9375rem}.ask #kSay:empty{display:none}`,
  html: `<div class="tool ask"><pre id="kText">${esc(PROMPT)}</pre><div class="btns"><button class="btn dark" id="kCopy" type="button">copy the prompt</button><a class="btn light" href="/new?paste=1">paste the cards it gives you</a></div><p id="kSay" role="status"></p></div>`,
  js: `const $=(x)=>document.getElementById(x);$('kCopy').onclick=async()=>{let ok=true;try{await navigator.clipboard.writeText($('kText').textContent+String.fromCharCode(10))}catch(e){ok=false;const r=document.createRange();r.selectNodeContents($('kText'));const s=getSelection();s.removeAllRanges();s.addRange(r)}
$('kSay').textContent=ok?'copied. paste it into claude or chatgpt, then add your notes under it.':'your browser would not copy it. it is selected, so copy it by hand.'};`,
};
