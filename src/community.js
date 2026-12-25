// The Cramdeck community pages (src/library.js has the data): search the published decks, open one, study it, save a
// copy, or report it. No script on either page. The community and its decks are listed by search engines (Ethan,
// 2026-12-15: "make sure cramdeck is fully being indexed by google").
// page() is the shared shell for the community, crews and legal pages (the frame in src/frame.js).
import { PAGE_CSS, CRAM_CSS, MASCOT_CSS, MASCOT, deckLine } from './cards.js';
import { esc, pfp, nameLink, PFP_CSS, FOOT_CSS, foot, FRAME_CSS, FLIP_CSS, band, tabs, ogPic } from './frame.js';
import { cardHtml, plainMath } from './math.js';

export const COMMUNITY_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };

// Pages search engines may list: the community and its decks, /connect, /guides, /privacy and /terms.
export const INDEXED_HEADERS = Object.fromEntries(Object.entries(COMMUNITY_HEADERS).filter(([k]) => k !== 'x-robots-tag'));

// A page with a formula drawn on it (cardHtml) also gets KaTeX's stylesheet, and a CSP that allows it. Text from a card
// is escaped, so it can never look like either tag.
const KATEX = '<link rel="stylesheet" href="/katex/katex.min.css">';
const withKatex = (html) => html.includes('<span class="katex') ? html.replace('<style>', `${KATEX}<style>.katex{font-size:1.05em}.katex .msupsub{-webkit-text-stroke:.3px currentColor}.katex-display{margin:.3em 0}.list li b .katex,.list li b .katex span{color:inherit}.list li>:has(.katex){min-width:0;overflow:auto hidden;padding:.1rem 0}`) : html;
export const deckHeaders = (html) => html.includes(KATEX) ? { ...INDEXED_HEADERS, 'content-security-policy': INDEXED_HEADERS['content-security-policy'].replace("style-src 'unsafe-inline'", "style-src 'self' 'unsafe-inline'") } : INDEXED_HEADERS;

export { pfp, PFP_CSS, MASCOT };

// h1 and sub are raw HTML (escape them), back is { href, label }, w is the width class, tabbed false leaves the phone
// tab bar out (legal pages). The band's "you" chip says "you": these pages do not know the name.
// og is { url, title, desc } for a link preview unlike the page's own title and desc; url also gives a noindex page one.
export const page = ({ title, signed = false, me = null, active = '', back = null, h1 = '', sub = '', body = '', w = 'w-app', css = '', tabbed = signed, index = '', desc = '', og = {} }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)">${index ? `<link rel="canonical" href="${esc(index)}">` : '<meta name="robots" content="noindex">'}${desc ? `<meta name="description" content="${esc(desc)}">` : ''}${og.url || index ? `<meta property="og:title" content="${esc(og.title || title)}"><meta property="og:description" content="${esc(og.desc || desc)}"><meta property="og:site_name" content="Cramdeck"><meta property="og:url" content="${esc(og.url || index)}">${ogPic(new URL(og.url || index).origin)}` : ''}<link rel="icon" type="image/png" href="/img/study-icon.png">
<style>${PAGE_CSS}${CRAM_CSS}${MASCOT_CSS}${FRAME_CSS}${FOOT_CSS}${PFP_CSS}${CSS}${css}</style></head><body class="frame ${w}${tabbed ? ' has-tabs' : ''}">
${band({ signed, active, me, back, h1, sub })}
<main id="main" class="sheet"><div class="in">${body}</div>${foot()}</main>${tabbed ? tabs(active) : ''}
</body></html>`;

const CSS = `.chip{flex:none;display:inline-flex;align-items:center;gap:.4rem;min-height:2.25rem;padding:0 .9rem;border-radius:99px;border:1.5px solid var(--line2);background:none;color:var(--ink);font-size:.875rem;font-weight:600;text-decoration:none;white-space:nowrap}
.chip:hover{border-color:var(--ink)}.chip[aria-current]{border-color:var(--ink);background:var(--hl-soft)}.chip small{font-size:.8125rem;font-weight:500;color:var(--muted)}.chip[aria-current] small{color:var(--ink2)}
/* Filters (Ethan, 2026-11-24: "get rid of that, but introduce filters"): one button that opens subject and sort; the ones
   on show as chips that take them off. No script, so it is a details panel and a GET form. */
.filt{margin:.7rem 0 0}.filt summary{list-style:none;cursor:pointer}.filt summary::-webkit-details-marker{display:none}.filt[open] summary{border-color:var(--ink);background:var(--hl-soft)}
.fpanel{display:grid;gap:.5rem;margin-top:.6rem;padding:1rem 1.1rem;border:1.5px solid var(--line2);border-radius:1.1rem;background:var(--card);max-width:26rem}
.fl{font-size:.875rem;font-weight:650;color:var(--ink)}.fpanel select{font:inherit;font-size:1rem;min-height:2.75rem;padding:0 .8rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--paper);color:var(--ink);margin:0 0 .4rem}
.fsort{display:flex;gap:.5rem;margin:0 0 .6rem}.fsort input{position:absolute;opacity:0}.fsort span{display:flex;align-items:center;min-height:2.25rem;padding:0 .9rem;border:1.5px solid var(--line2);border-radius:99px;font-size:.875rem;font-weight:600;cursor:pointer}
.fsort input:checked+span{border-color:var(--ink);background:var(--hl-soft)}.fsort input:focus-visible+span{outline:2px solid var(--ink)}.fpanel .b1{justify-self:start}
.active{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}
.find{display:block;margin:0 0 1rem}.frow{display:flex;gap:.5rem}.find input[type=search]{flex:1;min-width:0;font:inherit;font-size:1rem;min-height:3rem;padding:0 1rem;border-radius:.8rem;border:2px solid var(--line2);background:var(--card);color:var(--ink)}
.find input:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 2px var(--hl-soft)}.find button{border:0;border-radius:99px;min-height:3rem;padding:0 1.4rem;font-weight:650;font-size:1rem;background:var(--btn);color:var(--btn-ink)}
@media (max-width:559px){.frow{flex-direction:column}}
.decks{display:grid;gap:.75rem;grid-template-columns:1fr;margin:0 0 1.2rem}@media (min-width:760px){.decks{grid-template-columns:repeat(2,1fr)}}@media (min-width:1100px){.decks{grid-template-columns:repeat(3,1fr)}}
.deck{display:flex;flex-direction:column;gap:.55rem;border:1.5px solid var(--line2);border-radius:1.1rem;padding:1.1rem 1.2rem;background:var(--card);position:relative}.deck .to{color:inherit;text-decoration:none}.deck .to::after{content:'';position:absolute;inset:0;border-radius:1.1rem}.deck .to:focus-visible{outline:0}.deck .to:focus-visible::after{outline:2px solid var(--ink);outline-offset:2px}.deck .who{position:relative;padding:.7rem 0;margin:-.7rem 0}
.deck:hover{border-color:var(--ink)}.deck b{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;letter-spacing:-.01em;line-height:1.2;overflow-wrap:anywhere}
.subj{align-self:flex-start;border-radius:99px;padding:.2rem .7rem;background:var(--hl-soft);font-size:.8125rem;font-weight:650}
.tags{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .7rem}.trend{display:inline-flex;align-items:center;gap:.3rem;font-size:.8125rem;font-weight:600;color:var(--ink2)}.trend.new{border:1.5px solid var(--line2);border-radius:99px;padding:.1rem .6rem}.trend svg{width:1rem;height:1rem;fill:none;stroke:var(--accent);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.chk{position:relative;display:inline-grid;place-items:center;width:1.25rem;height:1.25rem;margin-left:-.15rem;padding:0;border:1.5px solid var(--line2);border-radius:50%;background:none;color:var(--ink2);font:600 .75rem/1 Fraunces,Georgia,serif;cursor:pointer}.chk::after{content:'';position:absolute;inset:-.75rem}.chk:hover{border-color:var(--ink);color:var(--ink)}.chk:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
#chk{margin:auto;width:min(21rem,calc(100% - 2.5rem));padding:0;border:1.5px solid var(--line2);border-radius:1.4rem;background:var(--card);color:var(--ink);overflow:hidden}#chk::backdrop{background:rgba(0,0,0,.45)}
.ctop{display:grid;justify-items:center;gap:.6rem;padding:1.5rem 1.25rem 1.2rem;background:var(--top);color:#161616}.ctop img{border-radius:50%}.ctop b{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.5rem;letter-spacing:-.01em;line-height:1.1}
#chk ul{list-style:none;margin:0;padding:1.2rem 1.25rem .4rem;display:grid;gap:.8rem}#chk li{display:flex;align-items:center;gap:.7rem;font-size:1rem;font-weight:500;line-height:1.35}#chk li svg{flex:none;width:1.5rem;height:1.5rem;padding:.3rem;border-radius:50%;background:var(--hl-soft);fill:none;stroke:var(--accent);stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}#chk .btn{display:flex;width:calc(100% - 2.5rem);margin:1rem 1.25rem 1.25rem}
.by{display:flex;align-items:center;gap:.5rem;font-size:.875rem;color:var(--ink2);margin-top:auto}.n{margin-left:auto;color:var(--muted);font-size:.8125rem}
.more{display:flex;justify-content:center;margin:0 0 1rem}
.note{background:var(--soft);border-radius:1rem;padding:.8rem 1rem;font-size:.875rem;margin:0 0 1rem}
.empty{color:var(--ink2);margin:.6rem 0 1rem}.empty a,.fine a{font-weight:600}
.btns{display:flex;flex-wrap:wrap;gap:.6rem;margin:1rem 0 .6rem}.btns form{margin:0}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:2.75rem;padding:0 1.35rem;border-radius:99px;font-weight:650;text-decoration:none;border:2px solid var(--btn);font-size:1rem;cursor:pointer;font-family:inherit}
.btn.dark{background:var(--btn);color:var(--btn-ink)}.btn.light{background:var(--card);color:var(--ink)}.btn:hover{transform:translateY(-1px)}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .9rem;font-size:.875rem;color:var(--ink2);margin:0 0 .4rem}.meta .subj{align-self:auto}.meta .by{margin:0 0 0 auto}
@media (max-width:559px){.meta .by{margin-left:0;flex-basis:100%}}
.list{display:grid;margin:1.2rem 0 1rem;padding:0;list-style:none}.list li{display:grid;grid-template-columns:1fr 1.6fr;gap:1rem;border-bottom:1px solid var(--line);padding:.7rem 0;font-size:1rem;overflow-wrap:anywhere}
.list li b{font-weight:650}.list li span{color:var(--ink2)}
.report{font-size:.875rem;color:var(--muted);margin:1.2rem 0 0}.report button{background:none;border:0;padding:0;color:var(--muted);text-decoration:underline;font:inherit;cursor:pointer}`;

// The small "i" beside "published by Cramdeck" on a deck's own page, never on the tiles (Ethan, 2026-12-22), and what it
// opens. A popover needs no script.
const EYE = '<button class="chk" type="button" popovertarget="chk" aria-label="how cramdeck checks its cards">i</button>';
const TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg>';
const CHECKED = `<div id="chk" popover aria-labelledby="chkH"><div class="ctop"><img src="/img/study-icon.png" alt="" width="56" height="56"><b id="chkH">made by cramdeck</b></div>
<ul><li>${TICK}checked against trusted sources</li><li>${TICK}every card checked twice</li><li>${TICK}new decks every week</li></ul><button class="btn dark" type="button" popovertarget="chk" popovertargetaction="hide">got it</button></div>`;
const RISE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 11.5l4-4 3 3 6-6M10 4.5h4.5V9"/></svg>';
const trendTag = (t) => t ? `<span class="trend${t === 'new' ? ' new' : ''}">${t.startsWith('trending') ? RISE : ''}${esc(t)}</span>` : '';

const count = (r) => `<span class="n">${r.n} cards${r.saves ? ` · saved ${r.saves}×` : ''}</span>`;
// The title's link covers the tile, so a tap anywhere opens the deck, except on a username, which opens their page. by:
// false leaves out who made it, on their own page (src/person.js).
export const tile = (r, t, by = true) => `<article class="deck"><b><a class="to" href="/community/${esc(r.id)}">${esc(r.title)}</a></b><span class="tags">${r.subject ? `<span class="subj">${esc(r.subject)}</span>` : ''}${trendTag(t)}${by ? '' : count(r)}</span>${by ? `
<div class="by">${pfp(r.author, r.pic)}<span>${nameLink(r.author)}</span>${count(r)}</div>` : ''}</article>`;

// A /community link keeping the search, subject and sort (defaults left out).
const link = ({ q = '', s = '', sort = 'saved', n = 0 }) => {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (s) p.set('s', s);
  if (sort === 'new') p.set('sort', 'new');
  if (n > 30) p.set('n', String(n));
  const t = p.toString().replace(/\+/g, '%20');
  return `/community${t ? `?${t}` : ''}`;
};

export function communityHtml({ rows = [], q = '', s = '', sort = 'saved', subjects = [], more = false, limit = 30, signed = false, me = null, reported = false, origin = '', trend = {} }) {
  const cur = { q, s, sort };
  const chip = (href, label, on, count) => `<a class="chip" href="${esc(href)}"${on ? ' aria-current="true"' : ''}>${label}${count ? `<small>${count}</small>` : ''}</a>`;
  const subs = !s || subjects.some((x) => x.s === s) ? subjects : [{ s, n: 0 }, ...subjects];
  const empty = q || s
    ? `<p class="empty">nothing matches "${esc([q, s].filter(Boolean).join(' · '))}" yet. publish one of yours from your set page, or <a href="${link({})}">see everything</a>.</p>`
    : `<div class="empty-s">${MASCOT}<h3>no decks published yet</h3><p>publish one of yours from your set page and it shows up here.</p><a class="btn dark" href="${signed ? '/study' : '/dimpyonboarding'}">${signed ? 'go to my sets' : 'sign in'}</a></div>`;
  return page({ title: 'cramdeck community', index: origin && `${origin}/community`, desc: 'Free flashcard decks for college classes. Search a class or topic, study any deck, or save a copy.', signed, me, active: 'community', h1: 'community', sub: 'free decks for college classes. study any, or save a copy.', body: `
<form class="find" method="get" action="/community" role="search"><div class="frow"><input type="search" name="q" value="${esc(q)}" placeholder="search a class, a topic, a term" aria-label="search decks" maxlength="60"><button>search</button></div>
<details class="filt"><summary class="chip">filters${(s ? 1 : 0) + (sort === 'new' ? 1 : 0) ? ` <small>${(s ? 1 : 0) + (sort === 'new' ? 1 : 0)}</small>` : ''}</summary><div class="fpanel">
<label class="fl" for="fs">class or subject</label><select id="fs" name="s"><option value="">all of them</option>${subs.map((x) => `<option value="${esc(x.s)}"${x.s === s ? ' selected' : ''}>${esc(x.s)}${x.n ? ` (${x.n})` : ''}</option>`).join('')}</select>
<span class="fl">sort by</span><div class="fsort"><label><input type="radio" name="sort" value="saved"${sort !== 'new' ? ' checked' : ''}><span>most saved</span></label><label><input type="radio" name="sort" value="new"${sort === 'new' ? ' checked' : ''}><span>newest</span></label></div>
<button class="b1 sm">show decks</button></div></details></form>
${s || sort === 'new' ? `<div class="active" aria-label="filters on">${s ? chip(link({ q, sort }), `${esc(s)} ×`, true) : ''}${sort === 'new' ? chip(link({ q, s }), 'newest ×', true) : ''}</div>` : ''}
${reported ? '<p class="note">thanks. we got your report and will look at that deck.</p>' : ''}
${rows.length ? `<div class="decks">${rows.map((r) => tile(r, trend[r.id])).join('\n')}</div>${more ? `<p class="more"><a class="btn light" href="${esc(link({ ...cur, n: limit + 30 }))}">load more</a></p>` : ''}` : empty}` });
}

// The deck's first card, on top of its page. The checkbox lets touches through so long text can scroll inside the card, and
// the side facing away is hidden so the keyboard skips it.
const DECK_CSS = `${FLIP_CSS}
.fcard{margin:.9rem 0 0}.fcard input{pointer-events:none}.face{grid-template:minmax(0,1fr)/minmax(0,1fr);padding:2.5rem 1.2rem;transition:visibility .45s}
.ft{max-height:100%;max-width:100%;overflow-y:auto;overflow-wrap:anywhere;white-space:pre-line;line-height:1.25;scrollbar-width:thin}.face.b .ft{line-height:1.45}.ft.long{font-size:1.125rem;letter-spacing:0}.face.b .ft.long{font-size:1rem}
.face.b,.fcard input:checked~.flip .face:not(.b){visibility:hidden}.fcard input:checked~.flip .face.b{visibility:visible}
@media (min-width:860px){.fcard{height:16rem}.face{font-size:2rem}.face.b{font-size:1.25rem}}`;
const side = (text, html, b, n) => `<div class="face${b}"><small>card 1 of ${n}</small><div class="ft${text.length > 80 ? ' long' : ''}">${html}</div><em>tap to flip</em></div>`;

export function deckHtml(d, { signed = false, me = null, origin = '', trend = '' } = {}) {
  const show = d.cards.slice(0, 25), id = esc(d.id), title = plainMath(d.title), left = { tex: 4000 }, top = d.cards[0];
  const front = cardHtml(top.front, left), back = cardHtml(top.back, left);
  return withKatex(page({ title: `${title} flashcards · cramdeck`, index: origin && `${origin}/community/${d.id}`, desc: `${d.n} free flashcards: ${d.cards.slice(0, 4).map((c) => plainMath(c.front)).join(', ')}`.slice(0, 160), og: { title, desc: deckLine(d.n) }, signed, me, active: 'community', back: { href: '/community', label: 'community' }, h1: esc(title), w: 'w-study', css: DECK_CSS, body: `
<div class="meta">${d.subject ? `<span class="subj">${esc(d.subject)}</span>` : ''}<span>${d.n} cards${d.saves ? ` · saved ${d.saves}×` : ''}</span>${trendTag(trend)}<div class="by">${pfp(d.author, d.pic)}<span>published by ${nameLink(d.author)}</span>${d.checked ? EYE : ''}</div></div>${d.checked ? CHECKED : ''}
<label class="fcard"><input type="checkbox" aria-label="flip the card"><div class="flip">${side(top.front, front, '', d.n)}${side(top.back, back, ' b', d.n)}</div></label>
<div class="btns"><a class="btn dark" href="/community/study.${id}?m=flashcards">study it</a>
${signed ? `<form method="post" action="/community/${id}/save"><button class="btn light">save to my sets</button></form>` : `<form method="post" action="/community/${id}/save"><button class="btn light">sign up free to save it</button></form>`}</div>
${signed ? '' : `<p class="fine" style="margin-top:0">free, no account needed.</p>`}
<ul class="list">${show.map((c) => `<li><b>${cardHtml(c.front, left)}</b><span>${cardHtml(c.back, left)}</span></li>`).join('')}</ul>
${d.cards.length > show.length ? `<p class="empty">and ${d.cards.length - show.length} more. open it to study them all.</p>` : ''}
${signed ? `<form class="report" method="post" action="/community/${id}/report">copied from somewhere, or breaks the rules? <button>report this deck</button></form>` : ''}` }));
}
