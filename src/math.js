// Math and chemistry on flashcards (Ethan, 2026-11-19, "rest build it", images held for later): $x^2$, $$...$$ and
// \(...\) in a card become formatted math, and \ce{H2O} chemistry through mhchem. Rendered here in the Worker with
// KaTeX (MIT). Only a set kept in the browser is drawn by its page, with the same renderMath. trust stays off, so
// \href, \includegraphics and raw HTML never render. Its stylesheet and fonts are passed through /katex/ on this domain, so a student's phone talks only to Dimpy.
import katex from 'katex';
import 'katex/contrib/mhchem';

export const KATEX_VERSION = '0.19.1';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Text with math in it -> safe HTML (the text around the math escaped), or null when there is no math. Also printed
// into a page as text (src/cards.js), so it uses nothing from outside its arguments.
export function renderMath(katex, esc, text) {
  const MATH = /\$\$([^$]+)\$\$|\$([^$\n]+?)\$|\\\((.+?)\\\)/g, s = String(text || '');
  if (!/\$[^$]+\$|\\\(.+?\\\)/.test(s)) return null;
  let out = '', last = 0, found = false;
  for (const m of s.matchAll(MATH)) {
    const tex = m[1] ?? m[2] ?? m[3];
    let html;
    try { html = katex.renderToString(tex, { displayMode: m[1] != null, throwOnError: false, trust: false, strict: 'ignore', output: 'htmlAndMathml', maxSize: 20, maxExpand: 200 }); } catch { html = esc(m[0]); }
    out += esc(s.slice(last, m.index)) + html;
    last = m.index + m[0].length;
    found = true;
  }
  return found ? out + esc(s.slice(last)) : null;
}
export const mathHtml = (text) => renderMath(katex, esc, text);

// The deck as the page gets it: each card with math also carries its HTML (fh, bh). Plain cards are unchanged.
export function withMath(deck) {
  let any = false;
  const cards = deck.cards.map((c) => {
    const fh = mathHtml(c.front), bh = mathHtml(c.back);
    if (fh || bh) any = true;
    return { ...c, ...(fh ? { fh } : {}), ...(bh ? { bh } : {}) };
  });
  return { deck: { ...deck, cards }, math: any };
}

// /katex/katex.min.css and /katex/fonts/<name>, from the pinned release, cached for a week.
export async function katexAsset(path) {
  if (!/^(katex\.min\.css|fonts\/KaTeX_[A-Za-z0-9-]+\.woff2)$/.test(path)) return null;
  const r = await fetch(`https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/${path}`);
  if (!r.ok) return new Response('Not found', { status: 404 });
  return new Response(r.body, { headers: { 'content-type': path.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' } });
}
