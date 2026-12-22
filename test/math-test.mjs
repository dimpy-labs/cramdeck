import test from 'node:test';
import assert from 'node:assert/strict';
import { mathHtml, withMath, katexAsset, cardHtml, plainMath } from '../src/math.js';
import { deckHtml, deckHeaders } from '../src/community.js';

test('cardHtml: a stranger\'s formula is drawn, or stays as typed when it is broken, long or slow', () => {
  assert.equal(cardHtml('a <b> & c'), 'a &lt;b&gt; &amp; c');
  assert.equal(cardHtml('$5 and $10'), '$5 and $10');
  assert.equal(cardHtml(undefined), '');
  assert.match(cardHtml(String.raw`water is $\ce{H2O}$ <i>`), /^water is <span class="katex">.*<\/span> &lt;i&gt;$/);
  for (const bad of [String.raw`$\frac{1$`, String.raw`$\nope x$`, `$${'x'.repeat(301)}$`, String.raw`$\def\a{xx}\a$`, String.raw`$\newcommand{\a}{xx}\a$`]) assert.equal(cardHtml(bad), bad);
  assert.match(cardHtml(String.raw`$\nope$ then $x^2$`), /^\$\\nope\$ then <span class="katex">/);
  const left = { tex: 25 }; // one page's allowance, shared by its cards
  assert.match(cardHtml('$x^2$', left), /class="katex"/);
  assert.equal(cardHtml('$x^{20}$', left), '$x^{20}$');
});

test('plainMath: formulas read as text', () => {
  for (const [from, to] of [['plain', 'plain'], ['$5 and $10', '$5 and $10'], ['area $\\pi r^2$', 'area π r²'], ['$\\ce{H2O}$', 'H2O'], ['$\\ce{2H2 + O2 -> 2H2O}$', '2H2 + O2 → 2H2O'],
    ['\\(\\frac{a+b}{2}\\)', '(a+b)/2'], ['$$\\frac{\\sqrt{x}}{y_1}$$', '√x/y₁'], ['$90^\\circ$', '90°'], ['$e^{i\\pi}$', 'e^(iπ)'], ['$\\left(x\\right)$', '(x)'], ['$x^{10}$', 'x¹⁰']]) assert.equal(plainMath(from), to);
});

test('the public deck page draws formulas, and only then loads the KaTeX stylesheet', () => {
  const deck = (cards, title = 'Chem') => ({ id: 'a'.repeat(12), title, n: cards.length, author: 'Rae', cards });
  const html = deckHtml(deck([{ front: '$x^2$', back: '$\\ce{H2O}$ <img src=x>' }, { front: 'plain', back: 'text' }], 'All about $x^2$'), { origin: 'https://cramdeck.example' });
  assert.match(html, /<li><b><span class="katex">.*<\/b><span><span class="katex">.* &lt;img src=x&gt;<\/span><\/li><li><b>plain<\/b><span>text<\/span><\/li>/);
  assert.match(html, /<title>All about x² flashcards · cramdeck<\/title>/);
  assert.match(html, /<meta name="description" content="2 free flashcards: x², plain">/);
  assert.match(html, /<link rel="stylesheet" href="\/katex\/katex\.min\.css"><style>/);
  assert.match(deckHeaders(html)['content-security-policy'], /style-src 'self' 'unsafe-inline'; font-src 'self'/);
  const plain = deckHtml(deck([{ front: '<span class="katex">', back: '<link rel="stylesheet" href="/katex/katex.min.css">' }]));
  assert.doesNotMatch(plain, /<link rel="stylesheet"/);
  assert.match(deckHeaders(plain)['content-security-policy'], /style-src 'unsafe-inline'/);
});

test('math and chemistry render; the text around them is escaped; links and raw HTML never render', () => {
  assert.equal(mathHtml('no math here'), null);
  const h = mathHtml(String.raw`area <b>is</b> $\pi r^2$`);
  assert.match(h, /^area &lt;b&gt;is&lt;\/b&gt; <span class="katex">/);
  assert.match(mathHtml(String.raw`$\ce{H2O}$`), /class="katex"/);
  assert.doesNotMatch(mathHtml(String.raw`$\href{javascript:alert(1)}{x}$`), /<a[\s>]|href=/);
  assert.doesNotMatch(mathHtml(String.raw`$\htmlId{x}{y}$ <img src=x onerror=1>`), /<img/);
  const { deck, math } = withMath({ title: 't', cards: [{ front: 'a', back: '$x$' }, { front: 'b', back: 'c' }] });
  assert.equal(math, true);
  assert.ok(deck.cards[0].bh && !deck.cards[0].fh && !deck.cards[1].bh);
});

test('the study page draws formulas within a limit too, and leaves prices alone', () => {
  const one = (front) => withMath({ title: 't', cards: [{ front, back: 'b' }] });
  assert.equal(one('$x^2$').math, true);
  assert.equal(one('from $5 to $10').math, false);
  assert.doesNotMatch(one(String.raw`$\def\a{xx}\a$`).deck.cards[0].fh, /class="katex"/);
  const cards = Array.from({ length: 300 }, () => ({ front: `$${'x+'.repeat(200)}x$`, back: 'b' }));
  const drawn = withMath({ title: 't', cards }).deck.cards.filter((c) => /class="katex"/.test(c.fh)).length;
  assert.ok(drawn > 50 && drawn < 80);
});

test('only KaTeX\'s own stylesheet and fonts pass through', async () => {
  const asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); return new Response('x'); };
  assert.equal(await katexAsset('../../secret'), null);
  assert.equal(await katexAsset('fonts/evil.js'), null);
  const r = await katexAsset('fonts/KaTeX_Main-Regular.woff2');
  assert.equal(r.headers.get('content-type'), 'font/woff2');
  assert.deepEqual(asked, ['https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/fonts/KaTeX_Main-Regular.woff2']);
});
