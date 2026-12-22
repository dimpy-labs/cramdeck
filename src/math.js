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
  if (!/\$[^$]+\$|\\\(.+?\\\)/.test(s) || /\$\d[^$\n]*\s\$\d/.test(s)) return null; // "$5 and $10" is two prices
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

// A card's text as safe HTML for a public page, formulas drawn. Anyone can publish a deck, so a formula that is broken,
// very long or defines macros (one can take seconds to draw) stays as typed, and left.tex caps what one page draws:
// pass the same left for every card on a page. "$5 and $10" is two prices, not a formula.
const PRICES = /\$\d[^$\n]*\s\$\d/;
const MACROS = /\\(?:[egx]?def|let|futurelet|global|long|(?:re)?newcommand|providecommand)(?![a-zA-Z])/;
// max is the longest formula drawn.
const guarded = (left, max, extra = {}) => ({ renderToString(tex, o) {
  const cost = tex.length + 10;
  if (tex.length > max || cost > left.tex || MACROS.test(tex)) throw new Error('left as typed');
  left.tex -= cost;
  return katex.renderToString(tex, { ...o, ...extra });
} });
export function cardHtml(text, left = { tex: 1000 }) {
  const s = String(text || '');
  if (PRICES.test(s)) return esc(s);
  return renderMath(guarded(left, 300, { throwOnError: true }), esc, s) ?? esc(s);
}

// The same text with its formulas in plain characters, for a page title or description: $x^2$ is x², $\ce{H2O}$ is H2O.
const SIGNS = Object.fromEntries('alpha α,beta β,gamma γ,delta δ,epsilon ε,varepsilon ε,zeta ζ,eta η,theta θ,kappa κ,lambda λ,mu μ,nu ν,xi ξ,pi π,rho ρ,sigma σ,tau τ,phi φ,varphi φ,chi χ,psi ψ,omega ω,Gamma Γ,Delta Δ,Theta Θ,Lambda Λ,Pi Π,Sigma Σ,Phi Φ,Psi Ψ,Omega Ω,times ×,cdot ·,div ÷,pm ±,le ≤,leq ≤,ge ≥,geq ≥,ne ≠,neq ≠,approx ≈,equiv ≡,to →,rightarrow →,leftarrow ←,Rightarrow ⇒,rightleftharpoons ⇌,infty ∞,sum ∑,prod ∏,int ∫,partial ∂,nabla ∇,circ °,degree °,in ∈,cup ∪,cap ∩,forall ∀,exists ∃,sqrt √,ldots ...,cdots ...,dots ...'.split(',').map((x) => x.split(' ')));
const small = (digits, from) => [...digits].map((c) => from[c]).join('');
function plainTex(tex) {
  const group = (t) => /^[√\w]*$|^\\[a-zA-Z]+$/.test(t) ? t : `(${t})`;
  let s = tex.replace(/\\(?:left|right)(?![a-zA-Z])\.?/g, '').replace(/\\(?:begin|end)\{[^{}]*\}/g, ' ').replace(/\\(?:ce|pu|text|mathrm|mathbf|mathit|mathbb|mathcal|operatorname)\{([^{}]*)\}/g, '$1');
  for (let i = 0; i < 4; i++) s = s.replace(/\\sqrt\{([^{}]*)\}/g, (_, a) => `√${group(a)}`).replace(/([\^_])\{([^{}]*)\}/g, (_, k, a) => k + group(a)).replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => `${group(a)}/${group(b)}`);
  return s.replace(/\\([a-zA-Z]+)/g, (_, k) => Object.hasOwn(SIGNS, k) ? SIGNS[k] : k).replace(/\\[\\,;:! ]|[&~]/g, ' ').replace(/[\\{}$]/g, '').replace(/<=>/g, '⇌').replace(/->/g, '→').replace(/\^°/g, '°')
    .replace(/\^(\d+)(?!\w)/g, (_, n) => small(n, '⁰¹²³⁴⁵⁶⁷⁸⁹')).replace(/_(\d+)(?!\w)/g, (_, n) => small(n, '₀₁₂₃₄₅₆₇₈₉')).replace(/\s+/g, ' ').trim();
}
export function plainMath(text) {
  const s = String(text || '');
  return PRICES.test(s) ? s : s.replace(/\$\$([^$]+)\$\$|\$([^$\n]+?)\$|\\\((.+?)\\\)/g, (_, a, b, c) => plainTex(a ?? b ?? c));
}

// The deck as the page gets it: each card with math also carries its HTML (fh, bh). Plain cards are unchanged.
export function withMath(deck) {
  let any = false;
  const careful = guarded({ tex: 30000 }, 600), cards = deck.cards.map((c) => {
    const fh = renderMath(careful, esc, c.front), bh = renderMath(careful, esc, c.back);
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
