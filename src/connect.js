// How a student adds Cramdeck to their own AI (src/mcp.js): the steps shown on /connect, which is public and is the
// documentation and support page the app directories ask for, and on the "you" page. The menu names are Claude's and
// ChatGPT's own, as of December 2026.
import { page, INDEXED_HEADERS } from './community.js';
import { esc } from './frame.js';

export const SUPPORT = 'meetdimpy@outlook.com';
export const STEPS_CSS = `.how{border-top:1px solid var(--line);margin:0}.how summary{cursor:pointer;min-height:3rem;display:flex;align-items:center;font-weight:650;color:var(--ink)}.how ol{margin:0 0 .9rem;padding-left:1.2rem;line-height:1.5;color:var(--ink2)}.how li{margin:0 0 .35rem}.how b{color:var(--ink)}.how code{overflow-wrap:anywhere;font-size:.9375rem}.how .chip{margin:0 0 .9rem}`;

export const connectSteps = (url) => `<details class="how"><summary>claude</summary><ol>
<li>open claude's connectors page.</li><li>press <b>add</b>, then <b>add custom connector</b>.</li><li>paste <code>${esc(url)}</code>, press <b>continue</b>, then <b>add</b>.</li><li>press <b>connect</b>, then <b>allow</b> on the cramdeck page that opens.</li>
</ol><a class="chip" href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">open claude</a> <a class="chip" href="https://claude.ai/directory/cramdeck" target="_blank" rel="noopener">see it in claude's directory</a></details>
<details class="how"><summary>chatgpt</summary><ol>
<li>open chatgpt's plugins page.</li><li>press <b>+</b>, then <b>add custom mcp server</b>. if you don't see it, turn on developer mode in chatgpt's settings.</li><li>name it cramdeck, paste <code>${esc(url)}</code> as the server url and pick <b>oauth</b>.</li><li>accept the notice, press <b>create as a plugin</b>, then <b>allow</b> on the cramdeck page that opens.</li><li>in a new chat, type <b>@</b> and pick cramdeck.</li>
</ol><a class="chip" href="https://chatgpt.com/plugins" target="_blank" rel="noopener">open chatgpt</a></details>
<details class="how"><summary>claude code</summary><ol>
<li>run <code>claude mcp add --transport http cramdeck ${esc(url)}</code></li><li>in claude code, type <b>/mcp</b>, pick cramdeck and sign in.</li>
</ol></details>`;

export const connectHeaders = INDEXED_HEADERS;
export function connectHtml({ origin, signed = false, me = null }) {
  const url = `${origin}/mcp`;
  return page({ title: 'add cramdeck to claude or chatgpt', signed, me, index: `${origin}/connect`, desc: 'Have Claude or ChatGPT write flashcard sets straight into your Cramdeck account. Free, with sign-in you approve and can turn off.', w: 'w-read', tabbed: false, h1: 'add cramdeck to your ai', sub: 'your claude or chatgpt writes the flashcards, straight into your account.', css: `${STEPS_CSS}.doc{line-height:1.55;color:var(--ink2)}.doc h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.35rem;color:var(--ink);margin:1.8rem 0 .6rem}.doc h2:first-child{margin-top:0}.doc p{margin:0 0 .8rem}.doc ul{padding-left:1.2rem;margin:0 0 .8rem}.doc b,.doc code{color:var(--ink)}.doc code{overflow-wrap:anywhere}`, body: `<div class="doc">
<h2>the address</h2><p><code>${esc(url)}</code></p>
<h2>steps</h2>${connectSteps(url)}
<h2>then ask it</h2><ul><li>"make a cramdeck set from these notes"</li><li>"turn this whole slideshow into one set, split into chapters"</li><li>"quiz me on the bio cards i don't know yet"</li><li>"my chem exam is friday, set it"</li><li>"find a community deck on the french revolution"</li><li>"make a crew for psych 101, add my sets and give me the invite link"</li><li>"fix the typo on card 4 of my bio set", "put these cards in chapter 3", "remove that duplicate card"</li></ul>
<h2>what it can do</h2><p>read your sets and progress, make sets and add cards, change or remove cards in your sets, set exam dates, share or publish a set when you ask, search and save community decks, and see, make and fill crews. it cannot delete your sets or crews. a card whose front it changes starts its progress over. it works with a free cramdeck account. whether your ai lets you add it depends on your plan with them.</p>
<h2>if it doesn't work</h2><ul><li>it can't see crews, sharing or the community, or change or remove cards: disconnect it under manage connections on your profile, then add it again.</li><li>it asks you to sign in again: a connection stops after 90 days without use. connect it again.</li><li>it can't make a new set: an account holds 40 sets of up to 300 cards. delete one you're done with.</li></ul>
<h2>turn it off</h2><p>open <a href="/me">your profile</a> and press <b>disconnect</b> under manage connections.</p>
<h2>help</h2><p>email <a href="mailto:${SUPPORT}">${SUPPORT}</a>.</p></div>` });
}
