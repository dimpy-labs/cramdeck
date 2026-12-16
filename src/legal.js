// Cramdeck's privacy policy and terms at /privacy and /terms, in the community pages' look.
// The text comes from legal/Active and is copied into src/legaltext.js by `npm run legal`.
// Blanks still to fill, like [MAILING ADDRESS], are highlighted so nobody misses them.
import { PRIVACY, TERMS } from './legaltext.js';
import { page } from './community.js';
import { esc } from './frame.js';
import { hmac, sameText } from './crypto.js';

// The mailing address is one click away, not in the page (Ethan, 2026-11-24: "find a way to hide my address or mailing
// address on the privacy/tos pages but still shown"): a link to /address, which reads it from the MAILING_ADDRESS
// secret, so it is in neither the page text, the repo, nor search results (robots.txt and noindex keep it out).
const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[MAILING ADDRESS\]/g, '<a href="/address" rel="nofollow">mailing address</a>').replace(/\[([A-Z][A-Z ]+)\]/g, '<mark>[$1]</mark>');
const cells = (l) => l.trim().slice(1, -1).split('|').map((c) => inline(c.trim()));

// Only the markdown the drafts use: headings, paragraphs, **bold**, "- " lists and tables.
export function mdHtml(md) {
  return md.trim().split(/\n{2,}/).map((b) => {
    const lines = b.split('\n');
    const h = /^(#{1,3}) (.*)$/s.exec(b);
    if (h) return `<h${h[1].length}>${inline(h[2].replace(/\n/g, ' '))}</h${h[1].length}>`;
    if (lines.every((l) => l.trim().startsWith('|'))) {
      const [head, , ...rows] = lines.map(cells);
      return `<div class="tbl"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    if (lines[0].startsWith('- ')) return `<ul>${b.split(/\n(?=- )/).map((i) => `<li>${inline(i.slice(2).replace(/\n\s*/g, ' '))}</li>`).join('')}</ul>`;
    // ponytail: a block of short lines (the contact address) keeps its line breaks; prose wraps at ~118 characters.
    return `<p>${lines.every((l) => l.length < 60) ? lines.map(inline).join('<br>') : inline(lines.join(' '))}</p>`;
  }).join('\n');
}

const CSS = `.legal{line-height:1.55;color:var(--ink2);font-size:1rem}.legal h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem;letter-spacing:-.01em;color:var(--ink);margin:2rem 0 .6rem;scroll-margin-top:1rem}.legal h2:first-child{margin-top:0}
.legal p,.legal ul{margin:0 0 .9rem}.legal ul{padding-left:1.2rem}.legal li{margin:0 0 .4rem}.legal b{color:var(--ink)}
.legal mark{background:var(--hl-soft);color:var(--ink);border-radius:.3rem;padding:0 .2rem}
.tbl{overflow-x:auto;margin:0 0 1rem}.legal table{border-collapse:collapse;width:100%;font-size:.875rem}.legal th,.legal td{text-align:left;vertical-align:top;padding:.55rem .6rem;border-bottom:1px solid var(--line)}
.legal th{color:var(--ink);font-weight:650;border-bottom:1.5px solid var(--line2)}.legal td:first-child{font-weight:600;color:var(--ink);min-width:7rem}
/* The contents list is quiet (Ethan, 2026-11-24: "this also look shit"): small muted links on a thin line, no numbers. */
.toc a{color:var(--muted);text-decoration:none}.toc a:hover{color:var(--ink)}.toc ol{margin:0;padding:0;list-style:none;display:grid}.toc li a{display:block;padding:.3rem 0 .3rem .85rem;border-left:1.5px solid var(--line);font-size:.8125rem;font-weight:500;line-height:1.35}.toc li a:hover{border-left-color:var(--ink)}
.tocd{border:1.5px solid var(--line2);border-radius:.8rem;background:var(--card);margin:0 0 1.4rem}.tocd summary{cursor:pointer;min-height:2.75rem;display:flex;align-items:center;padding:0 1rem;font-weight:650;font-size:.875rem;color:var(--ink)}.tocd ol{padding:0 1rem .6rem}
.side{display:none}
@media (min-width:1100px){.w-read{--w:58rem}.lg{display:grid;grid-template-columns:minmax(0,44rem) 12rem;gap:2.5rem;align-items:start}.side{display:block;position:sticky;top:1.5rem}.side b{display:block;font-size:.8125rem;color:var(--ink);margin:0 0 .5rem;font-weight:650}.tocd{display:none}}`;

export function legalHtml(which, signed, prof = null, origin = '') {
  const md = which === 'terms' ? TERMS : PRIVACY;
  const [, title, rest] = /^# (.*)\n+([\s\S]*)$/.exec(md);
  const [first, ...body] = rest.split(/\n{2,}/);
  const heads = [];
  const html = mdHtml(body.join('\n\n')).replace(/<h2>(.*?)<\/h2>/g, (m, t) => { heads.push(t); return `<h2 id="s${heads.length}">${t}</h2>`; });
  const toc = `<ol>${heads.map((t, n) => `<li><a href="#s${n + 1}">${t.replace(/^\d+\.\s*/, '').toLowerCase()}</a></li>`).join('')}</ol>`;
  return page({ title: title.toLowerCase(), index: origin && `${origin}/${which}`, signed, me: prof, active: '', tabbed: false, w: 'w-read', h1: esc(title.replace(/^Cramdeck /, '').toLowerCase()), sub: inline(first), css: CSS, body: `
<div class="lg"><div><details class="tocd toc"><summary>contents</summary>${toc}</details><div class="legal">
${html}
</div></div><aside class="side toc" aria-label="contents"><b>contents</b>${toc}</aside></div>` });
}

// /address (Ethan, 2026-11-24: "make it harder"): opening it shows only a button. Pressing it posts a form with a
// signed token from that page load, good from 2 seconds to 10 minutes after it, and only that answer carries the
// address (never cached, never indexed). Link-following crawlers and anything that skips the page get nothing.
// Until MAILING_ADDRESS is set, a card says to email Dimpy Labs for it (Ethan, 2026-12-15).
const ADDR_MIN = 2000, ADDR_MAX = 600000;
const addrSig = async (key, t) => (await hmac(key, `address:${t}`)).slice(0, 32);
export async function addressToken(key, now = Date.now()) { return { t: now, s: await addrSig(key, now) }; }
export async function addressOk(key, t, s, now = Date.now()) {
  const n = Number(t);
  return Number.isFinite(n) && now - n >= ADDR_MIN && now - n <= ADDR_MAX && typeof s === 'string' && sameText(s, await addrSig(key, n));
}
export function addressHtml({ addr = '', signed = false, token = null, show = false } = {}) {
  const lines = String(addr || '').split(/\s*(?:\n|\|)\s*/).filter(Boolean).map(esc).join('<br>');
  const body = !lines
    ? '<div class="empty-s"><h3>contact dimpy labs</h3><p>email us for our mailing address.</p><a class="b1" href="mailto:meetdimpy@outlook.com?subject=Cramdeck%20mailing%20address">meetdimpy@outlook.com</a></div>'
    : show
    ? `<p style="font-size:1.125rem;line-height:1.6">Sachdeva Ventures L.L.C. d/b/a Dimpy Labs<br>${lines}</p>`
    : `<form method="post" action="/address"><input type="hidden" name="t" value="${esc(token?.t)}"><input type="hidden" name="s" value="${esc(token?.s)}"><button class="b1">show the mailing address</button></form>`;
  return page({ title: 'mailing address · cramdeck', signed, tabbed: false, w: 'w-read', back: { href: '/privacy', label: 'privacy' }, h1: 'mailing address', body });
}
