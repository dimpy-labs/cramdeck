// The pages someone sees before logging in: the landing page (cramdeck.fyi), "log in with dimpy", and the 404 page.
// Built on the one page frame (src/frame.js), makeover spec 7.1, 7.2 and 7.20 (Ethan, 2026-11-24: "Yes, recommended picks").
import { PAGE_CSS, MASCOT, DIMPY_LOGO, MASCOT_CSS, CRAM_CSS } from './cards.js';
import { FOOT_CSS, FRAME_CSS, FLIP_CSS, foot, esc, band, ogPic } from './frame.js';

const DIMPY = DIMPY_LOGO.replace('role="img" aria-label="Dimpy"', 'aria-hidden="true"');
const GITHUB_I = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.18-.02-2.14-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>';
const GOOGLE_G = '<svg class="g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const GOOGLE_CSS = '.gbtn{display:flex;align-items:center;justify-content:center;gap:.5rem;min-height:3rem;padding:0 1.25rem;border-radius:99px;font-weight:650;font-size:1rem;text-decoration:none;background:#fff;color:#1f1f1f;border:1px solid #747775}.gbtn:hover{background:#f7f7f7}.gbtn .g{width:1.25rem;height:1.25rem}';
const META = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">';
const THEME = '<meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)">';
const ICON = '<link rel="icon" type="image/png" href="/img/study-icon.png">';

// "log in with dimpy" (cramdeck.fyi/dimpyonboarding): Dimpy's look (its orange, cream and ink, its logo), not Cramdeck's.
// They type the number they text Dimpy from; a member gets their study link by text (src/pluginroutes.js).
// google: the sent state also offers "continue with google" (only when that sign in is on).
export function dimpyOnboardingHtml(state, google = false, clerk = false) {
  const form = `<form method="post" action="/dimpyonboarding"><label for="phone">your phone number</label>
<input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(201) 555-0123" required${state === 'bad' ? ' aria-invalid="true" aria-describedby="msg"' : ''}>
<button class="go">text me a link</button></form>`;
  const altBtn = (sent) => clerk
    ? `\n<div class="alt"><p>${sent ? 'no text? sign in another way' : 'or sign in with email or google'}</p><a class="gbtn" href="/signin/clerk">${GOOGLE_G}sign in with email or google</a></div>`
    : google
      ? `\n<div class="alt"><p>${sent ? 'no text? use google instead' : 'or use google'}</p><a class="gbtn" href="/signin/google">${GOOGLE_G}continue with google</a></div>`
      : '';
  const warn = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v6M12 16.5v.5"/></svg>';
  return `<!doctype html>
<html lang="en"><head>${META}
<title>log in with dimpy</title><meta name="theme-color" content="#FF5A36"><meta name="robots" content="noindex">${ICON}
<style>@font-face{font-family:Fraunces;src:url(/fonts/Fraunces.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:Instrument;src:url(/fonts/InstrumentSans.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{color-scheme:light dark;--bad:#a82f16;--edge:#8a857a}
html{background:#FF5A36}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:1.5rem;box-sizing:border-box;font-family:Instrument,system-ui,sans-serif;color:#161616;-webkit-font-smoothing:antialiased}
main{background:#FBF9F4;border-radius:2rem;padding:2.6rem 1.8rem 2rem;max-width:26rem;width:100%;box-sizing:border-box;text-align:center;box-shadow:0 18px 50px rgba(120,30,10,.25)}
.dimpy{display:block;width:5.5rem;height:5.5rem;margin:0 auto 1.4rem}
h1{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2.5rem;line-height:1.05;letter-spacing:-.03em;margin:0 0 .8rem}
p{font-size:1rem;line-height:1.5;color:#3a3936;margin:0 0 1.6rem}
.go{display:block;background:#FF5A36;color:#161616;text-decoration:none;font-weight:650;font-size:1rem;padding:1rem;border-radius:1rem;margin:0 0 .7rem}.go:hover{background:#ED4A27}
.back{display:inline-block;color:#161616;font-weight:600;font-size:.875rem;padding:.65rem}
form{text-align:left}label{display:block;font-weight:650;font-size:.875rem;margin:0 0 .4rem}
input{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:1rem;padding:.9rem 1rem;border:2px solid var(--edge);border-radius:1rem;background:#fff;color:#161616;margin:0 0 .8rem}
input:focus{outline:3px solid #FFB8A6;outline-offset:1px;border-color:#161616}input[aria-invalid]{border-color:var(--bad)}
button.go{width:100%;border:0;cursor:pointer;font:inherit;font-weight:650;font-size:1rem;color:#161616}
.err{display:flex;gap:.5rem;align-items:flex-start;justify-content:center;text-align:left;color:var(--bad);font-weight:600}.err svg{width:1.25rem;height:1.25rem;flex:none;margin-top:.1rem}
.new{font-size:.875rem;margin:1.2rem 0 .2rem}.new a{color:inherit;font-weight:650}
.alt{margin:1.3rem 0 .2rem;font-size:.875rem}.alt p{font-size:.875rem;margin:0 0 .6rem}
${GOOGLE_CSS}
:focus-visible{outline:2px solid #161616;outline-offset:2px}
@media (prefers-color-scheme:dark){html{background:#C9401F}main{background:#151514;color:#F1EFE9}p{color:#D6D2C9}.back{color:#F1EFE9}input{background:#1F1F1D;color:#F1EFE9;border-color:rgba(255,255,255,.55)}input:focus{border-color:#F1EFE9;outline-color:#8a4a38}input[aria-invalid]{border-color:#FF8A6E}.err{color:#FF8A6E}:focus-visible{outline-color:#F1EFE9}}
</style></head><body><main>
${DIMPY}
${state === 'sent' ? `<h1>check your texts</h1>
<p>if that number has dimpy, a link is on its way. tap it to open your study sets. it can take a minute.</p>
<a class="back" href="/dimpyonboarding">try another number</a>${altBtn(true)}` : `<h1>log in with dimpy</h1>
${state === 'bad' ? `<p id="msg" class="err" role="alert">${warn}<span>that doesn't look like a us phone number. try again.</span></p>` : '<p>type the number you text dimpy from. dimpy texts you a link that opens your study sets. no password.</p>'}
${form}
<p class="new">no dimpy yet? <a href="https://meetdimpy.us">meet dimpy</a></p>${altBtn(false)}
<a class="back" href="/">back to cramdeck</a>`}
</main></body></html>`;
}

// 404, an expired link, a private set (spec 7.20): the short band with the brand, Dimpy, the page's own title and line,
// and one button. No script. title and body are the caller's words (lowercase by the page's style); signed picks the button.
// form ({ action, fields, label, alt: { href, label } }): the button posts that form instead (the sign in confirm from a
// texted link, a log out to try again), with alt as a second pill for the way out. primary: 'alt' makes alt the main
// button, first, and the form's button the second pill (the switch page: staying is the safe choice).
// go: { href, label } makes the main button a link instead of a form (a study link that ended: sign in).
export function notFoundHtml(title, body, signed = false, form = null) {
  const alt = form?.primary === 'alt';
  const altA = form?.alt ? `<a class="${alt ? 'go' : 'b2'}" href="${esc(form.alt.href)}">${esc(form.alt.label)}</a>` : '';
  const act = form?.go ? `<div class="acts"><a class="go" href="${esc(form.go.href)}">${esc(form.go.label)}</a>${altA}</div>`
    : form
    ? `<div class="acts">${alt ? altA : ''}<form method="post" action="${esc(form.action)}">${Object.entries(form.fields || {}).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}<button class="${alt ? 'b2' : 'go'}" type="submit">${esc(form.label)}</button></form>${alt ? '' : altA}</div>`
    : `<a class="go" href="${signed ? '/study' : '/'}">${signed ? 'go to your sets' : 'back to cramdeck'}</a>`;
  return `<!doctype html>
<html lang="en"><head>${META}
<title>${esc(title)}</title>${THEME}<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">${ICON}
<style>${PAGE_CSS}
${CRAM_CSS}
${MASCOT_CSS}
${FRAME_CSS}
${FOOT_CSS}
.top{padding-bottom:3.7rem}
.sheet>.in{text-align:center;padding:2rem 0 1rem}.sheet .dimpy{width:4.2rem;height:4.2rem;margin:0 auto 1rem}
.in h1{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2rem;line-height:1.05;letter-spacing:-.03em;margin:0 0 .6rem;text-transform:lowercase;overflow-wrap:anywhere}
.in p{font-size:1.125rem;line-height:1.45;color:var(--ink2);margin:0 auto 1.6rem;max-width:26rem;text-transform:lowercase}
.go{display:inline-flex;align-items:center;justify-content:center;min-height:3rem;padding:0 1.5rem;border-radius:99px;background:var(--btn);color:var(--btn-ink);font-weight:650;font-size:1rem;text-decoration:none;border:0;cursor:pointer;font-family:inherit}
.acts{display:flex;gap:.6rem;justify-content:center;align-items:center;flex-wrap:wrap}.acts form{margin:0}.acts .b2{min-height:3rem;white-space:normal}
</style></head><body class="frame w-read">${band({ signed })}
<main id="main" class="sheet"><div class="in">${MASCOT}<h1>${esc(title)}</h1><p>${esc(body)}</p>
${act}</div>${foot()}</main></body></html>`;
}

// How a set leaves Quizlet, from its help page (checked 2026-12-22 through web search, the page refuses scripts):
// https://help.quizlet.com/hc/en-us/articles/360034345672-Exporting-your-sets. The editor shows the same steps.
export const QUIZLET_STEPS = '<li>on a computer, open quizlet.com, then <b>your library</b>, and pick a set you made.</li><li>open the <b>more</b> menu and choose <b>export</b>.</li><li>leave the settings as they are and press <b>copy text</b>.</li>';

// The front door of the Cramdeck address (spec 7.1): what it is, and "log in with dimpy", which is a text to Dimpy. Dimpy texts
// back their own study link, so there are no passwords and no separate sign-in database. decks: up to 3 real published
// community decks for the strip (none: the strip is left out). guides: every help page (src/guides.js), linked from here so
// that people and search engines find them (Ethan, 2026-12-25: "yup do both, show me the front page first").
export function landingHtml(env, decks = [], guides = []) {
  const base = env.PUBLIC_URL ? esc(env.PUBLIC_URL.replace(/\/$/, '')) : '';
  const strip = decks.length ? `<section class="lsec" aria-labelledby="h-comm"><div class="sech"><h2 id="h-comm">decks to study now</h2><a class="more" href="/community">see them all</a></div>
<div class="cds">${decks.slice(0, 3).map((d) => `<a class="cd" href="/community/${esc(d.id)}"><b>${esc(d.title)}</b>${d.subject ? `<span class="subj">${esc(d.subject)}</span>` : ''}<span class="meta">${Number(d.n) || 0} cards${d.saves ? ` · saved ${Number(d.saves)}×` : ''}</span></a>`).join('')}</div></section>` : '';
  const help = guides.length ? `<section class="lsec" aria-labelledby="h-guides"><h2 id="h-guides">guides</h2>
<ul class="gds">${guides.map((g) => `<li><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a></li>`).join('')}</ul></section>` : '';
  // "try a deck first" opens on a card: env.TRY_DECK (src/index.js passes it only while that deck is up), else the top deck.
  const tryId = env.TRY_DECK || decks[0]?.id, tryHref = tryId ? `/community/study.${esc(tryId)}?m=flashcards` : '/community';
  return `<!doctype html>
<html lang="en"><head>${META}
<title>cramdeck, by dimpy labs</title>${THEME}
<meta name="description" content="free, open-source flashcards with learn, match and practice tests, spaced review, exam readiness and math that looks right. from dimpy labs.">${base ? `<link rel="canonical" href="${base}/"><meta property="og:url" content="${base}/">` : ''}${ICON}<meta property="og:title" content="cramdeck"><meta property="og:description" content="flashcards, learn, match and practice tests."><meta property="og:site_name" content="Cramdeck">${base ? ogPic(base) : ''}
<style>${PAGE_CSS}
${CRAM_CSS}
${MASCOT_CSS}
${FRAME_CSS}
${FOOT_CSS}
${GOOGLE_CSS}
.landing{--w:66rem}.landing .top{padding-bottom:3.7rem}
.hg{display:grid;gap:1.6rem;padding-top:.6rem}
.hero{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:2.5rem;line-height:1.02;letter-spacing:-.03em;margin:0 0 .7rem;text-wrap:balance}
.lede{color:var(--ink2);font-size:1.125rem;line-height:1.45;margin:0 0 1.3rem}
.cta{display:grid;gap:.6rem}.cta .fine{margin:.5rem 0 0}.nosign b{display:block;font-size:1rem;color:var(--ink)}@media (max-width:759px){.cta .try{order:1}}
.btn{display:flex;align-items:center;justify-content:center;gap:.5rem;min-height:3rem;padding:0 1.25rem;border-radius:99px;font-weight:650;font-size:1rem;text-decoration:none}
.btn.dark{background:var(--btn);color:var(--btn-ink)}.btn .dimpy{width:1.7rem;height:1.7rem;margin:0;border-radius:.45rem}
.try{display:flex;align-items:center;justify-content:center;min-height:2.75rem;font-weight:650;font-size:1rem;color:var(--ink);text-decoration:underline;text-underline-offset:.2em}
.show{display:grid;gap:.9rem}
${FLIP_CSS}
@media (hover:hover){.deck:hover .flip{transform:rotateY(180deg)}}
.chips{display:flex;gap:.45rem;flex-wrap:wrap}.chips span{border:1.5px solid var(--line2);border-radius:99px;padding:.4rem .9rem;font-size:.875rem;font-weight:600}.chips span:first-child{border-color:var(--ink);background:var(--hl-soft)}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}.tile2{background:var(--soft);border-radius:1.1rem;padding:1rem;font-size:.875rem;line-height:1.35}
.tile2 b{display:block;font-family:Fraunces,Georgia,serif;font-size:2rem;line-height:1.05;font-weight:600;letter-spacing:-.02em;margin:0 0 .15rem}.tile2 span{color:var(--muted)}
.bar{height:.375rem;background:var(--line);border-radius:99px;overflow:hidden;margin:.45rem 0 .35rem}.bar i{display:block;height:100%;width:72%;background:var(--accent)}
.lsec{margin-top:2.6rem;border-top:1.5px solid var(--line);padding-top:2rem}
.lsec h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.6rem;line-height:1.15;letter-spacing:-.02em;margin:0 0 1rem}
.sech{display:flex;align-items:baseline;justify-content:space-between;gap:1rem;flex-wrap:wrap}.sech h2{margin-bottom:1rem}.more{font-weight:600;font-size:.875rem;color:var(--ink);padding:.5rem 0}
.steps{display:grid;gap:1.2rem}.steps>div{display:grid;gap:.3rem;align-content:start}
.steps i{font-style:normal;display:grid;place-items:center;width:2.25rem;height:2.25rem;border-radius:50%;background:var(--hl-soft);font-weight:700;margin-bottom:.35rem}
.steps b{font-family:Fraunces,Georgia,serif;font-size:1.25rem;line-height:1.2;font-weight:600}.steps span,.lsec p{color:var(--ink2);line-height:1.5}
.lsec p{margin:0 0 .6rem;max-width:40rem}
.grp{background:var(--soft);border-radius:1.1rem;padding:1.25rem}.grp h2{margin-bottom:.5rem}.grp p{margin:0}
.oss{display:grid;gap:1rem;align-items:center}.ossb{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;justify-self:start;min-height:2.75rem;padding:0 1.25rem;border:2px solid var(--ink);border-radius:99px;background:var(--card);color:var(--ink);font-weight:650;font-size:.9375rem;text-decoration:none;white-space:nowrap}.ossb:hover{background:var(--hl-soft)}.ossb svg{width:1.1rem;height:1.1rem;flex:none}
.oss .chips{margin:.85rem 0}.oss .chips span:first-child{border-color:var(--line2);background:none}
.qz{display:grid;gap:1rem}.qz ol{margin:0 0 1.1rem;padding-left:1.3rem;display:grid;gap:.5rem;line-height:1.5}.qz .grp p{margin-top:.9rem;font-size:.875rem}@media (min-width:860px){.qz{grid-template-columns:1fr 1fr;gap:2.5rem;align-items:start}.qz .btn{display:inline-flex}}
.cds{display:grid;gap:.75rem}
.gds{list-style:none;margin:-.4rem 0 0;padding:0}.gds li{border-bottom:1.5px solid var(--line)}.gds li:last-child{border:0}.gds a{display:flex;align-items:center;min-height:3.25rem;padding:.5rem 0;box-sizing:border-box;color:var(--ink);font-weight:600;font-size:1rem;line-height:1.35;text-decoration:underline;text-decoration-color:var(--line2);text-decoration-thickness:1.5px;text-underline-offset:.25em}.gds a:hover{text-decoration-color:currentColor}
.cd{display:grid;gap:.4rem;align-content:start;background:var(--card);border:1.5px solid var(--line2);border-radius:1.1rem;padding:1rem;text-decoration:none;color:var(--ink)}.cd:hover{border-color:var(--ink)}
.cd b{font-family:Fraunces,Georgia,serif;font-size:1.25rem;line-height:1.2;font-weight:600;overflow-wrap:anywhere}
.cd .subj{justify-self:start;background:var(--hl-soft);border-radius:99px;padding:.15rem .7rem;font-size:.8125rem;font-weight:600}.cd .meta{font-size:.8125rem;color:var(--muted)}
.landing .foot{padding-top:2.6rem}
@media (min-width:560px){.cds{grid-template-columns:1fr 1fr}}
@media (min-width:860px){.hg{grid-template-columns:1fr 1.15fr;gap:4rem;align-items:center;padding-top:1.4rem}.hero{font-size:3.5rem}.lede{font-size:1.125rem}
.cta{grid-template-columns:auto auto;justify-content:start;gap:.7rem}.cta .gbtn,.cta .fine{grid-column:1/-1;justify-self:start}.cta .fine{margin-top:.2rem}
.try{border:2px solid var(--ink);border-radius:99px;padding:0 1.5rem;text-decoration:none;min-height:3rem}
.deck{height:18rem}.face{font-size:2rem}.face.b{font-size:1.25rem}.steps{grid-template-columns:repeat(3,1fr);gap:2.5rem}.cds{grid-template-columns:repeat(3,1fr)}.gds{display:grid;grid-template-columns:1fr 1fr;column-gap:2.5rem}.gds li:nth-last-child(2):nth-child(odd){border:0}.lsec{margin-top:3.2rem}.oss{grid-template-columns:1fr auto;gap:2rem}}
</style></head><body class="frame landing w-app">${band({ signed: false })}
<main id="main" class="sheet"><div class="in">
<section class="hg"><div>
<h1 class="hero">know it by exam day.</h1>
<p class="lede">add your cards and your exam date. cramdeck tells you what to study each day, so the night before is a review, not a cram.</p>
<div class="cta"><a class="btn dark" href="/new">make a set</a><a class="try" href="${tryHref}">try a deck first</a>${env.CLERK_ON ? '<p class="fine nosign"><b>no sign-up needed to start.</b> <a href="/signin/clerk">sign up free</a> to keep your sets on every device.</p>' : `${Boolean(env.DIMPY) || !env.GOOGLE_ON ? `<a class="btn dark" href="/dimpyonboarding">${DIMPY}log in with dimpy</a>` : ''}${env.GOOGLE_ON ? `<a class="gbtn" href="/signin/google">${GOOGLE_G}continue with google</a>` : ''}`}</div>
</div>
<div class="show" aria-label="what a set looks like">
<label class="deck fcard"><input type="checkbox" aria-label="flip the card"><div class="flip"><div class="face"><small>bio 101, ch 3</small>mitochondria<em>tap to flip</em></div><div class="face b"><small>bio 101, ch 3</small>the powerhouse of the cell<em>4 of 32</em></div></div></label>
<div class="chips"><span>flashcards</span><span>learn</span><span>match</span><span>test</span></div>
<div class="tiles"><div class="tile2"><b>8 due</b><span>today, about 3 minutes</span></div><div class="tile2"><b>72% ready</b><div class="bar"><i></i></div><span>exam thursday. crunch mode starts monday</span></div></div>
</div></section>
<section class="lsec" aria-labelledby="h-how"><h2 id="h-how">how it works</h2><div class="steps"><div><i>1</i><b>make a set</b><span>type it, paste it from your notes, or <a href="#h-quizlet">bring it over from quizlet</a> or anki.</span></div>
<div><i>2</i><b>study a little each day</b><span>flashcards, learn, match and practice tests. what you miss comes back first.</span></div>
<div><i>3</i><b>walk in ready</b><span>see how ready you are before the exam. the last 3 days go to your weakest cards.</span></div></div></section>
<section class="lsec qz" aria-labelledby="h-quizlet"><div><h2 id="h-quizlet">bring your quizlet set</h2><p>copy your cards out of quizlet and paste them here. no sign-up needed, and pasting sends nothing to us.</p><p>quizlet only exports sets you made yourself, and only on its website. pictures don't come along. a set here holds up to 300 cards.</p></div>
<div class="grp"><ol>${QUIZLET_STEPS}</ol><a class="btn dark" href="/new?paste=quizlet">paste your set</a><p>text exports from anki paste in the same way. anki deck files (.apkg) don't.</p></div></section>
<section class="lsec" aria-labelledby="h-crew"><div class="grp"><h2 id="h-crew">study with your class</h2><p><a href="/crews/new">make a crew</a>, share your decks and set one exam date for everyone.</p></div></section>
${strip}
${help}
<section class="lsec" aria-labelledby="h-oss"><div class="grp oss"><div><h2 id="h-oss">free and open source</h2><p>these cost nothing today, with no daily study limit and no card or payment details asked for.</p><div class="chips"><span>making sets</span><span>flashcards</span><span>learn</span><span>match</span><span>practice tests</span><span>spaced review</span><span>exam plan</span><span>crews</span><span>sharing</span><span>paste from quizlet or anki</span></div><p>an account holds 40 sets of up to 300 cards. no ads, no trackers. the code is on github under the mit license.</p></div><a class="ossb" href="https://github.com/dimpy-labs/cramdeck" rel="noopener">${GITHUB_I}view on github</a></div></section>
</div>${foot()}</main></body></html>`;
}
