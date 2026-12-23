// The three guides with something to use at the top (Ethan, 2026-12-22: "yup build the three pages, show me previews"):
// how many cards a day, a PowerPoint into cards, and a prompt for Claude or ChatGPT. src/guides.js puts each one above
// its text. tool: { html, js, css, reads (its script loads the file reader) }. The scripts run after the page is drawn.
import { READER_JS } from './studyhome.js';
import { esc } from './frame.js';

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

// ---------- a powerpoint ----------
export const SLIDES = {
  reads: true,
  css: `.drop{display:grid;justify-items:center;gap:.3rem;border:2px dashed var(--ink);border-radius:1rem;padding:2rem 1rem;text-align:center;cursor:pointer;line-height:1.4}.drop b{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem}.drop>span{color:var(--ink2);font-size:.9375rem}.touch{display:none}@media (hover:none){.touch{display:inline}.mouse{display:none}}.drop input{position:absolute;opacity:0;width:1px;height:1px}.drop.over,.drop:hover{background:var(--card)}.drop:focus-within{outline:2px solid var(--ink);outline-offset:3px}
.drop.done{padding:.9rem 1rem}.drop.done b{font-size:1.125rem}.drop.done>span{display:none}
#pStat{font-weight:650;margin-top:.9rem}#pStat:empty{display:none}#pOut h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem;line-height:1.2;margin:1.2rem 0 .7rem;overflow-wrap:anywhere}.tool #pH:focus{outline:none}
.got{list-style:none;margin:0;padding:0;border:1.5px solid var(--line2);border-radius:1rem;background:var(--card);max-height:17rem;overflow:auto}.got li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:.8rem;padding:.7rem .9rem;border-top:1px solid var(--line);font-size:.9375rem;line-height:1.4;overflow-wrap:anywhere}.got li:first-child{border-top:0}.got b{font-weight:650}.got span{color:var(--ink2)}#pMore{margin-top:.7rem;color:var(--ink2);font-size:.9375rem}`,
  html: `<div class="tool"><label class="drop" id="pDrop"><b><span class="mouse">drop your powerpoint here</span><span class="touch">choose your powerpoint</span></b><span>a pdf, word file or photo of notes works too.</span><input type="file" id="pFile" accept="${ACCEPT}"></label><p id="pStat" role="status"></p>
<div id="pOut" hidden><h2 id="pH" tabindex="-1"></h2><ul class="got" id="pList" tabindex="0" aria-labelledby="pH"></ul><p id="pMore"></p><div class="btns"><a class="btn dark" id="pGo" href="/new?from=file">check and save them</a></div></div></div>`,
  js: `const $=(x)=>document.getElementById(x),say=(t)=>{$('pStat').textContent=t};
${READER_JS}
let busy=false,got=null;
// Kept in this tab's storage only for the step to the editor, which takes it out again.
const hand=()=>{try{sessionStorage.setItem('cram-file',JSON.stringify(got));return true}catch(e){$('pOut').hidden=true;say('that file has too many words to carry over from here. add it on the new set page instead.');return false}};
$('pGo').onclick=(e)=>{if(!hand())e.preventDefault()};
async function take(f){if(!f||busy)return;busy=true;$('pOut').hidden=true;say('reading your file');
try{const r=await readFile(f),name=f.name,n=(r.cards||[]).length,left=(r.left||[]).length;
if(r.list===undefined&&!n&&!left){say('no words found in that file. if the slides are pictures, save the powerpoint as a pdf and drop that.');return}
got={name,r};if(r.list!==undefined){if(hand())location.assign('/new?from=file');return}
$('pH').textContent=n?n+' card'+(n===1?'':'s')+' from '+name:'nothing in '+name+' was set out as cards';
$('pList').replaceChildren(...r.cards.map((c)=>{const li=document.createElement('li'),a=document.createElement('b'),b=document.createElement('span');a.textContent=c.front;b.textContent=c.back;li.append(a,b);return li}));$('pList').hidden=!n;
$('pMore').textContent=[left?left+' line'+(left===1?'':'s')+' did not fit a card. you can still use '+(left===1?'it':'them')+' on the next page.':'',n>300?'a set holds 300 cards. the rest are listed on the next page.':'',...(r.notes||[])].filter(Boolean).join(' ');
$('pGo').textContent=n?'check and save them':'make the cards yourself';$('pOut').hidden=false;$('pDrop').classList.add('done');$('pDrop').firstElementChild.textContent='use a different file';say('');$('pH').focus({preventScroll:true})}
catch(e){say(whyNot(e));console.error(e)}
finally{busy=false;$('pFile').value=''}}
$('pFile').onchange=()=>take($('pFile').files[0]);
const drop=$('pDrop');['dragenter','dragover'].forEach((n)=>drop.addEventListener(n,(e)=>{e.preventDefault();drop.classList.add('over')}));['dragleave','drop'].forEach((n)=>drop.addEventListener(n,(e)=>{e.preventDefault();drop.classList.remove('over')}));drop.addEventListener('drop',(e)=>take(e.dataTransfer.files[0]));
importer().catch(()=>{});`,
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
