// The one shared page frame: the light orange band with the top bar (sets, community, crews, "+ new set" and
// "you" on desktop; the brand and "you" on phones), the cream sheet with one footer, and a bottom tab bar on phones.
// The study screens, the editor and log in leave the bars out. Widths: app 62rem, study 46rem, read 44rem.
import { CRAM_MARK } from './cards.js';

export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The picture a messaging app shows for a link to this page (src/previewpic.js), at the full address those apps need.
export const ogPic = (origin) => `<meta property="og:image" content="${esc(origin)}/img/preview.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="a flashcard that says: cramdeck, know it by exam day."><meta name="twitter:card" content="summary_large_image">`;

// A profile picture, or the first letter of the name in a circle.
export const pfp = (name, pic, cls = 'pfp') => pic ? `<img class="${cls}" src="${esc(pic)}" alt="">` : `<span class="${cls} none" aria-hidden="true">${esc(String(name || '?').trim().replace(/^@/, '')[0] || '?').toUpperCase()}</span>`;
// A name as others see it: a username (only those start with @, src/library.js) opens that person's page.
export const nameLink = (name) => String(name || '')[0] === '@' ? `<a class="who" href="/${esc(name)}">${esc(name)}</a>` : esc(name);
export const PFP_CSS = `.pfp{width:1.6rem;height:1.6rem;border-radius:50%;object-fit:cover;flex:none;display:inline-grid;place-items:center;background:var(--hl-soft);color:var(--ink);font-weight:700;font-size:.8125rem}.who{color:inherit;font-weight:inherit;text-underline-offset:.25em;text-decoration-color:var(--line2)}`;

// The Dimpy Labs mark (the d and its typing cursor), from dimpylabs-site/brand/logo-mark.svg.
export const LABS_MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48.00 48" aria-hidden="true"><path fill="#14151a" transform="translate(2.45 36)" d="M9.46 0.44Q6.97 0.44 5.13 -0.79Q3.3 -2.03 2.31 -4.31Q1.32 -6.58 1.32 -9.74Q1.32 -12.9 2.31 -15.18Q3.3 -17.45 5.13 -18.69Q6.97 -19.92 9.46 -19.92Q11.07 -19.92 12.34 -19.34Q13.61 -18.75 14.46 -17.83Q15.31 -16.9 15.63 -15.86L15.26 -15.07V-26H18.97V0H15.53L15.33 -4.67L15.83 -4.02Q15.42 -2.7 14.51 -1.68Q13.61 -0.67 12.33 -0.12Q11.05 0.44 9.46 0.44ZM10.06 -2.97Q11.67 -2.97 12.84 -3.79Q14 -4.61 14.63 -6.13Q15.26 -7.65 15.26 -9.74Q15.26 -11.89 14.63 -13.4Q14 -14.91 12.82 -15.71Q11.65 -16.51 10 -16.51Q7.76 -16.51 6.47 -14.72Q5.19 -12.93 5.19 -9.74Q5.19 -6.58 6.47 -4.78Q7.76 -2.97 10.06 -2.97Z"/><rect x="29.43" y="5.58" width="16.12" height="35.88" fill="#2a45e6"/></svg>';

// A card that flips on tap with no script (a checkbox in a label): the landing page and the community deck page.
export const FLIP_CSS = `.fcard{position:relative;display:block;height:13.5rem;perspective:1000px;cursor:pointer}
.fcard input{position:absolute;opacity:0;width:100%;height:100%;inset:0;margin:0;cursor:pointer;z-index:3}
.fcard:has(input:focus-visible){outline:2px solid var(--ink);outline-offset:6px;border-radius:1.4rem}
.flip{position:absolute;inset:0;z-index:1;transition:transform .45s;transform-style:preserve-3d}.fcard input:checked~.flip{transform:rotateY(180deg)}
.face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;display:grid;place-items:center;text-align:center;padding:1.4rem;border-radius:1.4rem;background:var(--card);border:2px solid var(--ink);font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.6rem;letter-spacing:-.02em}
.face.b{transform:rotateY(180deg);font-family:Instrument,system-ui,sans-serif;font-weight:500;font-size:1.125rem;letter-spacing:0}
.face small,.face em{position:absolute;font-family:Instrument,system-ui,sans-serif;font-weight:500;font-size:.8125rem;letter-spacing:0;color:var(--muted);font-style:normal}.face small{top:.85rem;left:1.1rem}.face em{bottom:.85rem;right:1.1rem}`;

// "a dimpy labs product" and the legal links, at the bottom of the sheet on every page.
export const FOOT_CSS = `.foot{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.3rem 1rem;padding:2.6rem 1rem .6rem;margin-top:auto;font-size:.8125rem;color:var(--muted)}
.foot nav{display:flex;gap:1rem}.foot a{color:var(--muted);text-decoration:none}.foot a:hover{color:var(--ink);text-decoration:underline}
.labs{display:inline-flex;align-items:center;gap:.35rem}.labs svg{width:1rem;height:1rem;opacity:.75}.labs path{fill:currentColor}`;
export const foot = (legal = true) => `<footer class="foot"><a class="labs" href="https://dimpylabs.us">${LABS_MARK}<span>a dimpy labs product</span></a>${legal ? '<nav aria-label="legal"><a href="/guides">guides</a><a href="https://github.com/dimpy-labs/cramdeck" rel="noopener">open source</a><a href="/privacy">privacy</a><a href="/terms">terms</a></nav>' : ''}</footer>`;

const ICONS = {
  sets: '<rect x="3" y="8" width="15" height="12" rx="2.2"/><path d="M7 4.6h11.5a2.5 2.5 0 0 1 2.5 2.5V16"/>',
  community: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.6 2.4 3.9 5.3 3.9 8.6s-1.3 6.2-3.9 8.6M12 3.4C9.4 5.8 8.1 8.7 8.1 12s1.3 6.2 3.9 8.6"/>',
  crews: '<circle cx="9" cy="8.8" r="3.1"/><path d="M3.4 19.2a5.6 5.6 0 0 1 11.2 0"/><circle cx="17.2" cy="9.6" r="2.5"/><path d="M15.6 14.3a4.4 4.4 0 0 1 5.4 4.9"/>',
  you: '<circle cx="12" cy="8.4" r="3.9"/><path d="M4.4 20.2a7.6 7.6 0 0 1 15.2 0"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
const ROOMS = [['sets', '/study'], ['community', '/community'], ['crews', '/crews']];
const cur = (on) => (on ? ' aria-current="page"' : '');

// The band: the top bar, then (optionally) a back link, the page headline and one line under it.
// me: { name, pic } when known. back: { href, label }.
export function band({ signed = false, active = '', me = null, back = null, h1 = '', sub = '', signin = true } = {}) {
  const right = signed
    ? `<a class="newset" href="/study/new">+ new set</a><a class="mechip${me ? '' : ' anon'}" href="/me"${cur(active === 'you')}>${me ? pfp(me.name, me.pic) : icon('you')}<span>${esc(me ? me.name.toLowerCase() : 'you')}</span></a>`
    : signin ? '<a class="newset out" href="/dimpyonboarding">sign in</a>' : '';
  return `<a class="skip" href="#main">skip to the page</a><header class="top"><div class="tbar"><a class="brand" href="${signed ? '/study' : '/'}">${CRAM_MARK}cramdeck</a>
<nav class="dest${signed ? '' : ' out'}" aria-label="main">${(signed ? ROOMS : [ROOMS[1]]).map(([k, h]) => `<a href="${h}"${cur(active === k)}>${k}</a>`).join('')}</nav><span class="acts">${right}</span></div>
${back ? `<a class="backl" href="${esc(back.href)}">‹ ${esc(back.label)}</a>` : ''}${h1 ? `<h1>${h1}</h1>` : ''}${sub ? `<p class="sub">${sub}</p>` : ''}</header>`;
}

// The phone tab bar, signed in only: sets, community, crews, you.
export const tabs = (active) => `<nav class="tabs" aria-label="sections">${[...ROOMS, ['you', '/me']].map(([k, h]) => `<a href="${h}"${cur(active === k)}>${icon(k)}<span>${k}</span></a>`).join('')}</nav>`;

export const FRAME_CSS = `.skip{position:absolute;left:-99rem;top:.6rem;z-index:50;background:var(--paper);color:var(--ink);padding:.5rem 1rem;border-radius:99px;font-weight:650}.skip:focus{left:1rem}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.w-app{--w:62rem}.w-study{--w:46rem}.w-read{--w:44rem}
.top{padding:max(.75rem,env(safe-area-inset-top)) 1.25rem 2.9rem}
.tbar,.top h1,.top .sub,.top .backl{max-width:var(--w);margin-left:auto;margin-right:auto}
.tbar{display:flex;align-items:center;gap:.4rem 1rem;min-height:2.9rem}
.tbar .brand{margin:0;text-decoration:none;color:#161616}.tbar .brand small{white-space:nowrap}
.dest{display:none;gap:.2rem}.dest a{display:flex;align-items:center;min-height:2.75rem;padding:0 .95rem;border-radius:99px;font-weight:600;font-size:1rem;color:#161616;text-decoration:none}
.dest a:hover{background:rgba(255,255,255,.3)}.dest a[aria-current]{background:rgba(255,255,255,.6)}.dest.out{display:flex}.dest.out a,.dest.out a:hover,.dest.out a[aria-current]{background:#161616;color:#FBF9F4;font-weight:650;font-size:.875rem;padding:0 1.1rem}
.acts{margin-left:auto;display:flex;gap:.5rem;align-items:center}
.newset{display:none;align-items:center;min-height:2.75rem;padding:0 1.1rem;border-radius:99px;background:#161616;color:#FBF9F4;font-weight:650;font-size:.875rem;text-decoration:none;white-space:nowrap}.newset.out{display:inline-flex}
.mechip{display:inline-flex;align-items:center;gap:.45rem;min-height:2.75rem;padding:0 .85rem 0 .35rem;border-radius:99px;background:rgba(255,255,255,.5);color:#161616;font-weight:650;font-size:.875rem;text-decoration:none}
.mechip .pfp{width:2rem;height:2rem;background:#FBF9F4;color:#161616}.mechip.anon{padding-left:.75rem}.mechip svg{width:1.3rem;height:1.3rem}.mechip[aria-current]{background:#FBF9F4}
.top .backl{display:block;width:fit-content;margin-top:.5rem;margin-left:max(0px,calc((100% - var(--w)) / 2));color:#161616;font-weight:650;font-size:.875rem;text-decoration:none;padding:.35rem 0}
.top h1{text-wrap:balance;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2rem;line-height:1.05;letter-spacing:-.03em;margin-top:.7rem;text-align:left;color:#161616;overflow-wrap:anywhere}
.top .sub{margin-top:.4rem;color:#3a3936;opacity:1;font-size:1rem;line-height:1.4;text-align:left}
@media (max-width:420px){.tbar{column-gap:.9rem}.dest.out a,.dest.out a:hover,.dest.out a[aria-current],.newset.out{padding:0 .8rem}}
@media (min-width:760px){.tbar{column-gap:2.25rem}.dest{display:flex;gap:.6rem}.newset{display:inline-flex}.top{padding:max(.9rem,env(safe-area-inset-top)) 1.5rem 3.2rem}.top h1{font-size:2.6rem;margin-top:1rem}}
@media (max-width:999px){.tbar .brand small{display:none}}
.sheet{display:flex;flex-direction:column;border-radius:2rem 2rem 0 0}.sheet>.in{width:100%;max-width:var(--w)}
.tabs{position:fixed;left:0;right:0;bottom:0;z-index:20;display:grid;grid-template-columns:repeat(4,1fr);background:var(--paper);border-top:1.5px solid var(--line2);padding:0 0 env(safe-area-inset-bottom)}
.tabs a{display:flex;flex-direction:column;align-items:center;gap:.15rem;padding:.45rem 0 .5rem;min-height:3.6rem;color:var(--muted);text-decoration:none;font-size:.8125rem;font-weight:600}
.tabs svg{width:1.5rem;height:1.5rem;padding:.12rem 1rem;box-sizing:content-box;border-radius:99px}.tabs a[aria-current]{color:var(--ink)}.tabs a[aria-current] svg{background:var(--hl-soft)}
@media (max-width:759px){body.has-tabs{padding-bottom:calc(3.9rem + env(safe-area-inset-bottom))}body:has(input:focus,textarea:focus) .tabs{display:none}body.has-tabs:has(input:focus,textarea:focus){padding-bottom:0}}
@media (min-width:760px){.tabs{display:none}}
dialog.dlg{border:0;padding:1.3rem 1.25rem max(1.3rem,env(safe-area-inset-bottom));background:var(--card);color:var(--ink);width:100%;max-width:100%;margin:auto 0 0;border-radius:1.4rem 1.4rem 0 0;max-height:85vh;overflow:auto;border:1.5px solid var(--line);box-shadow:0 12px 30px -10px rgba(0,0,0,.3)}
dialog.dlg::backdrop{background:rgba(22,22,22,.5)}
@media (prefers-color-scheme:dark){dialog.dlg{box-shadow:none}dialog.dlg::backdrop{background:rgba(0,0,0,.6)}}dialog.dlg h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;margin:0 2.5rem .6rem 0;overflow-wrap:anywhere}
dialog.dlg>p{color:var(--muted);font-size:.875rem;line-height:1.45;margin:.2rem 0 .9rem}
.dlg .x{position:absolute;top:.8rem;right:.8rem;width:2.75rem;height:2.75rem;border-radius:50%;border:0;background:var(--soft);color:var(--ink);font-size:1.3rem;line-height:1;cursor:pointer}
@media (min-width:760px){dialog.dlg{margin:auto;max-width:28rem;border-radius:1.4rem}}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(1.2rem + env(safe-area-inset-bottom));z-index:40;background:var(--btn);color:var(--btn-ink);border-radius:99px;padding:.6rem 1.1rem;font-weight:650;font-size:.875rem}
@media (max-width:759px){.has-tabs .toast{bottom:calc(4.6rem + env(safe-area-inset-bottom))}}
.toast button{background:none;border:0;padding:0 0 0 .3rem;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}
.empty-s{display:flex;flex-direction:column;align-items:center;text-align:center;gap:.5rem;background:var(--soft);border-radius:1.1rem;padding:1.6rem 1.2rem;margin:.4rem 0 1rem}
.empty-s h3{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;margin:0}.empty-s p{margin:0;color:var(--muted);line-height:1.45}.empty-s .dimpy{margin:0 auto .2rem}
/* The pieces every page shares: buttons (b1 primary, b2 secondary, link), section heads, chips, stat tiles, meters. */
.b1,.b2{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:2.75rem;padding:0 1.25rem;border-radius:99px;border:2px solid var(--btn);font:inherit;font-weight:650;font-size:1rem;text-decoration:none;cursor:pointer;white-space:nowrap;transition:transform .1s,background .15s,border-color .15s}
.b1{background:var(--btn);color:var(--btn-ink)}.b2{background:var(--card);color:var(--ink);border-color:var(--ink)}.b1.sm,.b2.sm{min-height:2.5rem;padding:0 1.1rem;font-size:.875rem}.b1:active,.b2:active{transform:translateY(2px)}
.full{display:flex;width:100%;min-height:3rem}
.link{background:none;border:0;padding:0;color:var(--muted);text-decoration:underline;font:inherit;font-size:.875rem;cursor:pointer}
.sec{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;letter-spacing:-.01em;margin:1.8rem 0 .8rem}.sec small{font-family:Instrument,system-ui,sans-serif;font-size:.875rem;color:var(--muted);font-weight:500}
.chip{display:inline-flex;align-items:center;gap:.4rem;border:1.5px solid var(--line2);background:none;border-radius:99px;min-height:2.25rem;padding:0 .9rem;font:inherit;font-size:.875rem;font-weight:600;color:var(--ink2);text-decoration:none;cursor:pointer}
.chip.on,.chip[aria-pressed=true],a.chip[aria-current]{border-color:var(--ink);color:var(--ink);background:var(--hl-soft)}
.stat{background:var(--soft);border-radius:1.1rem;padding:1rem 1.1rem;display:flex;flex-direction:column;gap:.4rem;align-items:flex-start;border:0;text-align:left;font:inherit;color:var(--ink)}
.stat>b{font-family:Fraunces,Georgia,serif;font-size:2rem;font-weight:600;letter-spacing:-.02em;line-height:1.05}.stat>b small{font-size:1rem;color:var(--muted);font-weight:500;letter-spacing:0}.stat>span{color:var(--muted);font-size:.875rem;line-height:1.4}
.meter{width:100%;height:.4rem;background:var(--line);border-radius:99px;overflow:hidden}.meter i{display:block;height:100%;width:0;background:var(--accent);border-radius:99px}
/* Motion (Ethan, 2026-12-21: "make the transitions on cramdeck more appealing, like when I click learn it brings me right
   to it. It feels weird."): a page change fades the new page in over the old one instead of cutting, the content of
   each page and each screen rises into place, and sheets slide up and settle. Only opacity and transform move, never
   anything that fixed bars depend on. Reduced motion gets none of it; the pages still work without it. */
@keyframes fade-in{from{opacity:0}}
@keyframes fade-out{to{opacity:0}}
@keyframes rise-in{from{opacity:0;transform:translateY(.75rem)}}
@media (prefers-reduced-motion:no-preference){
@view-transition{navigation:auto}
::view-transition{pointer-events:none}
::view-transition-old(root){animation:none;mix-blend-mode:normal}
::view-transition-new(root){animation:fade-in .32s cubic-bezier(.16,1,.3,1);mix-blend-mode:normal}
.tabs{view-transition-name:tabs}
/* Opening or closing the study screen on the set page (the page sets vt-focus on the root while it runs): two unlike screens,
   so the old one fades out fast and the new one fades in just after, over the page color, with no ghost of one in the other. */
html.vt-focus .tabs{view-transition-name:none}
html.vt-focus::view-transition-group(root){background:var(--paper)}
html.vt-focus::view-transition-old(root){animation:fade-out .12s ease-in both}
html.vt-focus::view-transition-new(root){animation:fade-in .28s cubic-bezier(.16,1,.3,1) .08s both}
.sheet>.in{animation:rise-in .4s cubic-bezier(.16,1,.3,1) backwards}
dialog.dlg{transition:opacity .2s,transform .32s cubic-bezier(.16,1,.3,1),overlay .32s allow-discrete,display .32s allow-discrete}
dialog.dlg:not([open]){opacity:0;transform:translateY(1.25rem)}
dialog.dlg::backdrop{opacity:0;transition:opacity .25s,overlay .25s allow-discrete,display .25s allow-discrete}
dialog.dlg[open]{opacity:1;transform:none}dialog.dlg[open]::backdrop{opacity:1}
@starting-style{dialog.dlg[open]{opacity:0;transform:translateY(1.25rem)}dialog.dlg[open]::backdrop{opacity:0}}
}
@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}`;

// Nothing of an account stays on the device after it leaves. `cd-who` in localStorage is the id of the account whose
// sets and progress this browser holds (none for a guest). holdFor(me) runs before a page reads any of it: when the
// marker names another account, or nobody is signed in now, everything this site kept here is wiped first. wipeLocal
// returns the cache promise so log out can wait for it.
export const HOLD_JS = `function wipeLocal(){try{localStorage.clear();sessionStorage.clear()}catch(e){}try{return caches.keys().then((k)=>Promise.all(k.map((x)=>caches.delete(x)))).catch(()=>{})}catch(e){}}
function holdFor(me){let w='';try{w=localStorage.getItem('cd-who')||''}catch(e){}if(w&&w!==me)wipeLocal();if(me)try{localStorage.setItem('cd-who',me)}catch(e){}}`;

// Log out (P3-L1): the form is sent with fetch, and this browser's copy is wiped only when the server answers with its
// redirect (the log out went through). Its 503 "did not finish" page replaces this one and keeps everything; its retry
// form takes the same path, so the listener is attached again after document.open() drops it. Any other answer or no
// network keeps everything too. Without script the form posts as usual and the 303's Clear-Site-Data does the wipe.
// "delete my account" still wipes as its form is sent. A set not in the account yet (guestUp could not add it) is asked
// about first, since the wipe would delete the only copy.
export const LOGOUT_JS = `function onSubmit(e){const f=e.target;if(f.matches('form[action="/logout"]')){e.preventDefault();logOut()}else if(f.querySelector('[name=act][value=delete_account]'))wipeLocal()}
async function logOut(){if(logOut.on)return;let left=0;try{left=Object.keys(localStorage).filter((k)=>/^dimpy-cards-([0-9a-f]{12}|[0-9a-f]{24})-d$/.test(k)).length}catch(e){}
if(left&&!confirm('a set on this device is not in your account yet, and logging out deletes it. log out anyway?'))return;logOut.on=1;let r=null;try{r=await fetch('/logout',{method:'POST',redirect:'manual',credentials:'same-origin'})}catch(e){}
if(r&&(r.type==='opaqueredirect'||(r.status>=300&&r.status<400))){try{await wipeLocal()}catch(e){}location.replace('/');return}
logOut.on=0;
if(r&&r.status===503&&(r.headers.get('content-type')||'').includes('text/html')){const h=await r.text();document.open();document.write(h);document.close();document.addEventListener('submit',onSubmit);return}
if(typeof toast==='function')toast('log out did not finish. you are still signed in. try again.')}
document.addEventListener('submit',onSubmit);`;

// Sharing in one press, for pages with FRAME_JS (it uses toast). shareLink(url, text) opens the device's own share sheet, or
// copies the link where there is none; closing the sheet is not an error. A browser that no longer counts the press
// (iPhone, after waiting for the server) gets "your link is ready" with one button, which is a fresh press.
// shareSet posts a share form (src/account.js act "share") for the link, then shares it. shareForm wires a set's length
// dialog: the quiet button (el) opens it and says the length picked; what() gives [title, cards]. It returns the press.
export const SHARE_JS = `const shareText=(title,n)=>title+': '+n+' flashcard'+(n===1?'':'s')+', free to study, no sign-up';
async function shareLink(url,text,again){const ask=(b)=>{toast('your link is ready.',60000,b,()=>shareLink(url,text,true));document.querySelector('#toast button').focus()};
if(navigator.share)try{await navigator.share({text,url});return}catch(e){if(e.name==='AbortError')return;if(e.name==='NotAllowedError'&&!again)return ask('send it')}
try{await navigator.clipboard.writeText(url);toast('link copied')}catch(e){if(!again)return ask('copy it');prompt('copy this link',url)}}
async function shareSet(f,title,n){if(shareSet.on)return;shareSet.on=true;const slow=setTimeout(()=>toast('making your link...',60000),600);let j=null;
try{const r=await fetch('/study',{method:'POST',headers:{accept:'application/json'},body:new URLSearchParams(new FormData(f))});j=r.ok?await r.json():null}catch(e){}
clearTimeout(slow);shareSet.on=false;document.getElementById('toast').hidden=true;if(j&&j.url)return shareLink(j.url,shareText(title,n));toast("couldn't make the link. try again.",6000)}
function shareForm(dlg,el,what){const f=dlg.querySelector('form'),press=()=>shareSet(f,...what()),say=()=>{const d=f.querySelector('[name=days]:checked');el.textContent=d.value==='0'?'share link has no end date':'share link works for '+d.nextElementSibling.textContent};
f.onchange=say;say();addEventListener('pageshow',say);el.onclick=()=>dlg.showModal();f.onsubmit=(e)=>{e.preventDefault();dlg.close();press()};return press}`;

// For pages with a script: a toast (3 seconds unless told otherwise, with an optional action button, held open while
// the pointer or focus is on it), and sheets that close on the backdrop or their X.
export const FRAME_JS = `function toast(t,ms,act,fn){const e=document.getElementById('toast');if(!e)return;e.textContent=t;if(act){const b=document.createElement('button');b.type='button';b.textContent=act;b.onclick=()=>{e.hidden=true;fn()};e.append(' ',b)}e.hidden=false;const go=()=>{clearTimeout(toast.t);toast.t=setTimeout(()=>{e.hidden=true},ms||3000)};e.onmouseenter=e.onfocusin=()=>clearTimeout(toast.t);e.onmouseleave=e.onfocusout=go;go()}
{const u=new URL(location.href),w=u.searchParams.get('why'),M={few:'a set needs at least 3 cards to publish.',words:'that title or subject has a word we do not allow.',name:'that name is not allowed. try another.',pic:'that picture did not work. try a smaller jpg or png.',gone:'that set was deleted, so the edit was not saved.',hidden:'this set was reported and is hidden until we look at it.',merged:'the sets from this device are in your account now.',saved:'saved to your sets.',claimed:'username claimed.',taken:'that username is taken. try another.',shape:'a username is 3 to 20 letters, numbers or _.',soon:'you can change your username once every 30 days.',full:'your account has 40 sets, the most it holds. delete one to make room.'};if(w){u.searchParams.delete('why');history.replaceState(null,'',u.pathname+u.search);if(Object.hasOwn(M,w))setTimeout(()=>toast(M[w]),300)}}
document.querySelectorAll('dialog.dlg').forEach((d)=>{d.addEventListener('click',(e)=>{if(e.target===d)d.close()})});document.querySelectorAll('[data-close]').forEach((b)=>{b.onclick=()=>b.closest('dialog').close()});
${HOLD_JS}
${LOGOUT_JS}`;
