// The help pages people find through search: /guides lists them, /guides/<slug> is one. No script on any of them.
// Each answers its question for someone who never uses Cramdeck. The steps come from the help pages in `sources`. When
// they are checked again, change `checked` on that guide.
import { page } from './community.js';
import { esc } from './frame.js';

const QUIZLET = ['quizlet: exporting your sets', 'https://help.quizlet.com/hc/en-us/articles/360034345672-Exporting-your-sets'];
const KNOWT = ['knowt: exporting your flashcards', 'https://help.knowt.com/en/articles/10714472-how-can-i-export-my-flashcards'];
const KNOWT_PLAN = 'https://intercom.help/knowt/en/articles/10298079-how-to-import-flashcards-from-quizlet-to-knowt';
const ANKI = ['anki manual: text files', 'https://docs.ankiweb.net/importing/text-files.html'];
const ANKIDROID = ['ankidroid manual', 'https://docs.ankidroid.org/'];

const out = (href, label) => `<a href="${esc(href)}" rel="noopener">${label}</a>`;
// Export is missing: the same answer on both Quizlet pages.
const NO_EXPORT = `<ul><li><b>you are in the app.</b> export is only on the website. use a computer.</li>
<li><b>you did not make the set.</b> only the person who made it can export it, and quizlet says a copy you saved does not count. ask them to export it and send you the text.</li>
<li><b>you made it and export is still missing.</b> ${out(KNOWT_PLAN, "knowt's help page")} says quizlet now wants a paid plan for this. we did not see that in quizlet's own help and could not confirm it. ask quizlet support before you pay for anything.</li></ul>`;
// Anki's import window, top to bottom, as in version 26.11.
const ankiWindow = (sep) => `<li>open anki on the computer. press <b>file</b>, then <b>import</b>, and pick your file.</li>
<li>under <b>file</b>, set <b>field separator</b> to <b>${sep}</b> if anki guessed something else. the preview should show fronts in one column and backs in the next. leave <b>allow html in fields</b> off.</li>
<li>under <b>import options</b>, set <b>note type</b> to <b>basic</b> and pick your <b>deck</b>. want to be asked both ways? pick <b>basic (and reversed card)</b>.</li>
<li>under <b>field mapping</b>, check that front takes the first column and back takes the second.</li>
<li>press <b>import</b>.</li>`;
const ANKI_WRONG = `<li><b>a card did not show up as new.</b> its front matches a card you already have. with <b>existing notes</b> on <b>update</b>, anki changes the old card. pick <b>duplicate</b> to keep both.</li>
<li><b>accents or symbols look broken.</b> the file was not saved as utf-8. save it again with that encoding.</li>
<li><b>you are on a phone.</b> ankidroid cannot open text files. import on a computer, then sync the computer and the phone with a free ankiweb account.</li>`;

export const GUIDES = [
  { slug: 'export-quizlet-set', title: 'how to export a quizlet set', checked: 'December 2026', sources: [QUIZLET],
    desc: 'Export a Quizlet set you made as plain text: the steps, which separators to pick, what gets left out, and what to do if Export is missing.',
    sub: 'copy your cards out as plain text, ready to paste somewhere else.',
    body: `<p>on quizlet's website, open a set you made, press the <b>more</b> menu (three dots), then <b>export</b>, then <b>copy text</b>. it does not work in the app, or for a set someone else made.</p>
<h2>steps</h2><ol><li>on a computer, sign in at quizlet.com and open the set from your library.</li>
<li>press the <b>more</b> menu (three dots), then <b>export</b>.</li>
<li>between term and definition, pick <b>tab</b>. between rows, pick <b>new line</b>.</li>
<li>press <b>copy text</b>.</li>
<li>paste it where you want it. to keep a copy, paste it into a plain text file and save it.</li></ol>
<h2>which separators to pick</h2><p>tab and new line are the safe pair. they give one card a line, which anki and most flashcard apps read, and they paste into a spreadsheet as two columns. avoid comma: many definitions have commas in them.</p>
<p>if a definition has its own line breaks, each break will look like a new card. join those lines back together after you paste.</p>
<h2>what gets left out</h2><p>the export is only text. pictures are not in it, and neither is audio. if one side of a card was only a picture, expect that side to be empty.</p>
<h2>if you can't see export</h2>${NO_EXPORT}`,
    ours: `<p>cramdeck is our free flashcard site. <a href="/new?paste=1">paste the text into a new set</a> and you can study it right away, no sign-up to start. without an account the set stays in that browser. a set holds up to 300 cards.</p>`,
    next: 'quizlet-to-anki' },
  { slug: 'quizlet-to-anki', title: 'how to move a quizlet set to anki', checked: 'December 2026', sources: [QUIZLET, ANKI, ANKIDROID],
    desc: 'Move a Quizlet set you made into Anki without an add-on: export with tab and new line, save a text file, and what to press in the import window.',
    sub: 'no add-on needed. you need a computer and a set you made.',
    body: `<p>export the set from quizlet's website with <b>tab</b> and <b>new line</b>, save the text as a .txt file, then open that file in anki with <b>file</b>, <b>import</b>.</p>
<h2>1. get the text out of quizlet</h2><ol><li>on a computer, sign in at quizlet.com and open the set.</li>
<li>press the <b>more</b> menu (three dots), then <b>export</b>.</li>
<li>between term and definition, pick <b>tab</b>. between rows, pick <b>new line</b>. then press <b>copy text</b>.</li></ol>
<h2>2. save it as a text file</h2><ol><li>on windows, open notepad. on a mac, open textedit and press <b>format</b>, then <b>make plain text</b>.</li>
<li>paste. you should see one card a line. if a definition runs onto a second line, join it back up, or anki will read it as another card.</li>
<li>save it as a .txt file. if you are asked for an encoding, pick <b>utf-8</b>.</li></ol>
<h2>3. import it into anki</h2><ol>${ankiWindow('tab')}</ol>
<h2>what does not come along</h2><p>pictures, audio and your quizlet progress. the export is only text, so anki starts every card as new. you can add pictures back to a card in anki by hand.</p>
<h2>if you can't see export</h2>${NO_EXPORT}
<h2>if the import looks wrong</h2><ul>${ANKI_WRONG}</ul>`,
    ours: `<p>if anki is more setup than you want this week, cramdeck is our free flashcard site. <a href="/new?paste=1">paste the same export into a new set</a> and study it right away, no sign-up to start. a set holds up to 300 cards, and it can be downloaded for anki later.</p>`,
    next: 'knowt-to-anki' },
  { slug: 'knowt-to-anki', title: 'how to move a knowt set to anki', checked: 'December 2026', sources: [KNOWT, ANKI, ANKIDROID],
    desc: 'Knowt exports flashcards as a PDF, which Anki cannot import. How to get the text out, put it in two columns, and import it into Anki.',
    sub: 'knowt only gives you a pdf, so there is a step in the middle.',
    body: `<p>there is no direct way that we could find. knowt's help page only offers a <b>pdf</b>, and anki cannot import a pdf. so you copy the text out of the pdf, put it in a two column spreadsheet, and import that.</p>
<p>did the set start out on quizlet, and did you make it there? <a href="/guides/quizlet-to-anki">export it from quizlet instead</a>. it is much less work.</p>
<h2>1. get the pdf from knowt</h2><ol><li>on a computer, open knowt and go to <b>materials</b>.</li>
<li>press the three dots on the set, then <b>export as pdf</b>.</li>
<li>for destination, pick <b>save as pdf</b>, then press <b>save</b>.</li></ol>
<h2>2. put the cards in two columns</h2><ol><li>open the pdf, select all the text and copy it.</li>
<li>paste it into a blank google sheet or excel file.</li>
<li>tidy it until every card is one row: front in column a, back in column b, no title row. how messy it is depends on the set and on your pdf reader. this is the slow part.</li>
<li>save it as a csv. in google sheets, press <b>file</b>, <b>download</b>, then <b>comma separated values</b>. in excel, save as <b>csv utf-8</b>.</li></ol>
<h2>3. import it into anki</h2><ol>${ankiWindow('comma')}</ol>
<h2>what does not come along</h2><p>pictures, audio and your knowt progress. pictures may show in the pdf, but copying the text leaves them behind, and one person on ${out('https://forums.ankiweb.net/t/how-to-transfer-knowt-flashcards-to-anki/71636', "anki's forum")} found some missing from the pdf too. add the ones you need by hand.</p>
<h2>if the import looks wrong</h2><ul>${ANKI_WRONG}</ul>`,
    ours: `<p>cramdeck is our free flashcard site, and it can try the middle step for you. <a href="/new?upload=1">add the pdf to a new set</a>, no sign-up to start. your browser reads the file and guesses the cards, so check them and fix what it got wrong. we have not tried it with a knowt pdf yet. then study them there, or press <b>download for anki</b> on the set and import that file with <b>tab</b> as the separator. a set holds up to 300 cards.</p>`,
    next: 'export-quizlet-set' },
];

const CSS = `.doc{line-height:1.55;color:var(--ink2)}.doc h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem;line-height:1.25;color:var(--ink);margin:1.8rem 0 .6rem}.doc p{margin:0 0 .8rem}.doc>p:first-child{font-size:1.125rem;color:var(--ink)}.doc ol,.doc ul{padding-left:1.4rem;margin:0 0 .8rem}.doc li{margin:0 0 .5rem}.doc b{color:var(--ink)}.doc a{color:var(--ink);font-weight:600}.doc .src{font-size:.875rem;color:var(--muted);border-top:1px solid var(--line);margin:1.8rem 0 0;padding-top:1rem}
.gl{display:grid;gap:.75rem}.gl .deck span{color:var(--ink2);line-height:1.45}`;
const frame = (o) => page({ w: 'w-read', tabbed: false, css: CSS, ...o });

export function guidesHtml({ origin, signed = false, me = null }) {
  return frame({ title: 'flashcard guides · cramdeck', signed, me, index: `${origin}/guides`, desc: 'Short guides to getting your flashcards out of Quizlet and Knowt and into Anki.', h1: 'guides', sub: 'getting your flashcards from one app to another.',
    body: `<div class="gl">${GUIDES.map((g) => `<a class="deck" href="/guides/${g.slug}"><b>${esc(g.title)}</b><span>${esc(g.sub)}</span></a>`).join('\n')}</div>` });
}

// One guide, or null for a slug that is not one.
export function guideHtml(slug, { origin, signed = false, me = null }) {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) return null;
  const next = GUIDES.find((x) => x.slug === g.next);
  return frame({ title: g.title, signed, me, index: `${origin}/guides/${g.slug}`, desc: g.desc, back: { href: '/guides', label: 'guides' }, h1: esc(g.title), sub: esc(g.sub),
    body: `<div class="doc">${g.body}
<h2>or study it on cramdeck</h2>${g.ours}
<h2>next guide</h2><p><a href="/guides/${next.slug}">${esc(next.title)}</a></p>
<p class="src">checked ${g.checked} from the help pages, not from inside an account, so a button may have moved. sources: ${g.sources.map(([label, href]) => out(href, esc(label))).join(', ')}. cramdeck is not connected to any of them.</p></div>` });
}
