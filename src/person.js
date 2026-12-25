// A student's public page, /@name (src/usernames.js): their picture and the decks they published, nothing else. No script.
import { esc, pfp } from './frame.js';
import { page, tile } from './community.js';
import { plainMath } from './math.js';

const CSS = `.top h1{display:flex;align-items:center;gap:.9rem}.top h1 span:last-child{min-width:0}.pic{width:3.6rem;height:3.6rem;font-size:1.5rem;letter-spacing:0;background:#FBF9F4;color:#161616}`;

// mine: the signed-in student looking at their own page. Only a page with a deck on it is for search engines.
export function personHtml({ name, pic = null, decks = [], trend = {}, signed = false, me = null, mine = false, origin = '' }) {
  const at = `@${name}`, url = `${origin}/${at}`, n = `${decks.length} deck${decks.length === 1 ? '' : 's'}`;
  const desc = decks.length ? `${n} of free flashcards by ${at}: ${decks.slice(0, 4).map((d) => plainMath(d.title)).join(', ')}`.slice(0, 160) : `${at} on cramdeck`;
  return page({ title: `${at} · cramdeck`, index: decks.length ? url : '', desc, og: { url, title: `${at} on cramdeck`, desc }, signed, me, back: { href: '/community', label: 'community' }, h1: `${pfp(at, pic, 'pfp pic')}<span>${esc(at)}</span>`, sub: decks.length ? n : '', css: CSS, body: `
${decks.length ? `<div class="decks">${decks.map((d) => tile(d, trend[d.id], false)).join('\n')}</div>`
    : `<p class="empty">no decks published yet.${mine ? ' publish one from <a href="/study">your sets</a> and it shows up here.' : ''}</p>`}` });
}
