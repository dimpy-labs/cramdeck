// The Cramdeck community pages (src/library.js has the data): search the published decks, open one, study it, save a
// copy, or report it. No script on either page. The community and its decks are listed by search engines (Ethan,
// 2026-12-15: "make sure cramdeck is fully being indexed by google").
// page() is the shared shell for the community, crews and legal pages (the frame in src/frame.js).
import { PAGE_CSS, CRAM_CSS, MASCOT_CSS, MASCOT } from './cards.js';
import { esc, pfp, PFP_CSS, FOOT_CSS, foot, FRAME_CSS, band, tabs } from './frame.js';

export const COMMUNITY_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };

// Pages search engines may list: the community and its decks, /connect, /privacy and /terms.
export const INDEXED_HEADERS = Object.fromEntries(Object.entries(COMMUNITY_HEADERS).filter(([k]) => k !== 'x-robots-tag'));

export { pfp, PFP_CSS, MASCOT };

// h1 and sub are raw HTML (escape them), back is { href, label }, w is the width class, tabbed false leaves the phone
// tab bar out (legal pages). The band's "you" chip says "you": these pages do not know the name.
export const page = ({ title, signed = false, me = null, active = '', back = null, h1 = '', sub = '', body = '', w = 'w-app', css = '', tabbed = signed, index = '', desc = '' }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)">${index ? `<link rel="canonical" href="${esc(index)}"><meta property="og:title" content="${esc(title)}"><meta property="og:site_name" content="Cramdeck"><meta property="og:url" content="${esc(index)}">` : '<meta name="robots" content="noindex">'}${desc ? `<meta name="description" content="${esc(desc)}"><meta property="og:description" content="${esc(desc)}">` : ''}<link rel="icon" type="image/png" href="/img/study-icon.png">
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
.deck{display:flex;flex-direction:column;gap:.55rem;border:1.5px solid var(--line2);border-radius:1.1rem;padding:1.1rem 1.2rem;background:var(--card);color:inherit;text-decoration:none}
.deck:hover{border-color:var(--ink)}.deck b{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.25rem;letter-spacing:-.01em;line-height:1.2;overflow-wrap:anywhere}
.subj{align-self:flex-start;border-radius:99px;padding:.2rem .7rem;background:var(--hl-soft);font-size:.8125rem;font-weight:650}
.by{display:flex;align-items:center;gap:.5rem;font-size:.875rem;color:var(--ink2);margin-top:auto}.by span.n{margin-left:auto;color:var(--muted);font-size:.8125rem}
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

const card = (r) => `<a class="deck" href="/community/${esc(r.id)}"><b>${esc(r.title)}</b>${r.subject ? `<span class="subj">${esc(r.subject)}</span>` : ''}
<div class="by">${pfp(r.author, r.pic)}<span>${esc(r.author)}</span><span class="n">${r.n} cards${r.saves ? ` · saved ${r.saves}×` : ''}</span></div></a>`;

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

export function communityHtml({ rows = [], q = '', s = '', sort = 'saved', subjects = [], more = false, limit = 30, signed = false, me = null, reported = false, origin = '' }) {
  const cur = { q, s, sort };
  const chip = (href, label, on, count) => `<a class="chip" href="${esc(href)}"${on ? ' aria-current="true"' : ''}>${label}${count ? `<small>${count}</small>` : ''}</a>`;
  const subs = !s || subjects.some((x) => x.s === s) ? subjects : [{ s, n: 0 }, ...subjects];
  const empty = q || s
    ? `<p class="empty">nothing matches "${esc([q, s].filter(Boolean).join(' · '))}" yet. publish one of yours from your set page, or <a href="${link({})}">see everything</a>.</p>`
    : `<div class="empty-s">${MASCOT}<h3>no decks published yet</h3><p>publish one of yours from your set page and it shows up here.</p><a class="btn dark" href="${signed ? '/study' : '/dimpyonboarding'}">${signed ? 'go to my sets' : 'sign in'}</a></div>`;
  return page({ title: 'cramdeck community', index: origin && `${origin}/community`, desc: 'Free flashcard decks made by students. Search a class or topic, study any deck, or save a copy.', signed, me, active: 'community', h1: 'community', sub: 'decks other students published. study any, or save a copy.', body: `
<form class="find" method="get" action="/community" role="search"><div class="frow"><input type="search" name="q" value="${esc(q)}" placeholder="search a class, a topic, a term" aria-label="search decks" maxlength="60"><button>search</button></div>
<details class="filt"><summary class="chip">filters${(s ? 1 : 0) + (sort === 'new' ? 1 : 0) ? ` <small>${(s ? 1 : 0) + (sort === 'new' ? 1 : 0)}</small>` : ''}</summary><div class="fpanel">
<label class="fl" for="fs">class or subject</label><select id="fs" name="s"><option value="">all of them</option>${subs.map((x) => `<option value="${esc(x.s)}"${x.s === s ? ' selected' : ''}>${esc(x.s)}${x.n ? ` (${x.n})` : ''}</option>`).join('')}</select>
<span class="fl">sort by</span><div class="fsort"><label><input type="radio" name="sort" value="saved"${sort !== 'new' ? ' checked' : ''}><span>most saved</span></label><label><input type="radio" name="sort" value="new"${sort === 'new' ? ' checked' : ''}><span>newest</span></label></div>
<button class="b1 sm">show decks</button></div></details></form>
${s || sort === 'new' ? `<div class="active" aria-label="filters on">${s ? chip(link({ q, sort }), `${esc(s)} ×`, true) : ''}${sort === 'new' ? chip(link({ q, s }), 'newest ×', true) : ''}</div>` : ''}
${reported ? '<p class="note">thanks. we got your report and will look at that deck.</p>' : ''}
${rows.length ? `<div class="decks">${rows.map(card).join('\n')}</div>${more ? `<p class="more"><a class="btn light" href="${esc(link({ ...cur, n: limit + 30 }))}">load more</a></p>` : ''}` : empty}` });
}

export function deckHtml(d, { signed = false, me = null, origin = '' } = {}) {
  const show = d.cards.slice(0, 25), id = esc(d.id);
  return page({ title: `${d.title} flashcards · cramdeck`, index: origin && `${origin}/community/${d.id}`, desc: `${d.n} free flashcards: ${d.cards.slice(0, 4).map((c) => c.front).join(', ')}`.slice(0, 160), signed, me, active: 'community', back: { href: '/community', label: 'community' }, h1: esc(d.title), w: 'w-study', body: `
<div class="meta">${d.subject ? `<span class="subj">${esc(d.subject)}</span>` : ''}<span>${d.n} cards${d.saves ? ` · saved ${d.saves}×` : ''}</span><div class="by">${pfp(d.author, d.pic)}<span>published by ${esc(d.author)}</span></div></div>
<div class="btns"><a class="btn dark" href="/community/study.${id}">study it</a>
${signed ? `<form method="post" action="/community/${id}/save"><button class="btn light">save to my sets</button></form>` : `<form method="post" action="/community/${id}/save"><button class="btn light">sign up free to save it</button></form>`}</div>
${signed ? '' : `<p class="fine" style="margin-top:0">or <a href="/community/study.${id}">study it without an account</a>.</p>`}
<ul class="list">${show.map((c) => `<li><b>${esc(c.front)}</b><span>${esc(c.back)}</span></li>`).join('')}</ul>
${d.cards.length > show.length ? `<p class="empty">and ${d.cards.length - show.length} more. open it to study them all.</p>` : ''}
${signed ? `<form class="report" method="post" action="/community/${id}/report">copied from somewhere, or breaks the rules? <button>report this deck</button></form>` : ''}` });
}
