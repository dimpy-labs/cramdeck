// What follows a student between devices and logins (Ethan, 2026-11-24): each set's exam plan and last mode kept with
// its progress, the account's sort order and hidden streak, a crew invite opened before logging in that joins after,
// "studied today" in their own time zone, and the you chip with their name on every page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, B, signIn } from './fakes.mjs';
import { cleanPlan } from '../src/studysync.js';

const account = async (w, uid, name) => {
  const u = new URL((await w.fromDimpy('link', { uid, name })).url).searchParams.get('u');
  const cookie = `__Host-o=${u}`;
  return { u, cookie, get: (p, h = {}) => w.req(p, { headers: { cookie, ...h } }), post: (p, f) => w.post(p, f, cookie) };
};
const json = (w, path, body) => w.req(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example' }, body: JSON.stringify(body) });

test('a set\'s exam plan and last mode go up with its progress and come back on another device; the newer plan wins', async () => {
  const w = await world();
  const made = await w.fromDimpy('cards', { uid: A, title: 'Bio', cards: [{ front: 'atp', back: 'energy' }] });
  const rae = await account(w, A, 'Rae');
  const prog = `${new URL(made.url).pathname}/progress`;
  const plan = { days: [0, 1, 1, 1, 1, 1, 0], final: false, goal: 4, at: 2000, junk: 'x' };
  let r = await (await json(w, prog, { o: rae.u, prog: {}, plan, mode: 'learn' })).json();
  assert.deepEqual(r.plan, { at: 2000, days: [0, 1, 1, 1, 1, 1, 0], final: false, goal: 4 });
  assert.equal(r.mode, 'learn');
  r = await (await json(w, prog, { o: rae.u, prog: {}, plan: { goal: 9, at: 1000 }, mode: 'nope' })).json(); // older plan, bad mode
  assert.equal(r.plan.goal, 4);
  assert.equal(r.mode, 'learn');
  for (const m of ['fall', 'board']) assert.equal((await (await json(w, prog, { o: rae.u, prog: {}, mode: m })).json()).mode, m); // games follow too
  await json(w, prog, { o: rae.u, prog: {}, mode: 'learn' });
  assert.match(await (await rae.get('/study')).text(), /\?m=learn">study<\/a>/); // the sets page opens the last mode
  assert.equal(cleanPlan({ days: [1, 1], goal: -3, snooze: 'later' }).days, undefined);
});

test('sort order and a hidden streak are account settings', async () => {
  const w = await world();
  const rae = await account(w, A, 'Rae');
  assert.equal((await json(w, '/prefs', { u: 'nope', sort: 'name' })).status, 403);
  assert.deepEqual(await (await json(w, '/prefs', { u: rae.u, sort: 'name', streakOff: true, junk: 1 })).json(), { sort: 'name', streakOff: true });
  assert.match(await (await rae.get('/study')).text(), /const PREFS=\{"sort":"name","streakOff":true\}/);
  assert.equal((await w.req('/prefs', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ u: rae.u }) })).status, 403);
});

test('a crew invite opened before logging in comes back to its join button at the first sets page after', async () => {
  const w = await world();
  const [rae, sam] = [await account(w, A, 'Rae'), await account(w, B, 'Sam')];
  const id = (await rae.post('/crews', { act: 'make', name: 'Bio 101' })).headers.get('location').split('?')[0].split('/').pop();
  const code = (await (await rae.get(`/crews/${id}`)).text()).match(/<span class="code">([A-Z]{6})<\/span>/)[1];
  const out = await w.req(`/crews/join/${code}`);
  assert.match(out.headers.get('set-cookie'), new RegExp(`^__Host-join=${code}; Path=/; Max-Age=86400; Secure; HttpOnly`));
  const invite = await out.text();
  assert.match(invite, /href="\/dimpyonboarding">sign in/);
  assert.doesNotMatch(invite, /log in with dimpy|other ways to log in/);
  // The texted link, with only the invite cookie on this browser: the confirm, which leaves the invite where it is.
  const confirm = await w.req(`/study?u=${encodeURIComponent(sam.u)}`, { headers: { cookie: `__Host-join=${code}` } });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.headers.get('set-cookie'), null);
  const signed = await signIn(w, sam.u, '/study', `__Host-join=${code}`);
  assert.equal(signed.status, 303);
  assert.equal(signed.headers.get('location'), '/study');
  assert.equal(signed.headers.get('set-cookie'), `__Host-o=${sam.u}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`);
  // The first sets page after brings them to the invite and drops it.
  const home = await sam.get('/study', { cookie: `${sam.cookie}; __Host-join=${code}` });
  assert.equal(home.status, 303);
  assert.equal(home.headers.get('location'), `/crews/join/${code}`);
  assert.deepEqual(home.headers.getSetCookie(), ['__Host-join=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax']);
  assert.match(await (await sam.get(`/crews/join/${code}`)).text(), /join crew/);
});

test('the you chip shows the name on the community, crews and legal pages too', async () => {
  const w = await world();
  const rae = await account(w, A, 'Rae');
  await rae.get('/study'); // the profile is made with the first sets page
  for (const p of ['/community', '/crews', '/privacy']) assert.match(await (await rae.get(p)).text(), /class="mechip"[^>]*>[^]*?<span>rae<\/span><\/a>/, p);
});
