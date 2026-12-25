// The first page after signing up (/welcome), and "pick your own" from /me (Ethan, 2026-12-24: "make sure the username
// process is part of onboarding", "make it feel like, yo, this is cool", then "usernames are not optional ... we will
// auto-generate a username if they don't make one for themselves"). They type their username straight onto a flashcard,
// pick a face, and claiming it flips the card. The account already has its given username when this opens, so closing the
// page or "keep" leaves them with that one.
import { AVATARS } from './avatars.js';
import { PAGE_CSS, CRAM_CSS, CRAM_MARK } from './cards.js';
import { FRAME_CSS, PFP_CSS, FRAME_JS, SHARE_JS, esc, pfp } from './frame.js';

const data = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

// The page is the band's orange in both themes and the cards are paper and ink, so their colors are set here once.
const CSS = `body{--ink:#161616;--good:#1d6b3a;--bad:#a82f16;--muted:#6f6c65;color:#161616;padding:max(1rem,env(safe-area-inset-top)) 1.25rem max(1.25rem,env(safe-area-inset-bottom));align-items:center}
.brand{margin:0;align-self:stretch;max-width:none}
main{width:100%;max-width:27rem;display:flex;flex-direction:column;flex:1;padding:clamp(.8rem,6vh,4.5rem) 0 1rem}
h1{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2.2rem;line-height:1.05;letter-spacing:-.035em;margin:0;text-align:center;text-wrap:balance}h1:focus{outline:0}
.lead{margin:.5rem 0 0;text-align:center;font-size:1rem;line-height:1.4;color:#3a3936}
.stage{position:relative;height:16.5rem;margin:1.6rem .5rem 1.5rem;perspective:1200px}
.stage>i{position:absolute;inset:0;border:2px solid #161616;border-radius:1.4rem;background:#F1EDE3}.stage>i:first-child{transform:rotate(-4.5deg) translate(-.35rem,.3rem);background:#FF8A5C}.stage>i:nth-child(2){transform:rotate(3deg) translate(.3rem,.1rem)}
.turn{position:absolute;inset:0;transform-style:preserve-3d}.done .turn{transform:rotateY(180deg)}
.side{position:absolute;inset:0;border:2px solid #161616;border-radius:1.4rem;backface-visibility:hidden;-webkit-backface-visibility:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1.1rem;overflow:hidden}
.a{background:#FBF9F4}.b{background:#161616;color:#FBF9F4;transform:rotateY(180deg)}
.side .pfp{width:4.4rem;height:4.4rem;font-size:1.7rem;background:#FFDCA8;color:#161616}.b .pfp{width:5rem;height:5rem;font-size:2rem;box-shadow:0 0 0 3px #161616,0 0 0 5px #FFDCA8}
.nm{display:flex;justify-content:center;align-items:center;width:100%;margin:.5rem 0 .2rem;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2.9rem;line-height:1.25;height:3.7rem;letter-spacing:-.03em;cursor:text;white-space:nowrap}
.nm .wrap{display:inline-grid;min-width:0}.nm .wrap>*{grid-area:1/1;font:inherit;letter-spacing:inherit}.nm .ghost{visibility:hidden;white-space:pre;padding-right:.08em}
.nm input{width:0;min-width:100%;padding:0;border:0;border-radius:0;background:none;color:inherit;outline:0;caret-color:#C2410C}.nm input::placeholder{color:#8a857a;opacity:1}.a:focus-within{box-shadow:0 0 0 3px #C2410C}
.say:not(.no).hint{color:var(--muted)}.say{min-height:1.4rem;margin:0;font-weight:650;font-size:.9375rem;line-height:1.4;color:var(--good);text-align:center}.say.no{color:var(--bad)}
.under{width:100%;display:flex;justify-content:center;align-items:center;gap:.4rem;min-height:2.75rem;max-width:100%;color:var(--muted);font-size:.875rem;white-space:nowrap}.under button{border:1.5px solid #8a857a;border-radius:99px;background:none;min-height:2.5rem;padding:0 .75rem;font-weight:650;font-size:.8125rem;color:#161616}
.b .nm{cursor:default;margin-top:.9rem}.b .url{width:100%;text-align:center;font-size:.875rem;color:#FFDCA8;white-space:nowrap}.b .one,.b .day{position:absolute;top:1rem;font-size:.8125rem;font-weight:650;color:#D6D2C9}.b .one{right:1.1rem}.b .day{left:1.1rem}
.b::after{content:'';position:absolute;inset:-20% auto -20% -45%;width:32%;background:linear-gradient(90deg,transparent,rgba(255,220,168,.28),transparent);transform:skewX(-18deg);opacity:0}
.faces{border:0;padding:0;margin:0 0 1.2rem;min-width:0}.faces legend{padding:0;margin:0 auto .5rem;font-weight:650;font-size:.875rem}.faces div{display:flex;gap:.45rem;overflow-x:auto;scrollbar-width:none;margin:0 -1.25rem;padding:.25rem 1.25rem}
.faces button{flex:none;width:3.1rem;height:3.1rem;padding:2px;border:2.5px solid transparent;border-radius:50%;background:none}.faces button[aria-pressed=true]{border-color:#161616}.faces img{display:block;width:100%;height:100%;object-fit:cover;border-radius:50%;box-shadow:0 0 0 1px rgba(22,22,22,.28)}
.go{display:grid;gap:.35rem;justify-items:center}.b1,.b2{border-color:#161616}.b1{background:#161616;color:#FBF9F4}.b2{background:#FBF9F4;color:#161616}.b1[aria-disabled=true]{opacity:.45;cursor:default}
.go .link{display:inline-flex;align-items:center;min-height:2.75rem;color:#161616;font-weight:650;overflow-wrap:anywhere}.go .fine{margin:0;color:#3a3936;text-align:center}
#won{gap:.6rem;padding-top:.7rem}.bit{position:absolute;left:50%;top:50%;width:1.3rem;height:.95rem;margin:-.5rem;border:1.5px solid #161616;border-radius:.18rem;pointer-events:none;z-index:3}
.toast{background:#161616;color:#FBF9F4}
@media (min-width:760px){h1{font-size:2.9rem}.stage{height:18.5rem;margin:2rem .5rem 1.8rem}.nm{font-size:3.4rem;height:4.3rem}.faces div{display:grid;grid-template-columns:repeat(8,1fr);justify-items:center;gap:.3rem 0;margin:0;padding:0;overflow:visible}}
@media (max-width:759px) and (max-height:740px){.stage{height:14.5rem;margin:1.1rem .5rem 1.1rem}.side .pfp{width:3.4rem;height:3.4rem;font-size:1.4rem}h1{font-size:2rem}}
@media (prefers-reduced-motion:no-preference){.turn{transition:transform .8s cubic-bezier(.16,1,.3,1)}.stage>i{transition:transform .8s cubic-bezier(.16,1,.3,1)}.done .stage>i:first-child{transform:rotate(-8deg) translate(-.6rem,.5rem)}.done .stage>i:nth-child(2){transform:rotate(6.5deg) translate(.6rem,.3rem)}
.done .b::after{animation:shine .9s cubic-bezier(.65,0,.35,1) .55s both}@keyframes shine{0%{opacity:1;translate:0}100%{opacity:1;translate:560%}}#won>*,.done h1{animation:rise-in .4s cubic-bezier(.16,1,.3,1) backwards}#won>:nth-child(1){animation-delay:.3s}#won>:nth-child(2){animation-delay:.36s}}`;

// p: their profile (src/library.js getProfile), with the username they were given.
export function welcomeHtml(p, u, nonce, origin) {
  const given = p.user.name, host = origin.replace(/^https?:\/\//, '');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>claim your username · cramdeck</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)"><meta name="robots" content="noindex"><link rel="icon" type="image/png" href="/img/study-icon.png">
<style>${PAGE_CSS}
${CRAM_CSS}
${FRAME_CSS}
${PFP_CSS}
${CSS}</style></head><body>
<div class="brand">${CRAM_MARK}cramdeck</div>
<main id="main"><h1 id="h" tabindex="-1">claim your username</h1><p class="lead" id="lead">only one person gets each one.</p>
<form id="f" method="post" action="/study"><input type="hidden" name="u" value="${esc(u)}"><input type="hidden" name="act" value="username"><input type="hidden" name="pic" id="pic">
<div class="stage" id="stage"><i></i><i></i><div class="turn">
<div class="side a" id="front"><span class="face1">${pfp('?', p.pic)}</span>
<label class="nm"><span aria-hidden="true">@</span><span class="wrap"><span class="ghost" aria-hidden="true">yourname</span><input id="n" name="name" aria-label="your username" aria-describedby="say" placeholder="yourname" maxlength="20" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="done" data-1p-ignore data-lpignore="true"></span></label>
<p class="say" id="say" role="status"></p><div class="under" id="under"></div></div>
<div class="side b" id="back" aria-hidden="true"><span class="day" id="day"></span><span class="one">1 of 1</span><span class="face1">${pfp('?', p.pic)}</span><div class="nm"><span id="bn"></span></div><span class="url" id="burl"></span></div>
</div></div>
<fieldset class="faces" id="faces"><legend>pick a face</legend><div>${AVATARS.map((_, k) => `<button type="button" aria-pressed="false" aria-label="face ${k + 1}"><img src="/img/pfp/${k + 1}.jpg" alt="" width="46" height="46"></button>`).join('')}</div></fieldset>
<div class="go" id="ask"><button class="b1 full" id="claim">claim it</button><a class="link" href="/study" id="keep">keep @${esc(given)}</a><p class="fine">your username and its page are public. you can change it every 30 days.</p></div>
<div class="go" id="won" hidden><a class="b1 full" href="/study">start studying</a><button class="b2 full" type="button" id="share">share my page</button></div></form></main>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script nonce="${nonce}">
${FRAME_JS}
${SHARE_JS}
const $=(x)=>document.getElementById(x),GIVEN=${data(given)},HOST=${data(host)},ORIGIN=${data(origin)},n=$('n'),say=$('say'),under=$('under'),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
const WHY={shape:()=>'use 3 to 20 letters, numbers or _',name:()=>'that one is not allowed. try another.',taken:()=>'taken.',slow:()=>'too many tries. wait a minute.',soon:()=>'you changed it less than 30 days ago.'};
// The name as large as fits its card.
const nm=n.closest('.nm'),ghost=nm.querySelector('.ghost'),meas=document.createElement('span');meas.style.cssText='position:absolute;visibility:hidden;white-space:pre';
function size(box,text){box.style.fontSize='';box.append(meas);meas.textContent=text;const w=meas.offsetWidth+6,s=parseFloat(getComputedStyle(box).fontSize);meas.remove();if(w>box.clientWidth)box.style.fontSize=s*box.clientWidth/w+'px'}
let wait,busy=false,face=${data(p.pic || '')};
function draw(){const v=n.value||'yourname';ghost.textContent=v;size(nm,'@'+v);if(!face)$('front').querySelector('.pfp').textContent=n.value?v.replace(/^_+/,'').charAt(0).toUpperCase()||'?':'?'}
const tell=(t,no)=>{say.className=no?'say no':t===hint()?'say hint':'say';say.textContent=t};
const address=()=>{under.textContent=HOST+'/@'+(n.value||'yourname');size(under,under.textContent)};
const ready=(on)=>$('claim').setAttribute('aria-disabled',String(!on));
const hint=()=>n.value?n.value.length<3?'3 letters or more':'':'type yours';
function show(v,j){ready(!j||!j.why);if(!j)return tell("couldn't check that. try again.",1);if(j.why){tell((WHY[j.why]||WHY.name)()+(j.ideas&&j.ideas.length?' try one of these:':''),1);
if(j.ideas&&j.ideas.length){under.style.fontSize='';under.replaceChildren(...j.ideas.map((x)=>{const b=document.createElement('button');b.type='button';b.textContent='@'+x;b.onclick=()=>{n.value=x;typed();n.focus()};return b}));while(under.children.length>1&&under.scrollWidth>under.clientWidth)under.lastChild.remove()}return}tell(j.has?'already yours.':"it's available.")}
const ask=async(v)=>{try{return await(await fetch('/me/username?n='+encodeURIComponent(v))).json()}catch(e){return null}};
function typed(){const v=n.value.toLowerCase().replace(/[^a-z0-9_]/g,'');if(v!==n.value)n.value=v;clearTimeout(wait);tell(hint());address();draw();ready(false);if(v.length>2)wait=setTimeout(async()=>{const j=await ask(v);if(n.value===v&&!busy)show(v,j)},300)}
n.oninput=typed;addEventListener('resize',draw);document.fonts.ready.then(draw);tell(hint());address();draw();ready(false);
if(matchMedia('(hover:hover) and (pointer:fine)').matches)n.focus();
// A face from the row: cut to 128 px here, like the picture on /me, and saved with the name.
const faces=[...$('faces').querySelectorAll('button')];faces.forEach((b)=>{b.onclick=()=>{const i=b.firstChild;if(!i.complete||!i.naturalWidth)return;const c=document.createElement('canvas');c.width=c.height=128;c.getContext('2d').drawImage(i,0,0,128,128);let q=.85,v=c.toDataURL('image/jpeg',q);while(v.length>23000&&q>.3){q-=.15;v=c.toDataURL('image/jpeg',q)}
face=v;$('pic').value=v;faces.forEach((x)=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('.face1').forEach((s)=>{const m=new Image();m.className='pfp';m.alt='';m.src=v;s.replaceChildren(m)})}});
// Small cards thrown out from behind the big one, once.
function burst(){if(still)return;const C=['#FBF9F4','#FF8A5C','#C2410C','#F1EDE3','#1d6b3a'],s=$('stage');for(let k=0;k<22;k++){const e=document.createElement('span');e.className='bit';e.style.background=C[k%5];s.append(e);const a=(k/22)*6.283+Math.random()*.3,d=130+Math.random()*90,x=Math.cos(a)*d*1.15,y=Math.sin(a)*d-40,t=(Math.random()-.5)*540;
e.animate([{transform:'translate(0,0) scale(.4)',opacity:1},{transform:'translate('+x+'px,'+y+'px) rotate('+t*.7+'deg)',opacity:1,offset:.45},{transform:'translate('+x*1.12+'px,'+(y+150)+'px) rotate('+t+'deg)',opacity:0}],{duration:1300+Math.random()*400,easing:'cubic-bezier(.16,1,.3,1)',delay:180,fill:'both'}).onfinish=()=>e.remove()}}
function won(v){const url=ORIGIN+'/@'+v;$('bn').textContent='@'+v;$('burl').textContent=HOST+'/@'+v;$('day').textContent=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}).toLowerCase();if(!face)$('back').querySelector('.pfp').textContent=v.replace(/^_+/,'')[0].toUpperCase();
document.body.classList.add('done');$('front').inert=true;$('back').removeAttribute('aria-hidden');size($('back').querySelector('.nm'),'@'+v);size($('burl'),$('burl').textContent);$('faces').hidden=$('ask').hidden=true;$('won').hidden=false;
$('h').textContent="it's yours.";$('lead').textContent='nobody else can be @'+v+'.';$('share').onclick=()=>shareLink(url,'@'+v+' on cramdeck');$('h').focus({preventScroll:true});scrollTo({top:0,behavior:still?'auto':'smooth'});burst()}
// keep: the one they were given, with a face if they picked one, and on to their sets.
async function take(v,keep){if(busy)return;busy=true;clearTimeout(wait);let j=null;const b=new URLSearchParams(new FormData($('f')));b.set('name',v);
try{const r=await fetch('/study',{method:'POST',headers:{accept:'application/json'},body:b});j=await r.json()}catch(e){}
busy=false;if(keep)return location.assign('/study');if(j&&j.ok)return won(v);show(v,j&&j.why?j:null);n.focus()}
$('f').onsubmit=(e)=>{e.preventDefault();if(!n.value)return n.focus();take(n.value)};$('keep').onclick=(e)=>{if($('pic').value){e.preventDefault();take(GIVEN,true)}};
</script></body></html>`;
}
