// Cramdeck's Worker, at cramdeck.fyi (PUBLIC_URL): the landing, sign-in (log in with dimpy, continue with google), the
// study page, set pages and share links, the community and crews. Each account is its own object (src/account.js).
// Dimpy calls in through the CramdeckInternal RPC entrypoint (src/worker.js, fromDimpy here); Cramdeck calls Dimpy (src/dimpy.js).
import { cleanEnv, readPageToken } from './crypto.js';
import { AVATARS } from './avatars.js';
import { readPageLink, readShareLink, readShortLink, countShare, shareCounts, isBot, pageLink, cardsHtml, pageHeaders } from './cards.js';
import { studyHomeHtml, meHtml, editorHtml } from './studyhome.js';
import { landingHtml, dimpyOnboardingHtml, notFoundHtml } from './landing.js';
import { googleOn, googleStart, googleCallback, clearGs, GS_COOKIE } from './cramgoogle.js';
import { clerkOn, clerkSignInHtml, clerkHeaders, clerkCallback, clerkIs } from './cramclerk.js';
import { katexAsset } from './math.js';
import { vendorAsset, VENDOR } from './vendor.js';
import { IMPORTER_JS } from './importer.js';
import { mcpRoute, MCP_COOKIE, dropReturn } from './mcp.js';
import { makeGuest, updateGuest, stopGuest, readGuest, reportGuest } from './guestshare.js';
import { search, subjects, listed, decksOf, isOurs, getDeck, countSave, countStudied, trends, report, tellReport, cleanName, HIDE_AT } from './library.js';
import { checkUsername, whoseName, listedNames, ideasFor } from './usernames.js';
import { welcomeHtml } from './welcome.js';
import { personHtml } from './person.js';
import { myCrews, isMember, getCrew, crewByCode, crewPage, makeCrew, joinCrew, addDeck, getDeck as crewDeck, removeDeck, setExam, newCode, getGoal, setGoal, endGoal, countCards, leave, removeMember, endCrew } from './crews.js';
import { getChapters, chapterAct, chaptersHtml, CHAPTERS_CSS } from './crew-chapters.js';
import { report as reportCards, cardSlots, toughCards, TOUGH_SEND, CARD_SEND } from './crew-cards.js';
import { crewsHtml, crewHtml, crewJoinHtml, crewNewHtml } from './crewshtml.js';
import { liveHtml, liveHeaders, liveSocket, liveButton, roundCheck, roundLogout } from './crew-live.js';
import { communityHtml, deckHtml, deckHeaders, COMMUNITY_HEADERS, INDEXED_HEADERS } from './community.js';
import { connectHtml } from './connect.js';
import { GUIDES, guidesHtml, guideHtml } from './guides.js';
import { ICON_180, ICON_512 } from './cramicon.js';
import { PREVIEW } from './previewpic.js';
import { legalHtml, addressHtml, addressToken, addressOk } from './legal.js';
import { dimpy } from './dimpy.js';

export { Account } from './account.js';
export { CrewRound } from './crew-live.js';

// One op on one account's object. Returns its answer, or null. strict (log out, PR2 N2): an error, a non-2xx or an
// answer that is not JSON throws instead, so a null can only be the account refusing the key.
const op = async (env, uid, body, strict = false) => {
  const stub = env.ACCOUNT.get(env.ACCOUNT.idFromName(uid));
  const r = await stub.fetch(new Request('https://account/', { method: 'POST', headers: { 'x-uid': uid }, body: JSON.stringify(body ?? {}) }));
  if (!strict) return r.json().catch(() => null);
  if (!r.ok) throw new Error('account');
  return r.json();
};
// The others in a crew hear about a new deck from Dimpy, if they text Dimpy (Dimpy has the limits). Only Dimpy
// members: Dimpy never hears about anyone else, Google accounts included (Dimpy build session, 2026-11-23).
async function tellCrew(env, id, uid, title) {
  const page = await crewPage(env.INDEX, id), name = page.members.find((m) => m.uid === uid)?.name;
  const others = page.members.filter((m) => m.uid !== uid);
  const kinds = await Promise.all(others.map((m) => op(env, m.uid, { op: 'kind' })));
  await Promise.all(others.filter((_, n) => kinds[n]?.kind === 'dimpy').map((m) => dimpy(env, 'crew_note', { uid: m.uid, id, who: name, title, crew: page.crew.name })));
}
// A request body of at most max bytes as text; null when it is bigger, by its header or as it is read (PR2-L2), so a
// body with no content-length or a lying one is never read past the cap.
const readCapped = async (req, max) => {
  if (Number(req.headers.get('content-length')) > max) return null;
  const rd = req.body?.getReader();
  if (!rd) return '';
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if ((n += value.byteLength) > max) { await rd.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
};
// POST /signin per visitor IP, through the SIGNIN_LIMIT rate limit binding (wrangler.toml). It fails open: no binding
// (the tests, smoke), no CF-Connecting-IP header, or a limit() that throws all let the request through.
// share: putting up a copy of a set without an account, under the tighter SHARE_LIMIT; one IPv6 network counts as one visitor.
// by: a signed-in account counted on its own instead of its address, so a class on one network never shares a limit.
const tooMany = async (env, req, share = false, by = '') => {
  const ip = req.headers.get('cf-connecting-ip'), lim = (share && env.SHARE_LIMIT) || env.SIGNIN_LIMIT;
  try { return Boolean(lim && (by || ip) && !(await lim.limit({ key: by ? `crew:${by}` : share ? `share:${ip.split('::')[0].split(':').slice(0, 4).join(':')}` : ip })).success); } catch { return false; }
};
// What Dimpy may ask, all about one of its members (src/account.js has each), through the CramdeckInternal RPC
// entrypoint (src/worker.js), never a public path. The kill switch stops it too. Returns a plain value.
const DIMPY_OPS = new Set(['link', 'cards', 'exam', 'own', 'line', 'nudge', 'wipe']);
export async function fromDimpy(env, name, b) {
  if (env.PAUSED === '1' || !DIMPY_OPS.has(name) || typeof b?.uid !== 'string' || !/^[0-9a-f]{32}$/.test(b.uid)) return null;
  return op(env, b.uid, { ...b, op: name });
}

// The service worker: only the study pages, set pages and their style files, network first so a card edited on
// another device is never shown stale while online; the last copy that loaded comes back offline. Progress calls are
// never cached (the page retries them when the connection is back). The worker stays out of a log out (P3-L1): the
// page deletes every cache once the server answers with its redirect (src/frame.js LOGOUT_JS), and without script the
// redirect's Clear-Site-Data does it, so a log out that did not finish keeps the copy.
// An address with a token (?u= or ?o=, the sign in confirm) is never kept. A new cache name drops every older cache
// on activate (P3-L3), so no copy kept by an older worker (which could hold a token address) stays.
const SW = `const C='dimpy-study-v2';
const mine=(u)=>u.origin===location.origin&&!u.searchParams.has('u')&&!u.searchParams.has('o')&&(/^\\/study$/.test(u.pathname)||/^\\/cards\\/[^/]+$/.test(u.pathname)||/^\\/set\\/[0-9a-f]{8}$/.test(u.pathname)||/^\\/s\\/[a-z0-9]{10}$/.test(u.pathname)||/^\\/new\\/[0-9a-f]{12}$/.test(u.pathname)||/^\\/g\\/[a-z0-9]{12}$/.test(u.pathname)||/^\\/vendor\\/\\d+\\/(katex|contrib\\/mhchem)\\.mjs$/.test(u.pathname)||/^\\/(katex|fonts)\\//.test(u.pathname)||/^\\/img\\/study-icon(-512)?\\.png$/.test(u.pathname));
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',(e)=>e.waitUntil(caches.keys().then((k)=>Promise.all(k.filter((x)=>x!==C).map((x)=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',(e)=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||!mine(u))return;
e.respondWith(fetch(e.request).then((r)=>{if(r.ok){const c=r.clone();caches.open(C).then((x)=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request).then((r)=>r||new Response('offline, and this page was never opened here',{status:503,headers:{'content-type':'text/plain'}}))))});`;
// The owner's study token, kept on this address so their own set links still open after the token leaves the
// address bar. Same 30 days as the study link. The cookie is the only place the browser keeps the token. Deleting the
// account or logging out ends it.
const OWN = '__Host-o';
const ownCookie = (u) => `${OWN}=${u}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`;
const dropOwn = `${OWN}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`;
// A crew invite opened before logging in (Ethan, 2026-11-24: "fix that"): its code is kept for a day, and the first
// sets page after logging in brings them back to its join button.
// Set by "log out" and "delete my account" so the Clerk page ends Clerk's own session on this browser too
// (src/cramclerk.js). "out", or "del.<account>" after a delete.
const CLERK_END = '__Host-clerk';
const clerkEnd = (v) => `${CLERK_END}=${v}; Path=/; Max-Age=${v ? 300 : 0}; Secure; HttpOnly; SameSite=Lax`;
const JOIN = '__Host-join';
const joinCookie = (code) => `${JOIN}=${code}; Path=/; Max-Age=86400; Secure; HttpOnly; SameSite=Lax`;
const dropJoin = `${JOIN}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`;
// "save" pressed on a community deck before signing in: which deck, for an hour. The first sets page after signing in
// adds it to their account, so signing up never loses the deck. Only that press (a same-site form) sets it.
const KEEP = '__Host-keep';
const keepCookie = (id) => `${KEEP}=${id}; Path=/; Max-Age=${id ? 3600 : 0}; Secure; HttpOnly; SameSite=Lax`;
const cookieOf = (req, name) => (String(req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)) || [])[1] || null;
const nonce = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
// Logging out or deleting the account also clears the offline copy of their pages on this browser.
const clearSite = (r) => { r.headers.set('clear-site-data', '"cache", "storage"'); return r; };
const go = (to, cookie) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });
// The styled 404 / expired link page (src/landing.js); built per request so the button knows if they are signed in.
// With a form (the sign in confirm, log out again) it may post to this site only, and its address (which can hold a
// token) goes to no other site; same-origin, not no-referrer, so a browser without Sec-Fetch-Site still sends a real Origin.
const goneFor = (req) => (title, body, status = 404, form = null) => new Response(notFoundHtml(title, body, Boolean(cookieOf(req, OWN)), form),
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store',
    'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; ${form ? `form-action 'self'${form.to ? ` ${form.to}` : ''}; ` : ''}base-uri 'none'; frame-ancestors 'none'`,
    ...(form ? { 'referrer-policy': 'same-origin' } : {}) } });
const PAGE_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self' https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'" };
// The sets page, "you" and the editor run their own script and show pictures made in the browser. The editor also loads
// the file reader and its libraries (reads).
// What /new was opened with, for the signed-in editor: a way to add cards, or an exam date and the weekdays off.
const newQuery = (q) => {
  const way = ['paste', 'upload'].find((k) => q.has(k)), exam = /^20\d\d-\d\d-\d\d$/.test(q.get('exam') || '') ? q.get('exam') : '', off = (q.get('off') || '').replace(/[^0-6]/g, '').slice(0, 6);
  const parts = [way && `${way}=${q.get(way) === 'quizlet' ? 'quizlet' : 1}`, !way && q.get('from') === 'file' && 'from=file', exam && `exam=${exam}`, exam && off && `off=${off}`].filter(Boolean);
  return parts.length ? `?${parts.join('&')}` : '';
};
const editorHeaders = (n, reads = true) => ({ ...PAGE_HEADERS, 'content-security-policy': PAGE_HEADERS['content-security-policy'].replace("default-src 'none';", `default-src 'none'; script-src 'nonce-${n}'${reads ? " 'self' 'wasm-unsafe-eval'" : ''};`).replace("img-src 'self';", "img-src 'self' data: blob:;") });
// A form or progress post must come from a page on this address (Dimpy's senior review 2026-11-17, B1). Under
// referrer-policy: no-referrer a browser sends "Origin: null" and no Referer on a form POST, so the browser's own
// Sec-Fetch-Site decides ("same-origin" here, "cross-site" from elsewhere; a page can't set it). Without it (an old
// browser), the Origin or Referer must match PUBLIC_URL; "null" never does.
const sameSite = (req, env) => {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  try { return new URL(req.headers.get('origin') || req.headers.get('referer') || 'x:').origin === new URL(env.PUBLIC_URL).origin; } catch { return false; }
};

// The study token: "<uid>.<exp>.<sig>.<key>", signed for this account's study key, so deleting the account or logging
// out ends it. The cookie is the only place the browser keeps it.
async function who(env, u) {
  const key = String(u || '').split('.')[3];
  if (!/^[0-9a-f]{32}$/.test(key || '')) return [];
  const uid = await readPageToken(env, String(u).split('.').slice(0, 3).join('.'), `study:${key}`);
  return uid ? [uid, key] : [];
}
// who(), and the account still takes the token's key (not one from before a log out or an account delete).
const live = async (env, u) => { const [uid, key] = await who(env, u); return uid && await op(env, uid, { op: 'me', key }) ? [uid, key] : []; };

export default {
  async fetch(req, env, ctx) {
    env = cleanEnv(env);
    const url = new URL(req.url);
    // The kill switch: nothing comes in.
    if (env.PAUSED === '1') return new Response('paused', { status: 503 });
    // HEAD, what link checkers send first: the page's own status and headers, with no page.
    // No ctx: it is not a person, so nothing is counted.
    const head = req.method === 'HEAD';
    if (head) req = new Request(req, { method: 'GET' });
    const home = new URL(env.PUBLIC_URL);
    // One address for every page: www, and plain http on a site that is https, go to PUBLIC_URL. 308 keeps a POST a POST.
    const moved = url.hostname === `www.${home.hostname}` || (url.hostname === home.hostname && url.protocol === 'http:' && home.protocol === 'https:');
    const r = moved ? new Response(null, { status: 308, headers: { location: home.origin + url.pathname + url.search } })
      : (await route(req, env, url, head ? null : ctx)) || new Response('Not found', { status: 404 });
    if (r.webSocket) return r; // a live round's socket goes through as it is
    // Every answer: https only from now on, and no guessing at a file's type.
    if (head) await r.body?.cancel();
    const out = new Response(head ? null : r.body, r);
    out.headers.set('strict-transport-security', 'max-age=31536000');
    out.headers.set('x-content-type-options', 'nosniff');
    return out;
  },
};

async function route(req, env, url, ctx) {
  const origin = env.PUBLIC_URL.replace(/\/$/, '');
  const get = req.method === 'GET';
  const gone = goneFor(req);
  // A study link that ended. With Clerk on, someone not signed in here gets a button to sign in.
  const expired = () => gone('Link expired', clerkOn(env) ? 'Sign in again to open your sets.' : 'Text Dimpy "study" for a new link.', 404,
    clerkOn(env) && !cookieOf(req, OWN) ? { go: { href: '/signin/clerk', label: 'sign in' }, alt: { href: '/', label: 'back to cramdeck' } } : null);
  // Out: by way of the Clerk page when Clerk is on, which ends its session and goes on to the front page.
  const leaveTo = (cookie, mark) => {
    const r = clearSite(go(clerkOn(env) ? '/signin/clerk' : '/', cookie));
    if (clerkOn(env)) r.headers.append('set-cookie', clerkEnd(mark));
    return r;
  };
  // The signed-in person's name and picture, for the "you" chip in the top bar on every page.
  const profOf = async (u) => { const [puid, pkey] = u ? await who(env, u) : []; const r = puid && await op(env, puid, { op: 'me', key: pkey }); return r?.profile ? { name: r.profile.name, own: r.profile.own, pic: r.profile.pic } : null; };
  // A texted link with a live token (tok, for uid and key; clean is the address without it) signs in only after a
  // same-site POST from the confirm page (PR2 N1, login CSRF): a GET never sets the cookie. Already signed in to this
  // account on this browser (a live cookie, same uid and key): straight to the clean address.
  // The names are cleaned (P3-L2: no control or bidi characters, 30 at most) so a name cannot fake punctuation or turn
  // text around, and the page says to tap back if they did not ask for the link. Switching keeps "stay" as the main button.
  // It says the account's display name, since they may never have seen a username we made up.
  const viaLink = async (tok, uid, key, clean) => {
    const c = cookieOf(req, OWN), [cuid, ckey] = c ? await live(env, c) : [];
    if (cuid === uid && ckey === key) return go(clean);
    const y = cleanName((await profOf(tok))?.own) || 'this account';
    const x = cuid ? cleanName((await profOf(c))?.own) || 'this account' : null;
    const fields = { u: tok, to: clean }, back = 'if you did not just ask dimpy or google for this link, tap back.';
    return x
      ? gone(`Switch to ${y}?`, `You are signed in as ${x}. This link is for ${y}. ${back}`, 200, { action: '/signin', fields, label: 'switch', primary: 'alt', alt: { href: '/study', label: `stay as ${x}` } })
      : gone(`Sign in as ${y}?`, `This link opens ${y}'s sets on this browser. ${back}`, 200, { action: '/signin', fields, label: 'sign in', alt: { href: '/', label: 'back to cramdeck' } });
  };
  if (get && url.pathname === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nDisallow: /address\n\nSitemap: ${origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
  if (get && url.pathname === '/sitemap.xml') {
    // Every page meant for search engines, every community deck that is up, and the pages of who published them.
    let decks = [], names = [];
    try { if (env.INDEX) { decks = await listed(env.INDEX); names = await listedNames(env.INDEX, env.OFFICIAL_UIDS); } } catch { /* the rest of the list still goes out */ }
    const urls = ['/', '/new', '/community', '/connect', '/guides', ...GUIDES.map((g) => `/guides/${g.slug}`), '/privacy', '/terms', ...decks.map((id) => `/community/${id}`), ...names.map((x) => `/@${x}`)];
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${origin}${u}</loc></url>`).join('\n')}\n</urlset>\n`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
  }
  // How to add Cramdeck to Claude or ChatGPT (src/connect.js).
  if (get && url.pathname === '/connect') return new Response(connectHtml({ origin, signed: Boolean(cookieOf(req, OWN)), me: await profOf(cookieOf(req, OWN)) }), { headers: INDEXED_HEADERS });
  // The help pages (src/guides.js). An unknown slug falls through to the 404.
  const guide = get && url.pathname.match(/^\/guides(?:\/([a-z0-9-]+))?$/);
  if (guide) {
    const o = { origin, signed: Boolean(cookieOf(req, OWN)), me: await profOf(cookieOf(req, OWN)), nonce: nonce() }, html = guide[1] ? guideHtml(guide[1], o) : guidesHtml(o);
    // A guide with a tool on it runs a script, so it gets the editor's headers, but search engines may list it.
    const tool = GUIDES.find((g) => g.slug === guide[1])?.tool;
    const { 'x-robots-tag': _, ...scripted } = tool ? editorHeaders(o.nonce, Boolean(tool.reads)) : {};
    if (html) return new Response(html, { headers: tool ? scripted : INDEXED_HEADERS });
  }
  // Up to three of the most saved community decks for the front page strip (none if the library is empty or down).
  // The deck TRY_DECK names, if it is set and that deck is up ("try a deck first").
  const tryDeck = async (env) => { try { return (await getDeck(env.INDEX, env.TRY_DECK || ''))?.id; } catch { return undefined; } };
  const topDecks = async (env) => { try { return env.INDEX ? (await search(env.INDEX, '', { official: env.OFFICIAL_UIDS })).slice(0, 3) : []; } catch { return []; } };
  // Signed in on this browser: straight to their sets.
  if (get && url.pathname === '/' && cookieOf(req, OWN)) return go('/study');
  if (get && url.pathname === '/') return new Response(landingHtml({ ...env, GOOGLE_ON: googleOn(env), CLERK_ON: clerkOn(env), TRY_DECK: await tryDeck(env) }, await topDecks(env), GUIDES), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'" } });
  if (url.pathname === '/address' && (get || req.method === 'POST')) {
    const headers = { ...COMMUNITY_HEADERS, 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow, noarchive, nosnippet' }, signed = Boolean(cookieOf(req, OWN));
    if (req.method === 'POST') {
      const f = new URLSearchParams((await req.text()).slice(0, 500));
      if (sameSite(req, env) && await addressOk(env.STATE_KEY, f.get('t'), f.get('s'))) return new Response(addressHtml({ addr: env.MAILING_ADDRESS, signed, show: true }), { headers });
    }
    return new Response(addressHtml({ addr: env.MAILING_ADDRESS, signed, token: await addressToken(env.STATE_KEY) }), { headers });
  }
  if (get && (url.pathname === '/privacy' || url.pathname === '/terms')) return new Response(legalHtml(url.pathname.slice(1), Boolean(cookieOf(req, OWN)), await profOf(cookieOf(req, OWN)), origin), { headers: INDEXED_HEADERS });
  // The two fonts, passed through from Dimpy Labs' site (a page may only load fonts from its own address).
  const font = get && url.pathname.match(/^\/fonts\/(Fraunces|InstrumentSans)\.woff2$/);
  if (font) {
    const r = await fetch(`https://meetdimpy.us/fonts/${font[1]}.woff2`);
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=604800' } });
  }
  if (get && url.pathname.startsWith('/katex/')) return katexAsset(url.pathname.slice(7));
  // The file upload's reader (src/importer.js) and the libraries it loads (src/vendor.js).
  if (get && url.pathname === '/import.js') return new Response(IMPORTER_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
  if (get && url.pathname.startsWith(`${VENDOR}/`)) return vendorAsset(url.pathname.slice(VENDOR.length + 1));
  // Install to home screen (a web app): it opens /study and the sign-in cookie says whose. No token in it.
  if (get && url.pathname === '/study.webmanifest') {
    return new Response(JSON.stringify({ name: 'Cramdeck', short_name: 'cramdeck', start_url: '/study', scope: '/', display: 'standalone',
      background_color: '#FFDCA8', theme_color: '#FFDCA8', icons: [{ src: '/img/study-icon.png', sizes: '180x180', type: 'image/png' }, { src: '/img/study-icon-512.png', sizes: '512x512', type: 'image/png' }] }),
    { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' } });
  }
  const icon = get && url.pathname.match(/^\/img\/study-icon(-512)?\.png$/);
  if (icon || (get && url.pathname === '/favicon.ico')) return new Response(Uint8Array.from(atob(icon?.[1] ? ICON_512 : ICON_180), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=604800' } });
  if (get && url.pathname === '/img/preview.png') return new Response(Uint8Array.from(atob(PREVIEW), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=604800' } });
  const face = get && url.pathname.match(/^\/img\/pfp\/([1-9]\d?)\.jpg$/);
  if (face && AVATARS[face[1] - 1]) return new Response(Uint8Array.from(atob(AVATARS[face[1] - 1]), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=604800' } });
  if (get && url.pathname === '/sw.js') return new Response(SW, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
  // A set page sending its progress (src/studysync.js): only with the owner's study page token, and only for their own set.
  // A student's own AI as a connector (src/mcp.js).
  const ai = await mcpRoute(env, req, url, { op, tellCrew, live, cookieOf, OWN, sameSite, readCapped, tooMany, gone, go, profOf, signIn: clerkOn(env) ? '/signin/clerk' : '/dimpyonboarding' });
  if (ai) return ai;
  const prog = req.method === 'POST' && url.pathname.match(/^\/cards\/([^/]+)\/(progress|teach)$/);
  if (prog) {
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    const t = await readPageLink(env, 'cards', prog[1]);
    let b = null;
    try { b = JSON.parse((await req.text()).slice(0, 200000)); } catch { b = null; }
    const [uid, key] = b ? await who(env, b.o) : [];
    if (!t || !uid || uid !== t.uid) return new Response('Not allowed', { status: 403 });
    const r = await op(env, uid, prog[2] === 'teach' ? { op: 'teach', key, id: t.id, n: b.n, text: b.text } : { op: 'progress', key, id: t.id, prog: b.prog, exam: b.exam, plan: b.plan, mode: b.mode, reset: b.reset, rv: b.rv });
    return r ? Response.json(r, { headers: { 'cache-control': 'no-store' } }) : new Response('Not allowed', { status: 403 });
  }
  // Account settings from the sets page and you (sort order, streak hidden): JSON with the study token.
  if (req.method === 'POST' && url.pathname === '/prefs') {
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    let b = null;
    try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch { b = null; }
    const [uid, key] = b ? await who(env, b.u) : [];
    if (!uid) return new Response('Not allowed', { status: 403 });
    const r = await op(env, uid, { op: 'prefs', key, sort: b.sort, streakOff: b.streakOff, tz: b.tz });
    return r ? Response.json(r, { headers: { 'cache-control': 'no-store' } }) : new Response('Not allowed', { status: 403 });
  }
  // A deck studied in this browser added to the account (src/studysync.js mergeGuest): one deck a request, from the sets
  // page (the study token in the body) or a share link's "save to my sets" (the sign-in cookie).
  if (req.method === 'POST' && url.pathname === '/merge') {
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    const t = await readCapped(req, 1000000);
    if (t === null) return new Response('Too large', { status: 413 });
    let b = null;
    try { b = JSON.parse(t); } catch { b = null; }
    const [uid, key] = b ? await who(env, b.u || cookieOf(req, OWN)) : [];
    if (!uid) return new Response('Not allowed', { status: 403 });
    const r = await op(env, uid, { op: 'merge', key, src: b.src, title: b.title, cards: b.cards, prog: b.prog, exam: b.exam, plan: b.plan });
    // A new copy saved from a short share link (from: its code) adds one to that link, unless it is their own set.
    if (r?.added && /^[a-z0-9]{10}$/.test(b.from)) ctx?.waitUntil((async () => { try { const s = await readShortLink(env.INDEX, b.from); if (s && s.id === b.src && s.uid !== uid) await countShare(env.INDEX, b.from, 'save'); } catch { console.error('share count failed'); } })());
    return r ? Response.json(r, { headers: { 'cache-control': 'no-store' } }) : new Response('Not allowed', { status: 403 });
  }
  // A set or a share link, short (/set/, /s/) or long (/cards/).
  const page = get && url.pathname.match(/^\/(cards|set|s)\/([^/]+)$/);
  if (page) {
    const [, kind, token] = page;
    const share = kind === 's' ? (/^[a-z0-9]{10}$/.test(token) ? await readShortLink(env.INDEX, token) : null) : kind === 'cards' ? await readShareLink(env, token) : null;
    let t = share || (kind === 'cards' ? await readPageLink(env, 'cards', token) : null);
    if (kind === 'set' && /^[0-9a-f]{8}$/.test(token)) {
      const c = cookieOf(req, OWN);
      const [uid, k] = c ? await who(env, c) : [];
      if (!uid) return gone('This set is private', 'Only the person who made it can open this link. Ask them for a share link.', 403);
      const found = await op(env, uid, { op: 'setid', key: k, short: token });
      t = found ? { uid, id: found.id } : null;
    }
    // Ethan, 2026-11-19: "Yes, owner only". A set's own link opens with the owner's study token, from the sign-in
    // cookie, or once from the link Dimpy texts (?o=), which leaves the cookie; anyone else needs a share link.
    const own = t && !share;
    const qo = own ? url.searchParams.get('o') : null;
    const o = own ? qo || cookieOf(req, OWN) : null;
    const [ouid, key] = o ? await who(env, o) : [];
    if (own && ouid !== t.uid) return gone('This set is private', 'Only the person who made it can open this link. Ask them for a share link.', 403);
    const d = t && await op(env, t.uid, { op: 'page', id: t.id, sh: t.sh, key });
    if (!d) return gone('Nothing here', 'This link was deleted, or it was never one.');
    // A link with the token in it (one Dimpy texted, an old bookmark): after the confirm the cookie takes over and the
    // address is clean.
    if (qo) { url.searchParams.delete('o'); return viaLink(qo, ouid, key, url.pathname + url.search); }
    const n = nonce();
    const pub = own && env.INDEX ? await env.INDEX.prepare('SELECT id, subject, saves, hidden FROM library WHERE owner = ? AND set_id = ?').bind(t.uid, t.id).first() : null;
    // who: the account signed in on this browser ('' for none), for the page's holdFor (src/frame.js HOLD_JS). A share
    // link is never added to the viewer's account by itself (PR2-M2): signed in, and not the owner, the page shows
    // "save to my sets". Signed out, the same button keeps the deck here until they sign in (keep).
    const viewer = own ? t.uid : (await who(env, cookieOf(req, OWN)))[0] || '';
    if (share && kind === 's' && viewer !== t.uid && !isBot(req.headers.get('user-agent'))) ctx?.waitUntil(countShare(env.INDEX, token, 'open'));
    return new Response(cardsHtml({ ...d, teach: env.TEACH_BACK === 'on', who: viewer, sid: t.id, ...(own ? { short: `/set/${t.id.slice(0, 8)}`, api: new URL(await pageLink(env, t.uid, 'cards', t.id)).pathname, own: { u: o, id: t.id, back: `/set/${t.id.slice(0, 8)}`, pub }, me: await profOf(o) } : { origin, save: Boolean(viewer) && viewer !== t.uid, keep: !viewer }) }, n), { headers: { ...pageHeaders(n), ...(own ? { 'set-cookie': ownCookie(o) } : {}) } });
  }
  // "log in with dimpy": the number they text Dimpy from goes to Dimpy, which texts a member their study link.
  // Everyone sees the same reply, so the page doesn't tell who has Dimpy. The number is never kept here.
  if (url.pathname === '/dimpyonboarding' && (get || req.method === 'POST')) {
    const headers = { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };
    const ck = clerkOn(env), gg = googleOn(env);
    if (get && ck) return go('/signin/clerk');
    if (get && !env.DIMPY && gg) return go('/signin/google');
    if (get) return new Response(dimpyOnboardingHtml(undefined, gg, ck), { headers });
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    const d = String(new URLSearchParams((await req.text()).slice(0, 2000)).get('phone') || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (!/^\d{10}$/.test(d)) return new Response(dimpyOnboardingHtml('bad', gg, ck), { headers });
    // ponytail: a member's lookup takes longer than a stranger's (Dimpy texts them), so timing could hint at membership; equalize if it matters.
    await dimpy(env, 'login', { phone: `+1${d}` });
    return new Response(dimpyOnboardingHtml('sent', gg, ck), { headers });
  }
  if (get && url.pathname === '/signin/clerk') {
    if (!clerkOn(env)) return gone('Not yet', 'Clerk sign-in is not on yet.');
    const c = cookieOf(req, OWN);
    if (c && (await live(env, c)).length) return go('/study');
    const n = nonce(), mark = cookieOf(req, CLERK_END) || '';
    const del = /^del\.([0-9a-f]{32})$/.exec(mark);
    const end = del ? { del: del[1] } : mark === 'out' ? { out: 1 } : null;
    return new Response(clerkSignInHtml(env, n, end, /^[0-9a-f]{12}$/.test(cookieOf(req, KEEP) || '')), { headers: { ...clerkHeaders(env, n), ...(mark ? { 'set-cookie': clerkEnd('') } : {}) } });
  }
  if (req.method === 'POST' && url.pathname === '/signin/clerk/whose') {
    if (!clerkOn(env)) return new Response('Not found', { status: 404 });
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    if (await tooMany(env, req)) return Response.json({ ok: false }, { status: 429 });
    let b = null;
    try { b = JSON.parse(await readCapped(req, 16384)); } catch { b = null; }
    return Response.json({ ok: Boolean(b?.token) && await clerkIs(env, b.token, b.uid) }, { headers: { 'cache-control': 'no-store' } });
  }
  if (req.method === 'POST' && url.pathname === '/signin/clerk/callback') {
    if (!clerkOn(env)) return new Response('Not found', { status: 404 });
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    if (await tooMany(env, req)) return Response.json({ ok: false, why: 'rate' }, { status: 429, headers: { 'retry-after': '60', 'cache-control': 'no-store' } });
    const t0 = await readCapped(req, 16384);
    if (t0 === null) return new Response('Too large', { status: 413 });
    let b = null;
    try { b = JSON.parse(t0); } catch { b = null; }
    const d = b?.token ? await clerkCallback(env, b.token, b.name, op) : null;
    if (!d) return Response.json({ ok: false }, { status: 401, headers: { 'cache-control': 'no-store' } });
    return Response.json({ ok: true, to: d.fresh ? '/welcome' : '/study' }, { headers: { 'set-cookie': ownCookie(d.u), 'cache-control': 'no-store' } });
  }
  if (get && url.pathname === '/signin/google') return googleOn(env) ? googleStart(env) : gone('Not yet', 'Google sign-in is not on yet.');
  if (get && url.pathname === '/signin/google/callback') {
    const d = googleOn(env) && !url.searchParams.get('error') ? await googleCallback(env, url, cookieOf(req, GS_COOKIE), op) : null;
    if (!d) return go('/', clearGs);
    const h = new Headers({ location: d.fresh ? '/welcome' : '/study', 'cache-control': 'no-store' });
    h.append('set-cookie', ownCookie(d.u));
    h.append('set-cookie', clearGs);
    return new Response(null, { status: 303, headers: h });
  }
  // The community (src/library.js, src/community.js): search, a deck, studying it, and for a signed-in student saving a
  // copy or reporting it. Signed in means the study cookie on this browser.
  const comm = url.pathname.match(/^\/community(?:\/(study\.)?([0-9a-f]{12})(?:\/(save|report|studied))?)?$/);
  if (comm && env.INDEX && (get || req.method === 'POST')) {
    const signed = cookieOf(req, OWN), me = signed && get ? await profOf(signed) : null;
    if (!comm[2]) {
      if (!get) return new Response('Not allowed', { status: 405 });
      const [q, sub, sort] = [url.searchParams.get('q') || '', url.searchParams.get('s') || '', url.searchParams.get('sort') === 'new' ? 'new' : 'saved'];
      const limit = Math.min(Math.max(Number(url.searchParams.get('n')) || 30, 30), 300);
      const rows = await search(env.INDEX, q, { s: sub, sort, limit, official: env.OFFICIAL_UIDS });
      return new Response(communityHtml({ rows: rows.slice(0, limit), more: rows.length > limit, limit, q, s: sub.toLowerCase(), sort, subjects: await subjects(env.INDEX), trend: await trends(env.INDEX), signed: Boolean(signed), me, reported: url.searchParams.has('reported'), origin }), { headers: INDEXED_HEADERS });
    }
    const deck = await getDeck(env.INDEX, comm[2], env.OFFICIAL_UIDS);
    if (!deck) return gone('Not here', 'This deck was taken down, or it was never one.');
    if (get && comm[1] && !comm[3]) { const n = nonce(), wid = signed ? (await who(env, signed))[0] || '' : ''; return new Response(cardsHtml({ title: deck.title, cards: deck.cards, origin, who: wid, guest: !wid, keep: !wid, exit: `/community/${deck.id}`, nav: { signed: Boolean(signed), me, back: { href: `/community/${deck.id}`, label: 'community deck' } } }, n), { headers: pageHeaders(n) }); }
    if (get && !comm[1] && !comm[3]) { const html = deckHtml(deck, { signed: Boolean(signed), me, origin, trend: (await trends(env.INDEX))[deck.id] }); return new Response(html, { headers: deckHeaders(html) }); }
    if (req.method === 'POST' && !comm[1] && comm[3]) {
      if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
      // Someone answered a card in this deck (src/cards.js, once a browser a day). Its own publisher does not count.
      if (comm[3] === 'studied') {
        if (!(await tooMany(env, req)) && !(signed && (await who(env, signed))[0] === deck.owner)) await countStudied(env.INDEX, deck.id).catch((e) => console.error(`studied failed: ${e?.message || ''}`));
        return new Response(null, { status: 204 });
      }
      const [uid, key] = signed ? await live(env, signed) : [];
      if (!uid) return go('/dimpyonboarding', comm[3] === 'save' ? keepCookie(deck.id) : undefined);
      if (comm[3] === 'save') {
        const r = await op(env, uid, { op: 'act', key, act: 'cards_new', copy: true, v: '', title: deck.title, cards: JSON.stringify(deck.cards) });
        if (!r?.ok) return gone('Could not save', r?.why === 'full' ? 'You have 40 sets. Delete one, then save again.' : 'Try saving this deck again.', 409);
        if (r?.ok && uid !== deck.owner) await countSave(env.INDEX, deck.id, uid);
        return go('/study');
      }
      // Email us the first time a deck is reported and when the third report hides it.
      const r = await report(env.INDEX, deck.id, uid);
      if (r && (r.reports === 1 || r.reports === HIDE_AT)) await tellReport(env, { url: `${origin}/community/${deck.id}`, reports: r.reports, hidden: r.hidden });
      return go('/community?reported=1');
    }
    return new Response('Not allowed', { status: 405 });
  }
  // A student's public page (src/person.js). Some apps write the @ as %40. Our own decks say Cramdeck, not whose account
  // they sit in, so they are never on one.
  const pm = get && env.INDEX && url.pathname.match(/^\/(?:@|%40)([a-z0-9_]{3,20})$/i);
  if (pm) {
    const name = pm[1].toLowerCase(), of = await whoseName(env.INDEX, name);
    if (!of) return gone('Nobody here', 'No one has this username right now.');
    if (url.pathname !== `/@${name}`) return go(`/@${name}`);
    const mine = cookieOf(req, OWN), [uid, key] = mine ? await live(env, mine) : [];
    const [me, pic, decks, trend] = await Promise.all([uid ? op(env, uid, { op: 'me', key }) : null, op(env, of, { op: 'pic' }), isOurs(env.OFFICIAL_UIDS, of) ? [] : decksOf(env.INDEX, of), trends(env.INDEX)]);
    // Somebody we gave the name to, with nothing published, never chose to show their picture here.
    const html = personHtml({ name, pic: pic?.given && !decks.length ? null : pic?.pic || null, decks, trend, signed: Boolean(uid), me: me?.profile, mine: uid === of, origin });
    return new Response(html, { headers: decks.length ? INDEXED_HEADERS : COMMUNITY_HEADERS });
  }
  // Is a username free, asked by the "you" page as it is typed (src/studyhome.js).
  if (get && url.pathname === '/me/username' && env.INDEX) {
    const [uid] = cookieOf(req, OWN) ? await live(env, cookieOf(req, OWN)) : [], say = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
    if (!uid) return say({ why: 'out' }, 403);
    if (await tooMany(env, req, false, `name:${uid}`)) return say({ why: 'slow' }, 429);
    const r = await checkUsername(env.INDEX, uid, url.searchParams.get('n'));
    return say(r.why === 'taken' ? { ...r, ideas: await ideasFor(env.INDEX, url.searchParams.get('n').trim().replace(/^@/, '').toLowerCase()) } : r);
  }
  // The username step (src/welcome.js): after signing up, and "pick your own" on /me while they have the one we gave them.
  // What waited for the sign-in (a deck to save, a crew, an AI app) still waits: /study picks it up after.
  if (get && url.pathname === '/welcome') {
    const c = cookieOf(req, OWN), [uid, key] = c ? await live(env, c) : [], p = uid && (await op(env, uid, { op: 'me', key, asked: true }))?.profile;
    if (!p) return go(clerkOn(env) ? '/signin/clerk' : '/dimpyonboarding');
    if (!p.user?.given || p.user.next) return go('/study');
    const n = nonce();
    return new Response(welcomeHtml(p, c, n, origin), { headers: editorHeaders(n, false) });
  }
  // A crew's live round (src/crew-live.js): its page, and the socket under /ws. Members only, like the crew's own page.
  const lm = get && env.INDEX && env.ROUND && url.pathname.match(/^\/crews\/([0-9a-f]{12})\/live(\/ws)?$/);
  if (lm) {
    const [uid, key] = cookieOf(req, OWN) ? await live(env, cookieOf(req, OWN)) : [], ws = Boolean(lm[2]), bad = (status) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
    if (!uid) return ws ? bad(403) : go('/dimpyonboarding');
    if (ws && await tooMany(env, req, false, uid)) return bad(429);
    if (!(await isMember(env.INDEX, lm[1], uid))) return ws ? bad(403) : gone('Not here', 'Only members can open a crew. Ask someone in it for the invite link.');
    if (ws) return liveSocket(req, env, lm[1], uid);
    const n = nonce();
    return new Response(liveHtml({ crew: await getCrew(env.INDEX, lm[1]), origin, nonce: n, prof: (await op(env, uid, { op: 'me', key }))?.profile }), { headers: liveHeaders(n, origin) });
  }
  // Crews (src/crews.js): a signed-in student's own crews, making and joining one, a crew's page and its forms, and a
  // deck to study. Only members open a crew. The invite link shows the crew and a join button. A deck's /count takes how
  // many of its cards the member just got right, for the crew's goal, and which they got right and missed
  // (src/crew-cards.js). /tough is a round of the cards several members missed.
  const cm = url.pathname.match(/^\/crews(?:\/(new)|\/join\/([A-Za-z]{6})|\/([0-9a-f]{12})(?:\/study\.([0-9a-f]{12})(\/count)?|\/(tough)(\/count)?)?)?$/);
  if (cm && env.INDEX && (get || req.method === 'POST')) {
    const db = env.INDEX;
    const signed = cookieOf(req, OWN);
    const [uid, key] = signed ? await live(env, signed) : [];
    const meOf = async () => (await op(env, uid, { op: 'me', key })) || { profile: { name: 'a cramdeck student', own: 'a cramdeck student', pic: null }, sets: [] };
    if (cm[2]) {
      const crew = await crewByCode(db, cm[2].toUpperCase());
      if (!crew) return gone('No crew here', 'This invite link has ended, or it was never one.');
      const members = (await db.prepare('SELECT count(*) AS n FROM crew_members WHERE crew = ?').bind(crew.id).first()).n;
      if (!uid) return new Response(crewJoinHtml(crew, { members, origin }), { headers: { ...COMMUNITY_HEADERS, 'set-cookie': joinCookie(crew.code) } });
      if (await isMember(db, crew.id, uid)) return go(`/crews/${crew.id}`);
      return new Response(crewJoinHtml(crew, { signed: true, members, origin, prof: (await meOf()).profile }), { headers: COMMUNITY_HEADERS });
    }
    if (cm[5] || cm[7]) {
      const say = (status) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
      if (get) return say(405);
      if (!uid || !sameSite(req, env)) return say(403);
      if (await tooMany(env, req, false, uid)) return say(429);
      let b = null;
      try { b = JSON.parse(await readCapped(req, 8000)); } catch { b = null; }
      const decks = cm[5] ? [{ ...b, deck: cm[4] }] : (Array.isArray(b?.decks) ? b.decks : []).filter((d) => /^[0-9a-f]{12}$/.test(d?.deck)).slice(0, TOUGH_SEND);
      for (const d of decks) await countCards(db, cm[3], uid, d.deck, d.n);
      // The goal never waits on the rest: when only this part fails, 202 asks the page to send the card numbers again.
      let left = CARD_SEND;
      const some = (l) => { const r = Array.isArray(l) ? l.slice(0, left) : []; left -= r.length; return r; };
      try { for (const d of decks) await reportCards(db, { crew: cm[3], uid, deck: d.deck, at: d.at, ok: some(d.ok), miss: some(d.miss) }); } catch { console.error('crew cards failed'); return say(202); }
      return say(204);
    }
    if (!uid) return go('/dimpyonboarding');
    if (cm[1]) return new Response(crewNewHtml({ why: url.searchParams.get('why') || '', prof: (await meOf()).profile }), { headers: COMMUNITY_HEADERS });
    if (req.method === 'POST' && !sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    const f = req.method === 'POST' ? new URLSearchParams((await readCapped(req, 40000)) || '') : null; // 30 chapter names of 80 letters fit in any alphabet
    if (!cm[3]) {
      if (!f) return new Response(crewsHtml({ crews: await myCrews(db, uid), why: url.searchParams.get('why') || '', code: (url.searchParams.get('code') || '').slice(0, 8), prof: (await meOf()).profile }), { headers: COMMUNITY_HEADERS });
      const me = { uid, ...(await meOf()).profile };
      if (f.get('act') === 'make') {
        const r = await makeCrew(db, me, f.get('name'));
        if (r.id && f.get('exam')) await setExam(db, r.id, uid, f.get('exam'));
        return go(r.id ? `/crews/${r.id}?tab=invite` : `/crews/new?why=${r.why}`);
      }
      const r = await joinCrew(db, me, f.get('code'));
      return go(r.id ? `/crews/${r.id}` : `/crews?why=${r.why}&code=${String(f.get('code') || '').replace(/[^A-Za-z]/g, '').slice(0, 8)}#join`);
    }
    const id = cm[3];
    if (!(await isMember(db, id, uid))) return gone('Not here', 'Only members can open a crew. Ask someone in it for the invite link.');
    if (!f && (cm[4] || cm[6])) {
      const [crew, deck] = [await getCrew(db, id), cm[4] ? await crewDeck(db, id, cm[4]) : { title: 'tough for this crew', ...await toughCards(db, id) }];
      if (!deck) return gone('Not here', 'This deck was taken out of the crew.');
      if (!deck.cards.length) return go(`/crews/${id}`); // the last tough card was cleared meanwhile
      const n = nonce(), goal = await getGoal(db, id);
      return new Response(cardsHtml({ title: deck.title, cards: deck.cards, who: uid, ...(cm[4] ? { crewAt: deck.at } : { crewSrc: deck.src, sid: `tough-${id}` }), ...(goal && (goal.weekly || goal.done < goal.target) ? { count: 1 } : {}), ...(crew.exam ? { exam: crew.exam } : {}), nav: { signed: true, me: (await meOf()).profile, back: { href: `/crews/${id}`, label: crew.name } } }, n), { headers: pageHeaders(n) });
    }
    if (!f) {
      const data = await crewPage(db, id), n = nonce(), slots = {}, link = `${origin}/crews/join/${data.crew.code}`, mySets = (await meOf()).sets;
      slots.acts = await liveButton(env, id, data.decks);
      await cardSlots(db, data, slots);
      slots.chapters = chaptersHtml(await getChapters(db, id, uid), { crew: data.crew, owner: data.crew.owner === uid, sets: mySets, link, q: url.searchParams, nonce: n }); slots.css = `${slots.css || ''}${CHAPTERS_CSS}`;
      return new Response(crewHtml(data, { me: uid, slots, mySets, link, why: url.searchParams.get('why') || '', tab: url.searchParams.get('tab') || '', nonce: n, prof: (await meOf()).profile }), { headers: pageHeaders(n) });
    }
    const act = f.get('act'), crew = await getCrew(db, id);
    if (/^chap_/.test(act || '')) return go(await chapterAct(db, { crew: id, uid, f, slow: () => tooMany(env, req, false, uid), load: (set) => op(env, uid, { op: 'page', id: set, key }), tell: (title) => tellCrew(env, id, uid, title) }));
    if (act === 'add_deck') {
      const set = await op(env, uid, { op: 'page', id: String(f.get('set') || ''), key });
      const r = await addDeck(db, id, uid, String(f.get('set') || ''), set);
      if (r.why) return go(`/crews/${id}?why=${r.why}`);
      if (r.added) await tellCrew(env, id, uid, r.title);
    }
    if (act === 'save') {
      const deck = await crewDeck(db, id, f.get('deck'));
      if (!deck) return gone('Not here', 'This deck was taken out of the crew.');
      const r = await op(env, uid, { op: 'act', key, act: 'cards_new', copy: true, v: '', title: deck.title, cards: JSON.stringify(deck.cards), exam: crew.exam || '' });
      if (!r?.ok) return gone('Could not save', r?.why === 'full' ? 'You have 40 sets. Delete one, then save again.' : 'Try saving this deck again.', 409);
      return go('/study?why=saved');
    }
    if (act === 'remove_deck') await removeDeck(db, id, uid, String(f.get('deck') || ''));
    if (act === 'exam') { await setExam(db, id, uid, f.get('exam')); return go(`/crews/${id}?tab=invite`); }
    if (act === 'new_link') {
      if (await tooMany(env, req, false, uid)) return go(`/crews/${id}?why=slow&tab=invite`);
      await newCode(db, id, uid, f.get('old'));
      return go(`/crews/${id}?tab=invite`);
    }
    if (act === 'goal') { const r = await setGoal(db, id, uid, f.get('goal'), f.get('weekly') === '1'); if (r.why) return go(`/crews/${id}?why=${r.why}`); }
    if (act === 'goal_end' && f.get('sure') === 'yes') await endGoal(db, id, uid);
    if (act === 'remove') { await removeMember(db, id, uid, f.get('at')); await roundCheck(env, id); return go(`/crews/${id}?tab=members`); }
    if (act === 'leave') { await leave(db, id, uid); await roundCheck(env, id); return go('/crews'); }
    if (act === 'end' && f.get('sure') === 'yes') { await endCrew(db, id, uid); await roundCheck(env, id); return go('/crews'); }
    return go(`/crews/${id}`);
  }
  // Log out (security review 2026-12-01, PR2-H1 and M1): a POST from this site only. The account gets a new study key,
  // so every sign-in and study link for it stops working everywhere. Then the cookie and this browser's copy go.
  // If the new key may not have been saved (an error, a timeout, an answer that is not the account's), it fails closed
  // (PR2 N2): a 503 that keeps the cookie and offers to try again. A null answer means the key was already changed or
  // the account is gone, so that token is dead and the log out goes on.
  if (req.method === 'POST' && url.pathname === '/logout') {
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    const [uid, key] = await who(env, cookieOf(req, OWN));
    let out = null;
    try { if (uid) out = await op(env, uid, { op: 'logout', key }, true); } catch {
      console.error('logout: key not changed');
      return gone('Log out did not finish', 'You are still signed in. Try again.', 503, { action: '/logout', fields: {}, label: 'try again', alt: { href: '/study', label: 'go to your sets' } });
    }
    // An old cookie logs nobody out, so it closes no live round either.
    if (out?.ok) await roundLogout(env, uid).catch(() => console.error('live round: logout failed'));
    return leaveTo(dropOwn, 'out');
  }
  // The sign in confirm (PR2 N1): the only place a texted token becomes the cookie. A POST from this site only, so
  // another site's page can't sign a browser in to an account it picked. to is a clean Cramdeck page, never a token.
  // Rate limited per visitor (P3-I4) before the body is read, and the body is capped (P3-I3).
  if (req.method === 'POST' && url.pathname === '/signin') {
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    if (await tooMany(env, req)) { const r = gone('Too many tries', 'Wait a minute, then open your link again.', 429); r.headers.set('retry-after', '60'); return r; }
    const t0 = await readCapped(req, 2048);
    if (t0 === null) return new Response('Too large', { status: 413 });
    const f = new URLSearchParams(t0);
    const u = f.get('u') || '';
    const [uid] = await live(env, u);
    if (!uid) return expired();
    const t = f.get('to') || '';
    const ok = /^\/(study|me|study\/new|study\/edit\/[0-9a-f]{24}|cards\/[\w.-]{1,160}|set\/[0-9a-f]{8})(\?[\w=&.%-]{0,200})?$/.test(t) && !/[?&][uo]=/.test(t);
    return go(ok ? t : '/study', ownCookie(u));
  }
  // A visitor's own set, made and studied without signing in: the editor (/new) and the set (/new/<id>). The cards stay in
  // their browser and the server never sees them. Signed in, the account's own editor and sets page take over, and the
  // sets page brings along any set kept here.
  const mine = get && url.pathname.match(/^\/new(?:\/([0-9a-f]{12}))?$/);
  if (mine) {
    if ((await who(env, cookieOf(req, OWN)))[0]) return go(mine[1] || url.searchParams.has('edit') ? '/study' : `/study/new${newQuery(url.searchParams)}`);
    const n = nonce();
    if (mine[1]) return new Response(cardsHtml({ title: 'your set', cards: [], device: mine[1], nav: { signed: false, back: { href: '/new', label: 'your sets' } } }, n), { headers: pageHeaders(n, true) });
    const { 'x-robots-tag': _, ...headers } = editorHeaders(n);
    return new Response(editorHtml({}, '', n, null, '', { origin, lost: url.searchParams.get('why') === 'lost' }), { headers });
  }
  // A copy of such a set, put up by its maker's press on share (src/guestshare.js): POST /g makes the link, /g/<code>
  // opens it, and the key only that browser holds updates it (POST /g/<code>) or takes it down (/stop). Anyone can
  // report it. With no table yet, or a database error, making one says so and a link says it is not here.
  const gl = url.pathname.match(/^\/g(?:\/([a-z0-9]{12})(?:\/(stop|report))?)?$/);
  if (gl && (get || req.method === 'POST')) {
    const [, code, act] = gl, down = (e) => { console.error(`guest link failed: ${e?.message || ''}`); return null; };
    if (get) {
      const d = code && !act ? await readGuest(env.INDEX, code).catch(down) : null;
      if (!d) return gone('Nothing here', 'This link has ended, or it was never one.');
      const n = nonce(), viewer = (await who(env, cookieOf(req, OWN)))[0] || '';
      return new Response(cardsHtml({ ...d, who: viewer, save: Boolean(viewer), keep: !viewer, link: code }, n), { headers: pageHeaders(n) });
    }
    if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
    const slow = await tooMany(env, req, !act);
    if (act === 'report') {
      if (slow) return gone('Too many tries', 'Wait a minute, then report it again.', 429);
      const c = cookieOf(req, OWN), [uid] = c ? await live(env, c) : [];
      const r = await reportGuest(env.INDEX, code, uid || '').catch(down);
      if (r && (r.reports === 1 || r.hidden)) await tellReport(env, { url: `${origin}/g/${code}`, reports: r.reports, hidden: r.hidden, what: 'set shared without an account' });
      return gone('Thanks', 'We got your report and will look at that set.', 200);
    }
    const say = (r, status = r.ok ? 200 : 400) => Response.json(r, { status, headers: { 'cache-control': 'no-store' } });
    if (slow) return say({ ok: false, why: 'busy' }, 429);
    const t = await readCapped(req, 1000000);
    if (t === null) return say({ ok: false, why: 'big' }, 413);
    let b = null;
    try { b = JSON.parse(t); } catch { b = null; }
    const r = await (act ? stopGuest(env.INDEX, code, b?.key) : code ? updateGuest(env.INDEX, code, b) : makeGuest(env.INDEX, b)).catch(down);
    return r ? say(r) : say({ ok: false, why: 'off' }, 503);
  }
  // The old GET changes nothing now: to the log out button, or the front page.
  if (get && url.pathname === '/logout') return go(cookieOf(req, OWN) ? '/me' : '/');
  // The sets page, and since the makeover (Ethan, 2026-11-24) "you" (/me) and the editor (/study/new, /study/edit/<id>).
  const sp = url.pathname.match(/^\/(?:study|me|study\/new|study\/edit\/([0-9a-f]{24}))$/);
  if (sp && (get || (req.method === 'POST' && url.pathname === '/study'))) {
    if (req.method === 'POST') {
      if (!sameSite(req, env)) return new Response('Not allowed', { status: 403 });
      const f = new URLSearchParams((await readCapped(req, 3e6)) || ''); // 300 full cards fit in any alphabet
      const u = f.get('u');
      const [uid, key] = await who(env, u);
      if (!uid) return expired();
      if (f.get('act') === 'delete_account') {
        if (f.get('sure') !== 'yes') return go('/study');
        const r = await op(env, uid, { op: 'act', key, act: 'delete_account' });
        if (!r?.deleted) return gone('Not deleted yet', 'Something went wrong and nothing was deleted. Try again in a minute.');
        return r.kind === 'clerk' ? leaveTo(dropOwn, `del.${uid}`) : clearSite(go('/', dropOwn));
      }
      if (f.get('act') === 'username' && await tooMany(env, req, false, `name:${uid}`)) return Response.json({ ok: false, why: 'slow' }, { status: 429, headers: { 'cache-control': 'no-store' } });
      const del = f.get('del') && f.get('act') === 'cards_edit';
      const r = await op(env, uid, { op: 'act', key, act: del ? 'delete' : f.get('act'), v: del ? `cards:${f.get('v')}` : f.get('v'), title: f.get('title'), text: f.get('text'), cards: f.get('cards'), exam: f.get('exam'), off: f.get('off'), days: f.get('days'), subject: f.get('subject'), name: f.get('name'), pic: f.get('pic') });
      // The one-press share (src/frame.js SHARE_JS) asks for the link as JSON; the form alone goes on to /me.
      if (f.get('act') === 'share' && req.headers.get('accept') === 'application/json') return Response.json({ url: r?.url || null }, { status: r?.url ? 200 : 404, headers: { 'cache-control': 'no-store' } });
      // The username form says what went wrong beside the field.
      if (f.get('act') === 'username' && req.headers.get('accept') === 'application/json') return Response.json(r || { ok: false }, { headers: { 'cache-control': 'no-store' } });
      const back = f.get('back'), why = r?.ok === false && /^[a-z]{1,12}$/.test(r.why || '') ? r.why : '';
      const to = /^\/(cards\/[\w.-]{1,160}|set\/[0-9a-f]{8}|me)$/.test(back || '') || (!why && /^\/crews\/[0-9a-f]{12}$/.test(back || '')) ? back : '/study';
      return go(why ? `${to}${to.includes('?') ? '&' : '?'}why=${why}` : to);
    }
    // From a link (?u=), or the sign-in cookie on this browser. An expired cookie is cleared and they land on the front page.
    // With Clerk on, /study itself (the installed app's start page) goes to sign-in instead when nobody is signed in. The
    // cookie is cleared on the way, so the sign-in page cannot send them straight back.
    const u = url.searchParams.get('u') || cookieOf(req, OWN);
    const [uid, key] = await who(env, u);
    const d = uid && await op(env, uid, { op: 'study', key });
    if (!d && !url.searchParams.get('u') && clerkOn(env)) return go('/signin/clerk', u ? dropOwn : undefined);
    if (!d && !url.searchParams.get('u') && u) return go('/', dropOwn);
    if (!d) return expired();
    // A link with the token in it (the one Dimpy texts, an old bookmark or home screen icon): the confirm, then the
    // cookie and the clean address. A crew invite waits in its own cookie for the sets page after.
    if (url.searchParams.get('u')) { url.searchParams.delete('u'); return viaLink(u, uid, key, url.pathname + url.search); }
    // An AI app waiting to be allowed (src/mcp.js) brings them back to its question.
    const waiting = url.pathname === '/study' && cookieOf(req, MCP_COOKIE);
    let want = '';
    try { want = waiting ? decodeURIComponent(waiting) : ''; } catch { want = ''; }
    if (want.startsWith('?')) return go(`/oauth/authorize${want}`, dropReturn);
    const jc = url.pathname === '/study' && cookieOf(req, JOIN);
    if (jc && /^[A-Z]{6}$/.test(jc) && env.INDEX) return go(`/crews/join/${jc}`, dropJoin);
    // Kept like a deck studied before signing in (same src), so one they also studied here stays one set.
    const kc = url.pathname === '/study' && cookieOf(req, KEEP);
    if (kc) {
      const deck = /^[0-9a-f]{12}$/.test(kc) && env.INDEX ? await getDeck(env.INDEX, kc, env.OFFICIAL_UIDS) : null;
      const r = deck && await op(env, uid, { op: 'merge', key, src: deck.id, title: deck.title, cards: deck.cards, prog: {} });
      if (r?.ok && uid !== deck.owner) await countSave(env.INDEX, deck.id, uid);
      return go(r?.ok ? '/study?why=saved' : r?.why === 'full' ? '/study?why=full' : '/study', keepCookie(''));
    }
    // Everyone gets to pick their own username (Ethan, 2026-12-25): an account that never saw the step sees it once, the next
    // time it opens its sets with nothing else waiting.
    if (url.pathname === '/study' && !url.search && !d.asked && d.profile?.user?.given && !d.profile.user.next) return go('/welcome');
    const n = nonce();
    const set = sp[1] ? (d.sets || []).find((x) => x.id === sp[1]) : null;
    if (sp[1] && !set) return go('/study');
    // A full account is told before typing a set, not after: saving a 41st is refused (src/account.js).
    if (url.pathname === '/study/new' && (d.sets || []).length >= 40) return go('/study?why=full');
    const back = url.searchParams.get('back');
    if (url.pathname === '/me' && d.shares?.length) { const c = await shareCounts(env.INDEX, uid); d.shares = d.shares.map((s) => ({ ...s, ...c[s.sh] })); }
    const html = url.pathname === '/me' ? meHtml(d, u, n) : url.pathname === '/study' ? studyHomeHtml(d, u, n) : editorHtml(d, u, n, set, /^\/(cards\/[\w.-]{1,160}|set\/[0-9a-f]{8}|crews\/[0-9a-f]{12})$/.test(back || '') ? back : '');
    return new Response(html, { headers: { ...editorHeaders(n, /^\/study\/(new|edit)/.test(url.pathname)), 'set-cookie': ownCookie(u) } });
  }
  return null;
}
