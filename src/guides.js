// The help pages people find through search: /guides lists them, /guides/<slug> is one. Only a guide with a `tool`
// (src/guidetools.js) runs a script. Each answers its question for someone who never uses Cramdeck. The steps come from the help pages in `sources`. When
// they are checked again, change `checked` on that guide.
import { page } from './community.js';
import { esc } from './frame.js';
import { connectSteps, STEPS_CSS } from './connect.js';
import { TOOL_CSS, CALC, SLIDES, ASK, LEARN, PDF_ANKI, PRINT, PER_DAY_TABLE } from './guidetools.js';

const QUIZLET = ['quizlet: exporting your sets', 'https://help.quizlet.com/hc/en-us/articles/360034345672-Exporting-your-sets'];
const QUIZLET_LEARN = ['quizlet: studying with learn', 'https://help.quizlet.com/hc/en-us/articles/360030986971-Studying-with-Learn'];
const QUIZLET_CLASS = ['quizlet: free student access', 'https://help.quizlet.com/hc/en-us/articles/34270983035149-Free-student-access-to-Learn-and-Test-modes'];
const QUIZLET_PRINT = ['quizlet: printing sets', 'https://help.quizlet.com/hc/en-us/articles/360030635472-Printing-sets'];
const ANKI_EXPORT = ['anki manual: exporting', 'https://docs.ankiweb.net/exporting.html'];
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
const ANKI_SAME = `<li><b>a card did not show up as new.</b> its front matches a card you already have. with <b>existing notes</b> on <b>update</b>, anki changes the old card. pick <b>duplicate</b> to keep both.</li>`;
const ANKI_WRONG = `${ANKI_SAME}
<li><b>accents or symbols look broken.</b> the file was not saved as utf-8. save it again with that encoding.</li>
<li><b>you are on a phone.</b> ankidroid cannot open text files. import on a computer, then sync the computer and the phone with a free ankiweb account.</li>`;

export const GUIDES = [
  { slug: 'flashcards-per-day', title: 'how many flashcards a day before my exam?', checked: 'December 2026', tool: CALC,
    sources: [['anki manual: deck options', 'https://docs.ankiweb.net/deck-options.html']], how: 'cramdeck is not connected to anki.',
    desc: 'Type how many flashcards you have and your exam date to see how many new cards to learn a day, with your days off taken out.',
    sub: 'put in your cards and your exam date. free, no sign-up.',
    body: `<h2>how it is worked out</h2><p>take the cards you don't know yet and divide by the days you will study before the exam. round up. 120 cards over 14 days is 9 a day. with weekends off, those two weeks have 10 study days, so it is 12.</p>
<h2>cards a day at a glance</h2><p>if you study every day.</p>${PER_DAY_TABLE}
<h2>leave room for reviews</h2><p>this counts new cards only. the ones you learned earlier come back for review on top. anki's manual says 20 new cards a day, kept up, means roughly 200 reviews a day. a few weeks won't get you that high, but reviews do pile up.</p>
<p>learn a few extra in the first days, so your last days are free for the cards you keep missing.</p>
<h2>if the number is too big</h2><ul><li><b>cut cards first.</b> take out what you already know and what the exam won't ask.</li><li><b>start with what is worth the most.</b> do the chapters your professor spent the most time on, and leave the small details for last.</li><li><b>split the day.</b> 30 cards is easier as 15 in the morning and 15 at night.</li></ul>`,
    oursH: 'let cramdeck keep count', ours: `<p>cramdeck is our free flashcard site. press <b>make a set for this exam</b> above and your date and days off come with you. add your cards, and the set's page keeps the count from there. without an account the set stays in that browser.</p>`,
    next: 'powerpoint-to-flashcards' },
  { slug: 'powerpoint-to-flashcards', title: 'turn a powerpoint into flashcards without uploading it', checked: 'December 2026', tool: SLIDES,
    sources: [['google: download a file', 'https://support.google.com/docs/answer/49114']], how: 'we ran the examples above through this page. cramdeck is not connected to google, apple or microsoft.',
    desc: 'Drop a .pptx and get flashcards. Your own browser reads the slides, so the file is never uploaded, and no AI is used. Free, no sign-up.',
    sub: 'your browser reads the slides. the file never leaves your device.',
    body: `<h2>what it makes from a slide</h2><ul><li><b>a term and its meaning on one line</b> become a card. "osmosis - water moving across a membrane" is one.</li><li><b>a title with bullets under it</b> becomes one card, with the title on the front and the bullets on the back.</li><li><b>a table with two columns</b> becomes a card for each row.</li></ul>
<p>it works by rules like these, with no ai. anything that fits none of them, speaker notes too, is kept in a list so you can turn it into cards yourself.</p>
<h2>what it does badly</h2><ul><li><b>pictures and diagrams.</b> it reads text, so words inside an image are missed. make those cards yourself. if a slide is only a picture, with no typed title, you can save the slides as a pdf and drop that. it tries to read the words off the first 30 pages like that.</li><li><b>slides packed with bullets.</b> they turn into very long cards. split them before you study.</li><li><b>slides with only a few words.</b> it can't fill in what your professor said out loud.</li></ul>
<h2>if your file is something else</h2><ul><li><b>google slides:</b> open the slides, press <b>file</b>, then <b>download</b>, and pick powerpoint.</li><li><b>keynote:</b> export it as a powerpoint first.</li><li><b>an older .ppt file:</b> open it in powerpoint and save it as .pptx.</li><li><b>pdf, word or a photo of notes:</b> drop it in the same box.</li></ul>
<h2>see for yourself that nothing is uploaded</h2><p>open this page, then go offline. on a phone, turn on airplane mode and check that wifi is off. add your powerpoint and the cards still show up. go back online before you save them.</p>`,
    oursH: 'then study them', ours: `<p>press <b>check and save them</b>, fix what it got wrong, and study right away. it is free, with no sign-up to start. without an account the cards stay in that browser. with one, the cards you save are kept in your account, and the powerpoint still is not. a set holds up to 300 cards.</p>`,
    next: 'flashcards-with-claude-or-chatgpt' },
  { slug: 'flashcards-with-claude-or-chatgpt', title: 'how to make flashcards with claude or chatgpt', checked: 'December 2026', tool: ASK,
    sources: [['claude: custom connectors', 'https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp']], how: 'we tested the prompt on claude. cramdeck is not made by anthropic or openai.',
    desc: 'A prompt to copy that asks Claude or ChatGPT for flashcards from your notes, how to get the answer into a set, and what to check first.',
    sub: 'copy this prompt, add your notes, and paste the answer into a set.',
    body: (url) => `<h2>steps</h2><ol><li>press <b>copy the prompt</b> and paste it into a new chat in claude or chatgpt.</li><li>paste your notes under it, or attach the file, and send it.</li><li>copy the whole answer with the copy button under it, so the ## lines come along.</li><li>press <b>paste the cards it gives you</b> above and paste it in. you see how many cards it found before you save.</li></ol>
<h2>what comes back</h2><p>one card a line. a line with ## starts a chapter.</p><pre>## active transport
active transport - moves substances from low to high concentration using atp
sodium potassium pump - moves 3 sodium out and 2 potassium in for each atp</pre>
<h2>check them before you study</h2><ul><li><b>read every card once against your notes.</b> an ai can get a fact wrong and sound sure about it.</li><li><b>look for two answers on one card.</b> ask it to split those.</li><li><b>got bullets, bold or a table?</b> reply "send that again as plain lines, term - definition".</li><li><b>got too few?</b> send one chapter at a time instead of the whole class.</li></ul>
<h2>or skip the copy and paste</h2><p>add cramdeck to your claude or chatgpt once. after that you can say "make a cramdeck set from these notes" and the set shows up in your cramdeck account, under your sets. this way needs a free account.</p>${connectSteps(url)}`,
    oursH: 'where the cards end up', ours: `<p>in a set on cramdeck, our free flashcard site. cards you paste in stay in that browser until you sign up, and you can study them right away. a set holds up to 300 cards. to move them to anki later, press <b>download for anki</b> on the set.</p>`,
    next: 'free-quizlet-learn-alternative' },
  { slug: 'free-quizlet-learn-alternative', title: 'a free alternative to quizlet learn', checked: 'December 2026', tool: LEARN,
    sources: [QUIZLET_LEARN, QUIZLET_CLASS], how: 'cramdeck is not connected to quizlet or anki.',
    desc: 'Paste your cards and start a learn mode with no limit on rounds: pick the answer, then type it. Free, no sign-up. Plus what Quizlet gives you free.',
    sub: 'paste your cards and start. no limit on rounds, no sign-up.',
    body: `<h2>what quizlet gives you free</h2><p>quizlet's help page says free accounts get learn for a limited number of rounds on each set. it does not say how many. after that it wants a paid plan.</p>
<p><b>check this before you pay.</b> quizlet also says students get unlimited learn and test on sets a teacher added to a class, when they are signed in and open the set from the class page. the teacher's account has to include it. if your class uses quizlet, ask.</p>
<h2>how learn works here</h2><ul><li>cards come in rounds of 7.</li><li>first you pick the answer out of four. the next round, you type it. a typo or two is fine.</li><li>if the answer is a whole sentence, you say it, look, and mark if you knew it.</li><li>a card you miss comes back in the next round.</li><li>it ends when you have got every card right both ways.</li></ul>
<p>the same cards also work as flashcards, a practice test and three games.</p>
<h2>bring your quizlet set</h2><p>open a set you made on quizlet's website, press <b>more</b>, <b>export</b>, then <b>copy text</b>, and paste it in the box above. <a href="/guides/export-quizlet-set">the full steps are here</a>, with what to do if export is missing. someone else's set can't be exported.</p>
<h2>what quizlet has that we don't</h2><ul><li><b>pictures and audio.</b> our cards are text only.</li><li><b>millions of ready made sets.</b> our <a href="/community">community decks</a> are a short list.</li><li><b>an app in the app store.</b> cramdeck runs in your browser.</li></ul>
<h2>if you need it for years, not weeks</h2><p>look at ${out('https://apps.ankiweb.net/', 'anki')}. it is free on computers and android, and made for remembering things long after the exam. it takes longer to set up.</p>`,
    oursH: 'where your cards are kept', ours: `<p>cramdeck is our free flashcard site. without an account the set stays in that browser. sign up and it moves to your account with your progress. a set holds up to 300 cards. to name it or fix a card first, <a href="/new?paste=1">make it on the new set page</a>.</p>`,
    next: 'print-flashcards-front-and-back' },
  { slug: 'print-flashcards-front-and-back', title: 'print flashcards front and back', checked: 'December 2026', tool: PRINT,
    sources: [QUIZLET_PRINT, ANKI_EXPORT], how: 'we checked the pages as pdfs on letter and a4, not on every printer. cramdeck is not connected to quizlet or anki.',
    desc: 'Paste your cards and print them with the answer on the back, lined up to cut. Works for one-sided printers too. Free, no sign-up, nothing uploaded.',
    sub: 'paste your cards, check the preview, and print. works with a one-sided printer too.',
    body: `<h2>get the backs to line up</h2><p>print the first sheet alone, pages 1 to 2, and hold it up to a light. if each answer sits behind its card, print the rest. then cut along the dashed lines. they are only on the front. it fits letter and a4 paper.</p>
<h2>if it comes out wrong</h2><ul><li><b>the answers are on the wrong cards.</b> the printer flipped on the short edge. change it to the long edge.</li><li><b>there is no two-sided option.</b> pick <b>prints one side</b> above. each card prints with its answer beside it, and you fold it in half.</li><li><b>the backs sit a little off.</b> home printers shift the paper slightly. cut along the front lines and it won't matter.</li><li><b>the words are tiny.</b> the type shrinks to fit a long answer. split the card in two, or use the 3 x 5 size if your printer does both sides.</li></ul>
<h2>print a quizlet set</h2><p>quizlet can print a set you have open: press <b>more</b>, then <b>print</b>. its help page says that only works on a computer. to use the layout above instead, <a href="/guides/export-quizlet-set">copy the set out as text</a> and paste it in the box. that works for sets you made.</p>
<h2>print an anki deck</h2><p>on a computer, press <b>file</b>, then <b>export</b>, and pick <b>notes in plain text</b>. if there is a box for tags, untick it. open the file, copy it all, and paste it in the box. pictures don't come along.</p>
<h2>print from word, excel or google sheets</h2><p>put terms in one column and definitions in the next, copy both columns, and paste them in the box.</p>
<h2>which paper</h2><p>plain paper shows the answer through the back in bright light. thicker paper, sold as card stock, hides it. check the heaviest paper your printer takes first.</p>`,
    oursH: 'study the same cards on your phone', ours: `<p>cramdeck is our free flashcard site. press <b>study them on screen</b> above and the same cards become a set, with no sign-up to start. or <a href="/new?from=file">start from a file</a>. a set holds up to 300 cards.</p>`,
    next: 'pdf-to-anki' },
  { slug: 'pdf-to-anki', title: 'turn a pdf into anki cards, free and without ai', checked: 'December 2026', tool: PDF_ANKI,
    sources: [ANKI, ANKIDROID], how: 'cramdeck is not connected to anki.',
    desc: 'Drop a glossary, table or slides PDF and get a file Anki can import. Your browser reads it, so nothing is uploaded. No AI, no sign-up.',
    sub: 'works on term lists, two column tables and slides, not textbook chapters. the file never leaves your device.',
    body: `<h2>which pdfs work</h2><p>it works by rules, so the pdf has to be set out like cards already. these are:</p><ul><li><b>a glossary or a term list</b>, like "osmosis - water moving across a membrane".</li><li><b>a table with two columns.</b></li><li><b>slides saved as a pdf.</b> the title goes on the front and the bullets on the back.</li></ul>
<p>a textbook chapter or an article is running text, and rules can't tell what matters in it. for those, <a href="/guides/flashcards-with-claude-or-chatgpt">use our prompt with claude or chatgpt</a>, or write the cards yourself.</p>
<h2>put the file into anki</h2><ol><li>press <b>download for anki</b>. you get a .txt file.</li><li>open anki on a computer. press <b>file</b>, then <b>import</b>, and pick that file.</li><li>pick your <b>deck</b>, and <b>basic</b> as the note type. check that front takes the first column and back takes the second.</li><li>press <b>import</b>.</li></ol>
<p>on a phone? ankidroid can't open text files. import on a computer, then sync.</p>
<h2>check the cards</h2><p>look down the list before you download. if a few are wrong, press <b>fix them first</b>. you can edit the cards there, save the set, and press <b>download for anki</b> on it. lines that did not fit a card are kept there too.</p>
<h2>what does not come along</h2><p>pictures and diagrams. it reads words only. if the pdf is a scan, it tries to read the first 30 scanned pages, so check the spelling. math symbols often come out wrong from a pdf.</p>
<h2>if the import looks wrong</h2><ul><li><b>front and back are in one column.</b> set <b>field separator</b> to <b>tab</b> in the import window.</li>${ANKI_SAME}</ul>`,
    oursH: 'or skip the import', ours: `<p>cramdeck is our free flashcard site. press <b>fix them first</b> above, save the set, and study right away, no sign-up to start. or <a href="/new?upload=1">add the pdf to a new set</a> yourself. a set holds up to 300 cards.</p>`,
    next: 'flashcards-per-day' },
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
.doc table{width:100%;border-collapse:collapse;margin:0 0 .8rem;font-variant-numeric:tabular-nums}.doc th,.doc td{text-align:right;padding:.55rem .3rem;border-bottom:1px solid var(--line);color:var(--ink)}.doc th{font-weight:650;font-size:.875rem}.doc tr>:first-child{text-align:left}.doc>pre{margin:0 0 .8rem;padding:1rem 1.1rem;border-radius:1rem;background:var(--soft);color:var(--ink);font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}
.gl{display:grid;gap:.75rem}.gl .deck span{color:var(--ink2);line-height:1.45}`;
const frame = (o) => page({ w: 'w-read', tabbed: false, css: CSS, ...o });

export function guidesHtml({ origin, signed = false, me = null }) {
  return frame({ title: 'flashcard guides · cramdeck', signed, me, index: `${origin}/guides`, desc: 'Short guides to making flashcards from slides, a PDF or with AI, learning and printing them, and moving them between Quizlet, Knowt and Anki.', h1: 'guides', sub: 'making flashcards, learning them, printing them, and moving them between apps.',
    body: `<div class="gl">${GUIDES.map((g) => `<a class="deck" href="/guides/${g.slug}"><b>${esc(g.title)}</b><span>${esc(g.sub)}</span></a>`).join('\n')}</div>` });
}

// One guide, or null for a slug that is not one.
export function guideHtml(slug, { origin, signed = false, me = null, nonce = '' }) {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) return null;
  const next = GUIDES.find((x) => x.slug === g.next);
  const t = g.tool, body = typeof g.body === 'function' ? g.body(`${origin}/mcp`) : g.body;
  return frame({ css: t ? `${CSS}${STEPS_CSS}${TOOL_CSS}${t.css}` : CSS, title: g.title, signed, me, index: `${origin}/guides/${g.slug}`, desc: g.desc, back: { href: '/guides', label: 'guides' }, h1: esc(g.title), sub: esc(g.sub),
    body: `${t ? t.html : ''}<div class="doc">${body}
<h2>${g.oursH || 'or study it on cramdeck'}</h2>${g.ours}
<h2>next guide</h2><p><a href="/guides/${next.slug}">${esc(next.title)}</a></p>
<p class="src">checked ${g.checked}${g.how ? `. ${g.how}` : ' from the help pages, not from inside an account, so a button may have moved.'} ${g.sources.length === 1 ? 'source' : 'sources'}: ${g.sources.map(([label, href]) => out(href, esc(label))).join(', ')}.${g.how ? '' : ' cramdeck is not connected to any of them.'}</p></div>${t ? `<script nonce="${nonce}">${typeof t.js === 'function' ? t.js(signed) : t.js}</script>` : ''}` });
}
