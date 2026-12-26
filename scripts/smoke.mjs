// A click-through of the real pages in headless Chrome (Ethan, 2026-11-24: "go ahead get it done"): what the HTML tests
// cannot see, because it runs in the browser. Run with `npm run smoke`. It starts its own Cramdeck on the test world
// (test/fakes.mjs: fake Dimpy, in-memory storage) on a free port, drives Chrome over its DevTools protocol (no packages),
// and prints ok or FAIL per step. Needs Chrome: set CHROME to its path if it is not in the usual place.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROMES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
const chromePath = CHROMES.find((p) => existsSync(p));
if (!chromePath) { console.log('smoke: no Chrome found. Set CHROME to its path.'); process.exit(2); }

// The server first, so set links carry its port.
let w, rae, sam, gia;
const posts = []; // every path a page posted to
const server = createServer(async (req, res) => {
  const as = { '/as/rae': rae, '/as/sam': sam, '/as/gia': gia }[req.url];
  if (as) { res.writeHead(302, { location: `/study?u=${as}` }); return res.end(); }
  const chunks = []; for await (const c of req) chunks.push(c);
  if (req.method === 'POST') posts.push(req.url);
  const r = await w.worker.fetch(new Request(`${base}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), w.env, { waitUntil() {} });
  const h = Object.fromEntries(r.headers); delete h['content-encoding'];
  if (r.headers.getSetCookie().length) h['set-cookie'] = r.headers.getSetCookie();
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://localhost:${server.address().port}`;

// The world: Rae and Gia are Clerk accounts; Sam is a Dimpy member. All sign-ins use local fakes.
const realFetch = globalThis.fetch;
const { world, B, CLERK_KEYS, mockClerkSignIn } = await import('../test/fakes.mjs');
w = await world({ PUBLIC_URL: base, ...CLERK_KEYS });
globalThis.fetch = realFetch;
const link = async (uid, name) => new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');
rae = (await mockClerkSignIn(w, 'user_rae', 'Rae')).u; sam = await link(B, 'Sam');
gia = (await mockClerkSignIn(w, 'user_gia', 'Gia')).u;
const form = (path, f, u) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', cookie: `__Host-o=${u}` }, body: new URLSearchParams(f) });
const cards = (n, w0) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ front: `${w0} ${i + 1}`, back: `meaning of ${w0} ${i + 1}` })));
await form('/study', { u: rae, act: 'cards_new', v: '', title: 'Bio cells', cards: cards(6, 'cell') }, rae);
await form('/study', { u: rae, act: 'cards_new', v: '', title: 'Chem basics', cards: cards(4, 'atom') }, rae);
const raeHome = await (await w.req('/study', { headers: { cookie: `__Host-o=${rae}` } })).text();
const bioId = raeHome.match(/data-more="([0-9a-f]{24})" aria-label="more for Bio cells"/)[1];
await form('/study', { u: rae, act: 'publish', v: bioId, subject: 'bio 101' }, rae);
const crew = (await form('/crews', { act: 'make', name: 'Smoke crew' }, rae)).headers.get('location').split('?')[0];
const code = (await (await w.req(crew, { headers: { cookie: `__Host-o=${rae}` } })).text()).match(/<span class="code">([A-Z]{6})</)[1];
await form('/crews', { act: 'join', code }, sam);



// Chrome, headless, its own profile; one page driven over the DevTools socket.
const profile = mkdtempSync(join(tmpdir(), 'cramdeck-smoke-'));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank']);
let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ }
}
const sock = new WebSocket(wsUrl);
await new Promise((r) => sock.addEventListener('open', r));
let seq = 0; const waits = new Map(); let onLoad = null;
sock.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } else if (m.method === 'Page.loadEventFired' && onLoad) { const f = onLoad; onLoad = null; f(); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++seq; waits.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
// Every page notes whether the browser ran a view transition when it was first shown (page to page motion).
await send('Page.addScriptToEvaluateOnNewDocument', { source: "addEventListener('pagereveal',(e)=>{try{sessionStorage.setItem('vt',e.viewTransition?'yes':'no')}catch(_){}})" });

// js: run code in the page and return its value. go: open a path (a texted link's sign in or switch confirm is clicked
// through, as the student would). act: run code that navigates, and wait for the new page.
const js = async (code) => {
  const r = await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`${r.result.exceptionDetails.exception?.description || 'page error'} on ${(await send('Runtime.evaluate', { expression: 'location.pathname+" "+document.readyState+" "+document.title', returnByValue: true })).result?.result?.value}`);
  return r.result?.result?.value;
};
const loaded = () => new Promise((r) => { onLoad = r; });
// A page that never loads is a FAIL with where it stopped, not a hang.
const act = async (code) => {
  const l = loaded(); await js(code);
  let t; const late = new Promise((r) => { t = setTimeout(r, 8000, 'late'); });
  if ((await Promise.race([l, late])) === 'late') { onLoad = null; throw new Error(`no page load: ${await js('return location.href+" | "+(document.getElementById("toast")?.textContent||"")+" | "+document.title')}`); }
  clearTimeout(t); await sleep(150);
};
const go = async (path) => {
  const l = loaded(); await send('Page.navigate', { url: base + path }); await l; await sleep(150);
  if (await js('return Boolean(document.querySelector(\'form[action="/signin"]\'))')) await act('document.querySelector(\'form[action="/signin"]\').requestSubmit()');
};
let failed = 0;
// ONLY="part of a name" runs just the steps it is in; "one|another" for more than one.
const check = async (name, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split('|').some((x) => name.includes(x))) return;
  try { const v = await fn(); if (v === true) console.log(`ok    ${name}`); else { failed++; console.log(`FAIL  ${name}: ${JSON.stringify(v)}`); } } catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); }
};
const $ = 'const $=(x)=>document.getElementById(x),q=(s)=>document.querySelector(s),qa=(s)=>[...document.querySelectorAll(s)];';

try {
  await go('/as/rae');
  await check('sets page lists the two sets', async () => (await js(`${$}return qa('a.tt').map((a)=>a.textContent).sort().join('|')`)) === 'Bio cells|Chem basics' || 'wrong sets');
  await check('the texted link lands on a clean address and no link carries a token', async () => {
    const r = await js(`${$}return [location.pathname+location.search,qa('a[href]').filter((a)=>/[?&][ou]=/.test(a.getAttribute('href'))).length,q('link[rel=manifest]').getAttribute('href')].join('|')`);
    return r === '/study|0|/study.webmanifest' || r;
  });
  await check('sort by name puts Bio first and is saved to the account', async () => {
    await js(`${$}q('[data-sort=name]').click();await new Promise((r)=>setTimeout(r,300));`);
    await go('/study');
    return (await js(`${$}return [qa('a.tt')[0].textContent,q('[data-sort=name]').getAttribute('aria-pressed')].join('|')`)) === 'Bio cells|true' || 'not kept';
  });
  await check('the ··· menu opens with open, share, edit, delete', async () => (await js(`${$}qa('[data-more]')[0].click();return $('moreDlg').open&&qa('#menuMain a.b2, #menuMain button.b2').length===4`)) || 'menu not open');
  await check('share from the menu makes a link listed on you', async () => {
    // One press: the share sheet (a stand-in here) gets the short link and a ready line. A second press sends the same link.
    const r = await js(`${$}const sent=[];Object.defineProperty(navigator,'share',{configurable:true,value:async(d)=>{sent.push(d)}});for(let k=0;k<2;k++){qa('[data-more]')[0].click();$('mShare').click();await new Promise((r)=>setTimeout(r,400))}return sent`);
    if (r.length !== 2 || r[0].url !== r[1].url || !/\/s\/[a-z0-9]{10}$/.test(r[0].url) || !/: \d flashcards, free to study, no sign-up$/.test(r[0].text)) return r;
    await go('/me');
    return (await js(`${$}return qa('.share [data-copy]').length===1`)) || 'no link on /me';
  });
  await check('a tile click opens the set overview', async () => {
    await go('/study');
    await act(`${$}const t=qa('article.set').find((a)=>a.textContent.includes('Chem'));t.querySelector('.meta').dispatchEvent(new MouseEvent('click',{bubbles:true}));t.querySelector('a.tt').click();`);
    return (await js(`${$}return !$('ov').hidden&&q('.top h1').textContent==='Chem basics'`)) || 'not the overview';
  });
  await check('study opens the focus screen, the gear sheet works, close returns to the overview', async () => {
    const r = await js(`${$}$('go').click();await new Promise((r)=>setTimeout(r,200));const st=!$('st').hidden&&location.search==='?m=flashcards'||[$('st').hidden,location.search].join(' ');$('gear').click();const g=$('gearDlg').open;$('gearDlg').close();$('close').click();await new Promise((r)=>setTimeout(r,300));return [st,g,!$('ov').hidden].join('|')`);
    return r === 'true|true|true' || r;
  });
  // Motion (Ethan, 2026-12-21: "make the transitions on cramdeck more appealing"): study fades in through a view
  // transition and the card rises, closing fades back, reduced motion swaps at once, and pages change with a transition.
  await check('study fades in through a view transition and the card rises; close fades back', async () => {
    const r = await js(`${$}let n=0;const o=document.startViewTransition.bind(document);document.startViewTransition=(f)=>{n++;return o(f)};
      $('go').click();await new Promise((r)=>setTimeout(r,90));const rising=$('card').getAnimations().length>0,fade=document.getAnimations().some((a)=>String(a.effect&&a.effect.pseudoElement).includes('view-transition'));
      await new Promise((r)=>setTimeout(r,500));const shown=!$('st').hidden&&$('ov').hidden;$('close').click();await new Promise((r)=>setTimeout(r,700));
      return [n,rising,fade,shown,!$('ov').hidden&&$('st').hidden].join('|')`);
    return r === '2|true|true|true|true' || r;
  });
  await check('reduced motion swaps screens at once, with no view transition', async () => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const r = await js(`${$}let n=0;const o=document.startViewTransition.bind(document);document.startViewTransition=(f)=>{n++;return o(f)};
      $('go').click();const at=!$('st').hidden,anim=$('card').getAnimations().length;$('close').click();await new Promise((r)=>setTimeout(r,300));
      return [n,at,anim,!$('ov').hidden].join('|')`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    return r === '0|true|0|true' || r;
  });
  await check('a page to page change runs a view transition', async () => (await js(`return sessionStorage.getItem('vt')`)) === 'yes' || 'none');
  await check('a flashcards round ends with the missed cards and a next step', async () => {
    const r = await js(`${$}$('go').click();await new Promise((r)=>setTimeout(r,200));for(let k=0;k<20&&$('done').style.display!=='block';k++){(k===0?$('again'):$('got')).click();await new Promise((r)=>setTimeout(r,260))}
      return [$('dh').textContent,$('missedList').querySelectorAll('.mrow').length,$('nextMode').textContent].join('|')`);
    return r === 'you knew 3 of 4|1|next: learn' || r;
  });
  await check('next: learn switches mode and shows four choices', async () => (await js(`${$}$('nextMode').click();await new Promise((r)=>setTimeout(r,200));return location.search==='?m=learn'&&$('opts').children.length===4&&$('rvChip').hidden`)) || 'no learn');
  await check('the exam plan saves to the account and comes back after clearing this browser', async () => {
    await js(`${$}$('close').click();await new Promise((r)=>setTimeout(r,200));$('examIn').value='2031-01-10';$('examIn').dispatchEvent(new Event('change'));$('planBtn').click();$('days').children[0].click();await new Promise((r)=>setTimeout(r,1800));`);
    const path = await js('return location.pathname');
    await js('localStorage.clear()');
    await go(path); // reopened with only the sign-in cookie, as a new signed-in device would
    await sleep(800);
    return (await js(`const k=Object.keys(localStorage).find((k)=>k.endsWith('-plan'));return JSON.stringify(k?JSON.parse(localStorage.getItem(k)).days:Object.keys(localStorage))`)) === '[0,1,1,1,1,1,1]' || 'plan not back';
  });
  // Review in flashcards, on Bio cells (6 new cards, no exam date): keys, the four grades with their intervals, undo,
  // the almost done panel, and back to the two buttons.
  await check('review: four grades with intervals, keys, undo, almost done, and off again', async () => {
    await go('/study');
    await act(`${$}qa('article.set').find((a)=>a.textContent.includes('Bio cells')).querySelector('a.tt').click();`);
    const key = (k, o = {}) => `document.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',bubbles:true,...${JSON.stringify(o)}}));`;
    const pause = 'await new Promise((r)=>setTimeout(r,300));';
    const st = `const S=JSON.parse(localStorage.getItem(K)||'{}');`;
    const steps = [
      // new cards are not due: the overview says 0 due and how many are new
      [`return $('oDue').textContent+'|'+$('oMin').textContent`, '0 due|nothing due. 6 new cards to learn.'],
      [`$('go').click();await new Promise((r)=>setTimeout(r,200));return [$('rvChip').getAttribute('aria-pressed'),!$('btns').hidden].join()`, 'false,true'],
      [`$('rvChip').click();return [$('rvChip').getAttribute('aria-pressed'),!$('showRow').hidden,$('grades').hidden,document.activeElement.id,$('back').getAttribute('aria-hidden')].join()`, 'true,true,true,showA,true'],
      [`${key('3')}return String($('grades').hidden)`, 'true'],
      [`${key(' ')}return qa('.grade .iv').map((e)=>e.textContent).join(' ')+'|'+$('back').hasAttribute('aria-hidden')`, '1m 6m 10m 8d|false'],
      [`${key(' ', { repeat: true })}${key('3', { repeat: true })}return $('pos').textContent`, '1 of 6'],
      // again, hard and easy by tap; good with space pressed again on the answer (Anki style)
      [`for(const g of [1,2,3,4]){if($('grades').hidden)$('showA').click();if(g===3){${key(' ')}}else q('.grade[data-g="'+g+'"]').click();${pause}}${st}return [0,1,2,3].map((n)=>S[n].g).join()+'|'+$('pos').textContent`, '1,2,3,4|5 of 9'],
      [`${key('z')}${pause}${st}return [S[3].s===undefined,JSON.stringify(S[3].log.at(-1)[1]),!$('grades').hidden,$('pos').textContent,document.activeElement.id,$('grades').dataset.pick===undefined].join()`, 'true,0,true,4 of 9,grades,true'],
      // after undo, space grades good, the same as after show answer
      [`${key(' ')}${pause}${st}return [S[3].g,$('pos').textContent].join()`, '3,5 of 10'],
      // a card that changed since (here as if a sync replayed another device's review into it) can't be undone
      [`const o=S[3].s;S[3].s=o+1;${key('z')}${pause}S[3].s=o;return [S[3].g,$('sr').textContent].join()`, "3,can't undo. that card changed."],
      [`for(let k=0;k<3;k++){if($('grades').hidden)$('showA').click();q('.grade[data-g="4"]').click();${pause}}return [$('dh').textContent,$('more').textContent,/[<]/.test($('dp').textContent)].join()`, 'almost done.,show it now,false'],
      [`$('more').click();return String(!$('showRow').hidden)`, 'true'],
      [`$('rvChip').click();return [$('rvChip').getAttribute('aria-pressed'),!$('btns').hidden,$('undo').getAttribute('aria-disabled')].join()`, 'false,true,true'],
    ];
    for (const [k, [code, want]] of steps.entries()) { const got = await js(`${$}${code}`); if (got !== want) return `step ${k + 1}: ${got}`; }
    return true;
  });
  // "browse cards" on Review's two end panels opens the whole set to flip through: previous and next only move, so no
  // card's schedule changes. The set is opened again first, so the flashcards list was built with nothing due, as it
  // is for a student coming back to a set they have studied.
  await check('review: browse cards only flips, from both end panels, and changes no schedule', async () => {
    const path = await js('return location.pathname');
    const reopen = async () => { await sleep(1500); await go(`${path}?m=flashcards`); await sleep(800); await js(`${$}if($('rvChip').getAttribute('aria-pressed')!=='true')$('rvChip').click()`); };
    const seen = () => js(`${$}return [$('rvChip').getAttribute('aria-pressed'),$('pos').textContent,!$('btns').hidden,$('done').style.display,$('again').firstChild.data,$('got').firstChild.data,$('againIn').textContent+$('gotIn').textContent,$('again').disabled].join()`);
    // every card as saved in this browser, stars left out
    const saved = () => js(`const S=JSON.parse(localStorage.getItem(K)||'{}');return Object.keys(S).sort().map((n)=>{const {star,...r}=S[n];return n+JSON.stringify(r)}).join('|')`);
    const tick = 'await new Promise((r)=>setTimeout(r,260));';
    const arrow = (k) => `document.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',bubbles:true}));`;
    await reopen();
    const end = await js(`${$}for(let k=0;k<8&&!($('done').style.display==='block'&&$('dh').textContent==='done for now.');k++){if($('done').style.display==='block')$('more').click();if($('grades').hidden)$('showA').click();q('.grade[data-g="4"]').click();await new Promise((r)=>setTimeout(r,300))}
      return [$('dh').textContent,$('rvB').hidden].join()`);
    if (end !== 'done for now.,false') return end;
    await sleep(1500); // the last grades have synced
    const before = await saved();
    await js(`${$}$('rvB').click()`);
    const a = await seen();
    if (a !== 'false,1 / 6,true,none,previous,next,,true') return `done for now: ${a}`;
    const moved = await js(`${$}const out=[];$('card').click();out.push($('card').classList.contains('on'));
      $('got').click();${tick}out.push($('pos').textContent);
      ${arrow('ArrowRight')}${tick}out.push($('pos').textContent);
      $('side').click();out.push($('pos').textContent,$('again').disabled,$('side').textContent);$('side').click();
      ${arrow('ArrowLeft')}${tick}out.push($('pos').textContent);
      $('star').click();out.push($('star').className);$('star').click();
      $('again').click();${tick}out.push($('pos').textContent);
      for(let k=0;k<6;k++){$('got').click();${tick}}
      out.push($('done').style.display,$('dh').textContent);return out.join()`);
    if (moved !== 'true,2 / 6,3 / 6,3 / 6,false,answer with: term,2 / 6,star on,1 / 6,block,all caught up') return `browsing: ${moved}`;
    if ((await saved()) !== before) return 'browsing changed a schedule';
    const back = await js(`${$}$('all').click();return [$('again').firstChild.data,$('got').firstChild.data,/^back /.test($('gotIn').textContent)].join()`);
    if (back !== 'still learning,know it,true') return `study all again: ${back}`;
    await reopen();
    const nd = await js(`${$}const v=[$('dh').textContent,$('more').textContent].join();$('more').click();return v`);
    if (nd !== 'nothing due right now.,browse cards') return nd;
    const b = await seen();
    return b === 'false,1 / 6,true,none,previous,next,,true' || `nothing due: ${b}`;
  });
  // Match after a Review end panel: its own end panel, with next and back to the set, not Review's.
  await check('match after a review end panel ends with its own panel', async () => {
    const r = await js(`${$}$('rvChip').click();for(let k=0;k<20&&$('done').style.display!=='block';k++){if($('grades').hidden)$('showA').click();q('.grade[data-g="4"]').click();await new Promise((r)=>setTimeout(r,300))}
      const rvd=$('done').classList.contains('rvd');$('gear').click();q('#games [data-m=match]').click();await new Promise((r)=>setTimeout(r,200));
      const tiles=qa('#grid .tile');for(const n of new Set(tiles.map((t)=>t.dataset.n))){tiles.filter((t)=>t.dataset.n===n).forEach((t)=>t.click())}await new Promise((r)=>setTimeout(r,300));
      const vis=(x)=>getComputedStyle($(x)).display!=='none'&&!$(x).hidden;return [rvd,$('done').classList.contains('rvd'),vis('nextMode'),vis('toSet'),vis('rvB'),$('more').textContent].join()`);
    return r === 'true,false,true,true,false,play again' || r;
  });
  await check('the editor previews a pasted list and saves it', async () => {
    await go('/study/new?paste=1');
    const prev = await js(`${$}$('title').value='Pasted';$('pasteText').value='a - one\\nb: two\\nnope';$('pasteText').dispatchEvent(new Event('input'));return $('prev').querySelector('b').textContent+'|'+$('saveBtn').textContent`);
    if (prev !== '2 cards found, 1 line skipped (no term and definition)|save 2 cards') return prev;
    await act(`${$}$('editor').requestSubmit();`);
    return (await js(`${$}return qa('a.tt').some((a)=>a.textContent==='Pasted')`)) || 'not saved';
  });
  await check('community filters narrow to a subject', async () => {
    await go('/community');
    await act(`${$}q('details.filt').open=true;q('#fs').value='bio 101';q('form.find').requestSubmit();`);
    return (await js(`${$}return location.search.includes('s=bio')&&qa('.deck').length===1&&!!q('.active')`)) || 'filter not applied';
  });
  // The crew forms, as the maker (Rae) and a member (Sam).
  await check('crew: add a deck', async () => {
    await go(crew);
    await act(`${$}const f=q('input[name=act][value=add_deck]').form;f.querySelector('select').selectedIndex=0;f.requestSubmit();`);
    return (await js(`${$}return qa('input[name=act][value=remove_deck]').length===1`)) || 'no deck';
  });
  await check('crew: a member saves a copy', async () => {
    await go('/as/sam'); await go(crew);
    await act(`${$}q('input[name=act][value=save]').form.requestSubmit();`);
    return (await js(`${$}return location.pathname==='/study'&&qa('a.tt').length===1`)) || 'no copy';
  });
  await check('crew: the maker takes the deck out', async () => {
    await go('/as/rae'); await go(crew);
    await act(`${$}q('input[name=act][value=remove_deck]').form.requestSubmit();`);
    return (await js(`${$}return qa('input[name=act][value=remove_deck]').length===0`)) || 'still there';
  });
  await check('crew: the maker removes a member', async () => {
    await act(`${$}q('input[name=act][value=remove]').form.requestSubmit();`);
    return (await js(`${$}return !document.body.textContent.includes('Sam')`)) || 'Sam still listed';
  });
  await check('crew: a member rejoins with the invite link join button and can leave', async () => {
    await go('/as/sam'); await go(`/crews/join/${code}`);
    await act(`${$}q('input[name=act][value=join]').form.requestSubmit();`);
    await act(`${$}q('input[name=act][value=leave]').form.requestSubmit();`);
    return (await js(`${$}return location.pathname==='/crews'`)) || 'did not leave';
  });
  await check('crew: the maker ends the crew from its confirm panel', async () => {
    await go('/as/rae'); await go(crew);
    await act(`${$}q('details.endc').open=true;q('input[name=act][value=end]').form.requestSubmit();`);
    return (await js(`${$}return location.pathname==='/crews'&&!document.body.textContent.includes('Smoke crew')`)) || 'crew still there';
  });
  // Accounts for all: a guest studies a community deck, signs in with Clerk, and it is in their account on every
  // device; log out leaves nothing; another account signing in on the same browser starts clean.
  const deckId = (await w.env.INDEX.prepare('SELECT id FROM library').first()).id;
  const keys = `return Object.keys(localStorage).sort().join(' ')`;
  const tile = `${$}const t=qa('article.set').find((a)=>a.textContent.includes('Bio cells'));return t?[...t.querySelectorAll('.meta span')].map((s)=>s.textContent).join('|'):'no tile'`;
  await check('front page: try a deck first opens on a card, and keeps nothing by opening', async () => {
    await send('Network.clearBrowserCookies');
    await go('/'); await js('localStorage.clear()');
    await act(`${$}q('a.try').click();`);
    await sleep(800);
    const at = await js(`${$}return location.pathname+location.search+' '+$('ov').hidden+' '+$('st').hidden`), k = await js(keys);
    return (at === `/community/study.${deckId}?m=flashcards true false` && !/-d( |$)/.test(k)) || `${at} / ${k}`;
  });
  await check('community deck: the top card flips, and "study it" opens the flashcards signed out', async () => {
    // Reduced motion: Edge can keep this tab hidden, and a hidden tab runs no animation.
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Network.clearBrowserCookies'); await go(`/community/${deckId}`);
    const f = await js(`${$}const v=()=>getComputedStyle(q('.face.b')).visibility,a=v();q('.fcard .ft').click();await new Promise((r)=>setTimeout(r,100));return [a,v(),q('.btns .btn').getBoundingClientRect().bottom<664].join()`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await act(`${$}q('.btns .btn').click();`);
    const s = await js(`${$}return !$('st').hidden&&$('ov').hidden&&location.search==='?m=flashcards'`);
    return (f === 'hidden,visible,true' && s === true) || `${f} / ${s}`;
  });
  await check('community deck: closing study goes back to the deck page, from its own button and from the front page', async () => {
    await act(`${$}$('close').click();`); await sleep(500);
    const a = await js('return location.pathname+location.search');
    await go('/'); await act(`${$}q('a.try').click();`); await sleep(500);
    await act(`${$}$('close').click();`); await sleep(500);
    const b = await js(`${$}return location.pathname+location.search+' '+Boolean(q('form[action$="/save"]'))`);
    return (a === `/community/${deckId}` && b === `/community/${deckId} true`) || `${a} / ${b}`;
  });
  await check('accounts: a guest studies a community deck and keeps a copy to merge', async () => {
    await send('Network.clearBrowserCookies');
    await go('/'); await js('localStorage.clear()');
    await go(`/community/study.${deckId}`);
    await js(`${$}$('go').click();await new Promise((r)=>setTimeout(r,200));for(let k=0;k<2;k++){$('got').click();await new Promise((r)=>setTimeout(r,300))}`);
    const k = await js(keys);
    return (k.includes(`dimpy-cards-${deckId}-d`) && !k.includes('cd-who')) || k;
  });
  await check('accounts: signing in with Clerk merges it into the account', async () => {
    await go('/as/gia'); await sleep(1500);
    const t = await js(tile), k = await js(keys);
    return (t === '2 of 6 known|0 due|4 new' && !/-d( |$)/.test(k)) || `${t} / ${k}`;
  });
  await check('accounts: a second device sees the same set and the same due count', async () => {
    await js('localStorage.clear()'); await go('/as/gia');
    const t = await js(tile);
    if (t !== '2 of 6 known|0 due|4 new') return t;
    await act(`${$}qa('article.set').find((a)=>a.textContent.includes('Bio cells')).querySelector('a.tt').click();`);
    await sleep(800);
    return (await js(`${$}return $('oDue').textContent`)) === '0 due' || 'oDue wrong';
  });
  await check('accounts: log out leaves no storage, no cache and no sets', async () => {
    await go('/me');
    await act(`${$}q('form[action="/logout"]').requestSubmit();`);
    const left = await js('return localStorage.length+"|"+(await caches.keys()).length');
    if (left !== '0|0') return left;
    await go('/study');
    if (!(await js('return !document.body.textContent.includes("Bio cells")'))) return 'sets still shown';
    await go('/as/gia'); // the old token died at log out
    if (!(await js('return document.body.textContent.includes("Link expired")'))) return 'old link still works';
    gia = (await mockClerkSignIn(w, 'user_gia', 'Gia')).u; // signed in fresh for the next check
    return true;
  });
  await check('accounts: a log out that did not finish keeps everything; trying again logs out and wipes', async () => {
    await go('/as/gia');
    await act(`${$}qa('article.set').find((a)=>a.textContent.includes('Bio cells')).querySelector('a.tt').click();`);
    await sleep(500);
    await go('/me');
    const before = await js(keys), cBefore = await js('return (await caches.keys()).length');
    if (!before.includes('cd-who') || !before.includes('dimpy-cards-')) return `nothing to keep: ${before}`;
    // The account's log out breaks (as in test/logout-test.mjs), so the server answers its 503.
    const real = w.env.ACCOUNT.get;
    w.env.ACCOUNT.get = (id) => { const obj = real(id); return { fetch: async (rq) => ((await rq.clone().json()).op === 'logout' ? Promise.reject(new Error('down')) : obj.fetch(rq)) }; };
    const err = console.error; console.error = () => {};
    let shown, kept, cKept;
    try {
      await js(`${$}q('form[action="/logout"]').requestSubmit();`);
      await sleep(1000);
      shown = await js(`${$}return location.pathname+'|'+q('h1').textContent+'|'+Boolean(q('form[action="/logout"]'))`);
      kept = await js(keys); cKept = await js('return (await caches.keys()).length');
    } finally { console.error = err; w.env.ACCOUNT.get = real; }
    if (shown !== '/me|Log out did not finish|true') return `not the retry page: ${shown}`;
    if (kept !== before || cKept !== cBefore) return `lost: ${kept} (${cKept} caches, was ${cBefore})`;
    await act(`${$}q('form[action="/logout"]').requestSubmit();`);
    const r = await js('return location.pathname+"|"+localStorage.length+"|"+(await caches.keys()).length');
    gia = (await mockClerkSignIn(w, 'user_gia', 'Gia')).u; // signed in fresh for the next check
    return r === '/|0|0' || r;
  });
  await check('accounts: another account signing in wipes the first one first', async () => {
    await go('/as/gia');
    await act(`${$}qa('article.set').find((a)=>a.textContent.includes('Bio cells')).querySelector('a.tt').click();`);
    await sleep(500);
    await go('/as/sam');
    const k = await js(keys), who = await js("return localStorage.getItem('cd-who')");
    return (!k.includes('dimpy-cards-') && who === B) || `${k} / ${who}`;
  });
  await check('accounts: a share link is added only from "save to my sets"', async () => {
    // Rae shares a new set; Sam (signed in on this browser) studies it from the link.
    const r2 = (await mockClerkSignIn(w, 'user_rae', 'Rae')).u;
    await form('/study', { u: r2, act: 'cards_new', v: '', title: 'Share me', cards: cards(3, 'ion') }, r2);
    const id = (await (await w.req('/study', { headers: { cookie: `__Host-o=${r2}` } })).text()).match(/data-more="([0-9a-f]{24})" aria-label="more for Share me"/)[1];
    await form('/study', { u: r2, act: 'share', v: `cards:${id}`, days: '7' }, r2);
    const share = new URL((await (await w.req('/me', { headers: { cookie: `__Host-o=${r2}` } })).text()).match(/data-copy="([^"]+)"/)[1], base).pathname;
    await go(share);
    await js(`${$}$('go').click();await new Promise((r)=>setTimeout(r,200));$('got').click();await new Promise((r)=>setTimeout(r,300))`);
    let k = await js(keys);
    if (/-d( |$)/.test(k)) return `guest copy kept: ${k}`;
    await go('/study'); await sleep(1500);
    const sm = `${$}const t=qa('article.set').find((a)=>a.textContent.includes('Share me'));return t?[...t.querySelectorAll('.meta span')].map((s)=>s.textContent).join('|'):'no tile'`;
    if ((await js(sm)) !== 'no tile') return 'added by itself';
    await go(share);
    await act(`${$}$('saveBtn').click();`);
    const [p, t] = [await js('return location.pathname'), await js(sm)];
    k = await js(keys);
    // The link it was saved from says so on Rae's list (opens: headless Chrome counts as a bot).
    const told = (await (await w.req('/me', { headers: { cookie: `__Host-o=${r2}` } })).text()).includes('<br>saved 1 time<');
    return (p === '/study' && t === '1 of 3 known|0 due|2 new' && !k.includes(`dimpy-cards-${id}`) && told) || `${p} / ${t} / ${k} / ${told}`;
  });
  // Without an account (Ethan, 2026-12-22): make a set, study it, edit it, then sign in and find it in the account.
  await check('guest: makes a set with math and studies it, with nothing sent to the server', async () => {
    await go('/study'); await act(`${$}logOut();`);
    await go('/new'); posts.length = 0;
    await js(`${$}$('title').value='Guest physics';const t=qa('.cardrow textarea');t[0].value='speed <b>';t[1].value='$v = d/t$';t[2].value='force';t[3].value='mass times acceleration';`);
    await act(`${$}$('editor').requestSubmit();`); await sleep(1500);
    const r = await js(`${$}const kept=Object.keys(localStorage).filter((k)=>/-d$/.test(k)).length;$('go').click();await new Promise((r)=>setTimeout(r,300));$('got').click();await new Promise((r)=>setTimeout(r,300));
      return [/^\\/new\\/[0-9a-f]{12}$/.test(location.pathname),q('.top h1').textContent,kept,D.cards[0].front,/class="katex"/.test(D.cards[0].bh||''),Object.keys(S).length].join('|')`);
    return (r === 'true|Guest physics|1|speed <b>|true|1' && !posts.length) || `${r} posts: ${posts}`;
  });
  await check('guest: editing keeps the same set and its progress', async () => {
    await act(`location.assign('/new?edit='+location.pathname.split('/').pop())`);
    await js(`${$}$('title').value='Guest physics 2';`);
    await act(`${$}$('editor').requestSubmit();`);
    const r = await js(`${$}return [q('.top h1').textContent,D.cards.length,Object.keys(S).length,Object.keys(localStorage).filter((k)=>/-d$/.test(k)).length].join('|')`);
    if (r !== 'Guest physics 2|2|1|1') return r;
    await go('/new');
    return (await js(`${$}return qa('#mine .chip').map((a)=>a.textContent).join('|')`)) === 'Guest physics 2' || 'not listed on /new';
  });
  await check('guest: the set opens offline, follows an edit in another tab, and an edit survives the set leaving', async () => {
    const at = await js("return document.querySelector('#mine .chip').getAttribute('href')");
    await go(at); await sleep(500); await go(at); await sleep(500);
    const off = await js("return Boolean(await caches.match(location.pathname))");
    await act(`const d=K+'-d',s=JSON.parse(localStorage.getItem(d));s.title='From tab b';localStorage.setItem(d,JSON.stringify(s));dispatchEvent(new StorageEvent('storage',{key:d}))`);
    const title = await js(`${$}return q('.top h1').textContent`);
    await go(`/new?edit=${at.split('/').pop()}`);
    await act(`${$}window.old=localStorage.getItem('dimpy-cards-${at.split('/').pop()}-d');localStorage.removeItem('dimpy-cards-${at.split('/').pop()}-d');sessionStorage.setItem('old',old);$('editor').requestSubmit()`);
    const other = await js('return location.pathname');
    await js(`Object.keys(localStorage).filter((k)=>k.startsWith('dimpy-cards-${other.split('/').pop()}')).forEach((k)=>localStorage.removeItem(k));const s=JSON.parse(sessionStorage.getItem('old'));s.title='Guest physics 2';localStorage.setItem('dimpy-cards-${at.split('/').pop()}-d',JSON.stringify(s))`);
    const r = [off, title, other !== at && /^\/new\/[0-9a-f]{12}$/.test(other)].join('|');
    return r === 'true|From tab b|true' || r;
  });
  await check('guest: no room in the browser keeps the cards on the page as text', async () => {
    await go('/new');
    const r = await js(`${$}$('title').value='Big';const t=qa('.cardrow textarea');t[0].value='a';t[1].value='b';const o=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('full')};$('editor').requestSubmit();Storage.prototype.setItem=o;return [location.pathname,$('pasteText').value,$('toast').hidden].join('|')`);
    return r === '/new|a\tb|false' || r;
  });
  await check('guest: the quizlet link opens the paste box ready, and an export becomes cards with nothing sent', async () => {
    await go('/'); await act(`document.querySelector('a[href="/new?paste=quizlet"]').click()`); posts.length = 0;
    const r = await js(`${$}const t=$('pasteText'),ready=document.activeElement===t&&!$('quizlet').hidden,out=[];for(const v of ['la casa\\tthe house\\nel perro\\tthe dog','uno,one;dos,two;tres,three']){t.value=v;t.dispatchEvent(new Event('input'));out.push($('prev').querySelector('b').textContent)}return [ready,...out,$('saveBtn').textContent].join('|')`);
    return (r === 'true|2 cards found|3 cards found|save 3 cards' && !posts.length) || `${r} posts: ${posts}`;
  });
  await check('guest: signing in moves the set and its progress into the account', async () => {
    gia = (await mockClerkSignIn(w, 'user_gia', 'Gia')).u;
    await go('/as/gia'); await sleep(1500);
    const t = await js(`${$}const t=qa('article.set').find((a)=>a.textContent.includes('Guest physics 2'));return t?t.querySelector('.meta').textContent:'no tile'`), k = await js(keys);
    return (/1 of 2 known/.test(t) && !/dimpy-cards-[0-9a-f]{12}-d/.test(k)) || `${t} / ${k}`;
  });
  await check('guest: log out asks first while a set is not in the account yet', async () => {
    const r = await js(`${$}localStorage.setItem('dimpy-cards-aaaaaaaaaaaa-d','{}');let asked='';const c=window.confirm;window.confirm=(t)=>{asked=t;return false};await logOut();window.confirm=c;const kept=localStorage.getItem('dimpy-cards-aaaaaaaaaaaa-d');localStorage.removeItem('dimpy-cards-aaaaaaaaaaaa-d');return [/logging out deletes it/.test(asked),kept,location.pathname].join('|')`);
    return r === 'true|{}|/study' || r;
  });
  // The deck survives signing up (Ethan, 2026-12-22: "fix the lost deck at sign-up").
  await check('sign-up keeps the deck: "save it" on a community deck, pressed signed out', async () => {
    await go('/study'); await act(`${$}logOut();`);
    await go('/community'); await act(`${$}q('.decks a').click();`);
    await act(`${$}qa('form button').find((b)=>b.textContent==='sign up free to save it').closest('form').requestSubmit();`);
    const lee = (await mockClerkSignIn(w, 'user_lee', 'Lee')).u;
    await go(`/study?u=${lee}`); await sleep(900);
    const r = await js(`${$}return [location.pathname,qa('article.set').length,qa('a.tt').map((a)=>a.textContent).join()].join('|')`);
    return r === '/study|1|Bio cells' || r;
  });
  await check('sign-up keeps the deck: a share link, with the progress made signed out', async () => {
    const r2 = (await mockClerkSignIn(w, 'user_rae', 'Rae')).u, ask = { headers: { cookie: `__Host-o=${r2}` } };
    const id = (await (await w.req('/study', ask)).text()).match(/data-more="([0-9a-f]{24})" aria-label="more for Share me"/)[1];
    await form('/study', { u: r2, act: 'share', v: `cards:${id}`, days: '7' }, r2);
    const share = new URL((await (await w.req('/me', ask)).text()).match(/data-copy="([^"]+)"/)[1], base).pathname;
    await act(`${$}logOut();`); await go(share);
    await js(`${$}$('go').click();await new Promise((r)=>setTimeout(r,200));$('got').click();await new Promise((r)=>setTimeout(r,300));$('close').click();await new Promise((r)=>setTimeout(r,300))`);
    if (/-d( |$)/.test(await js(keys))) return 'kept without the press';
    await act(`${$}qa('[data-keep]').find((b)=>b.offsetParent).click();`);
    const kim = (await mockClerkSignIn(w, 'user_kim', 'Kim')).u;
    await go(`/study?u=${kim}`); await sleep(1500);
    const t = await js(`${$}const t=qa('article.set').find((a)=>a.textContent.includes('Share me'));return t?t.querySelector('.meta').textContent:'no tile'`), k = await js(keys);
    // One press per share hands back the same live link, so the save made earlier counts too.
    const told = (await (await w.req('/me', ask)).text()).includes('<br>saved 2 times<');
    return (/1 of 3 known/.test(t) && !k.includes('dimpy-cards-') && told) || `${t} / ${k} / ${told}`;
  });
  await check('guest: delete asks first, then clears the set from the browser; a missing set says so', async () => {
    await go('/study'); await act(`${$}logOut();`); await go('/new');
    await js(`${$}$('title').value='Gone soon';const t=qa('.cardrow textarea');t[0].value='a';t[1].value='b';`);
    await act(`${$}$('editor').requestSubmit();`);
    const at = await js('return location.pathname');
    const asked = await js(`${$}$('delBtn').click();return $('delDlg').open`);
    await act(`${$}$('delYes').click();`);
    const left = await js("return Object.keys(localStorage).filter((k)=>k.startsWith('dimpy-cards-')).length");
    await act(`location.assign('${at}')`); await sleep(600);
    const r = [asked, left, await js(`${$}return location.pathname+'|'+q('.lost b').textContent`)].join('|');
    return r === 'true|0|/new|that set is not in this browser' || r;
  });
  // Sharing a set made without an account: only the press sends it, and its maker can update or stop the link.
  await check('guest share: nothing is sent before the press; the link studies the set, updates, and ends with it', async () => {
    await send('Network.clearBrowserCookies'); await go('/new'); posts.length = 0;
    await js(`${$}$('title').value='Shared waves';const t=qa('.cardrow textarea');['wave','moves energy','crest','$h$ is the top','trough','the bottom'].forEach((v,i)=>{t[i].value=v});`);
    await act(`${$}$('editor').requestSubmit();`);
    const at = await js('return location.pathname');
    await js(`${$}$('gsBtn').click()`);
    if (posts.length) return `sent before the press: ${posts}`;
    const url = await js(`${$}$('gsMake').click();await new Promise((r)=>setTimeout(r,500));return [$('gsUrl').value,$('gsMsg').textContent,$('devOnly').hidden,document.activeElement.id].join('|')`);
    if (!/\/g\/[a-z0-9]{12}\|your link is ready\.\|true\|gsCopy$/.test(url) || posts.join() !== '/g') return `${url} posts: ${posts}`;
    const link = new URL(url.split('|')[0]).pathname;
    await act(`const d=JSON.parse(localStorage.getItem(K+'-d'));d.title='Shared waves 2';localStorage.setItem(K+'-d',JSON.stringify(d));location.reload()`);
    const up = await js(`${$}$('gsBtn').click();$('gsUp').click();await new Promise((r)=>setTimeout(r,500));return $('gsMsg').textContent`);
    await go(link);
    const seen = await js(`${$}$('go').click();await new Promise((r)=>setTimeout(r,200));$('got').click();await new Promise((r)=>setTimeout(r,300));return [q('.top h1').textContent,D.cards.length,/katex/.test(D.cards[1].bh||''),$('gsMine').hidden,localStorage.getItem(K+'-d')].join('|')`);
    await go(at);
    await act(`${$}$('delBtn').click();$('delYes').click();`);
    const left = await js("return Object.keys(localStorage).filter((k)=>k.startsWith('dimpy-share-')).length"), after = (await w.req(link)).status;
    const r = [up, seen, left, after].join('|');
    return r === 'updated. the link now has this version.|Shared waves 2|3|true|false||0|404' || r;
  });
  await check('guest share: after signing up, the link still works and its own page can stop it', async () => {
    await go('/new');
    await js(`${$}$('title').value='Shared later';const t=qa('.cardrow textarea');['a','b','c','d','e','f'].forEach((v,i)=>{t[i].value=v});`);
    await act(`${$}$('editor').requestSubmit();`);
    const link = await js(`${$}$('gsBtn').click();$('gsMake').click();await new Promise((r)=>setTimeout(r,500));return new URL($('gsUrl').value).pathname`);
    const max = (await mockClerkSignIn(w, 'user_max', 'Max')).u;
    await go(`/study?u=${max}`); await sleep(1500);
    const moved = await js(`${$}return qa('a.tt').some((a)=>a.textContent==='Shared later')&&!Object.keys(localStorage).some((k)=>/^dimpy-cards-.*-d$/.test(k))`);
    await go(link);
    const mine = await js(`${$}return !$('gsMine').hidden`);
    await act(`${$}$('gsStop').click();`);
    const r = [moved, mine, (await w.req(link)).status].join('|');
    return r === 'true|true|404' || r;
  });
  // The guides with a tool on them (src/guidetools.js).
  await check('the calculator guide and the new set agree, days off and all, for a visitor', async () => {
    await send('Network.clearBrowserCookies'); await go('/guides/flashcards-per-day');
    const per = await js(`${$}$('cN').value=12;$('cN').dispatchEvent(new Event('input',{bubbles:true}));const d=qa('.wdays button');d[0].click();d[6].click();return $('cP').textContent`);
    await act(`${$}$('cA').click();`);
    await act(`${$}$('title').value='Calc';$('toPaste').click();$('pasteText').value=Array.from({length:12},(_,k)=>'t'+k+' - d'+k).join(String.fromCharCode(10));$('editor').requestSubmit();`); await sleep(1200);
    const r = await js(`${$}return $('pace').textContent+'|'+qa('#days .chip').map((x)=>x.classList.contains('on')?1:0).join('')`);
    // Signed out nothing comes back from the server to redraw the exam box, so changing the date has to.
    const box = await js(`${$}const e=$('examIn'),was=e.value,set=(v)=>{e.value=v;e.dispatchEvent(new Event('change'));return $('oReadyB').textContent};return [set(''),set(was)].join('|')`);
    if (box !== 'no exam yet|0% ready') return box;
    return (r.includes(`learn about ${per} card`) && r.endsWith('|0111110')) || `${per}|${r}`;
  });
  await check('the PowerPoint guide reads a file and hands its cards to the editor, with nothing sent', async () => {
    await go('/guides/powerpoint-to-flashcards'); posts.length = 0;
    await js(`${$}const f=new File(['# Cells\\n- Osmosis: water moving\\n- ATP: energy\\n'],'bio.md');const t=new DataTransfer();t.items.add(f);$('pFile').files=t.files;$('pFile').onchange()`); await sleep(900);
    const seen = await js(`${$}return $('pH').textContent`);
    await act(`${$}$('pGo').click();`); await sleep(500);
    const r = await js(`${$}return [$('title').value,qa('.cardrow').length,$('note').textContent].join('|')`);
    return (seen === '2 cards from bio.md' && r.startsWith('bio|2|2 cards from bio.md') && !posts.length) || `${seen}|${r}|${posts}`;
  });
  await check('the learn guide opens learn on a pasted list, kept in this browser, with nothing sent', async () => {
    await go('/guides/free-quizlet-learn-alternative'); posts.length = 0;
    const off = await js(`${$}return $('lGo').disabled`);
    await act(`${$}$('lT').value=Array.from({length:5},(_,k)=>'word'+k+' - meaning'+k).join(String.fromCharCode(10));$('lT').dispatchEvent(new Event('input'));$('lGo').click();`);
    const r = await js(`${$}return location.pathname.slice(0,5)+location.search+'|'+$('mName').textContent+'|'+qa('#opts button').length`);
    return (off && r === '/new/?m=learn|learn|4' && !posts.length) || `${off}|${r}|${posts}`;
  });
  await check('printed cards: backs are swapped left and right, 3 x 5 are not, and one-sided puts the answer beside the front', async () => {
    await go('/guides/print-flashcards-front-and-back');
    const at = (code) => js(`${$}${code};await new Promise((r)=>setTimeout(r,400));return qa('#paper .sh').map((s)=>[...s.children].map((d)=>d.textContent||'_').join(' ')).join(' / ')+'|'+$('rGo').textContent`);
    const small = await at("$('lT').value='a - 1\\nb - 2\\nc - 3';$('lT').dispatchEvent(new Event('input'))"), index = await at("q('[data-size=index]').click()"), fold = await at("q('[data-side=one]').click()");
    const r = [small, index, fold].join(' + ');
    return r === 'a b c / 2 1 _ 3|print 1 sheet + a b c / 1 2 3|print 1 sheet + a 1 b 2 c 3|print 1 sheet' || r;
  });
  await check('the PDF guide offers the Anki file only when it found cards', async () => {
    const add = (text) => js(`${$}const f=new File([${JSON.stringify(text)}],'bio.md');const t=new DataTransfer();t.items.add(f);$('pFile').files=t.files;$('pFile').onchange();await new Promise((r)=>setTimeout(r,900));return $('pH').textContent+'|'+$('pAnki').hidden+'|'+$('pGo').textContent`);
    await go('/guides/pdf-to-anki');
    const r = [await add('# Cells\n- Osmosis: water moving\n- ATP: energy\n'), await add('Water is always moving in and out of the cell and it never really stops.')].join(' + ');
    return r === '2 cards from bio.md|false|fix them first + nothing in bio.md was set out as cards|true|make the cards yourself' || r;
  });
  // Usernames (src/usernames.js, src/welcome.js).
  await check('sign-up asks for a username: taken says so and offers others, a free one is claimed with a face', async () => {
    w.env.INDEX.given = true; w.env.INDEX.db.prepare("INSERT INTO usernames (name, uid, at) VALUES ('gia', 'someone', 1)").run();
    const { u: nia } = await mockClerkSignIn(w, 'user_nia', 'Nia');
    await send('Network.clearBrowserCookies'); await go(`/study?u=${nia}`);
    if (await js('return location.pathname') !== '/welcome') return 'not asked on the first visit';
    const type = (v) => js(`${$}$('n').value='${v}';$('n').dispatchEvent(new Event('input',{bubbles:true}));for(let k=0;k<40&&!$('say').textContent;k++)await new Promise((r)=>setTimeout(r,100));return $('say').textContent+qa('#under button').length+$('claim').ariaDisabled`);
    const taken = await type('Gia'), free = await type('nia_s');
    await js(`${$}qa('#faces button')[2].click();$('f').requestSubmit();for(let k=0;k<40&&$('won').hidden;k++)await new Promise((r)=>setTimeout(r,100))`);
    const r = [taken, free, await js(`${$}return $('h').textContent+$('bn').textContent`)];
    await act(`${$}q('#won a').click();`);
    // The sets page may save a deck studied before signing in, then load again: wait for it to settle.
    for (let k = 0; k < 20 && await js(`${$}return !q('.mechip span')||Object.keys(localStorage).some((x)=>/^dimpy-cards-[0-9a-f]{12}-d$/.test(x))`).catch(() => true); k++) await sleep(200);
    r.push(await js(`${$}return location.pathname+' '+q('.mechip span').textContent+' '+Boolean(q('.mechip img'))`));
    return r.join('|') === "taken. try one of these:3true|it's available.0false|it's yours.@nia_s|/study @nia_s true" || r.join('|');
  });
} finally {
  sock.close(); chrome.kill(); server.close();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold it */ }
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
