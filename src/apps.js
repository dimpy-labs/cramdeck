// The AI apps a student has connected (Claude, ChatGPT and others, through src/mcp.js), kept in the account's own
// object: one record per app, only hashes of its tokens, and the four things it can do with their sets. Deleting the
// account deletes these with everything else.
import { getState, setState } from './state.js';
import { getPage, listPages, putPage, setLink, cleanCards } from './cards.js';

const CODE_MS = 5 * 60000;
const ACCESS_MS = 3600000;
const REFRESH_MS = 90 * 86400000;
export const ACCESS_SECONDS = ACCESS_MS / 1000;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const secret = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const load = async (env, key) => { try { const l = JSON.parse((await getState(env, key)) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const save = (env, key, list) => setState(env, key, JSON.stringify(list));

export const listApps = async (env, now = Date.now()) => (await load(env, 'apps')).filter((a) => a.rx > now).map((a) => ({ id: a.id, name: a.name, at: a.at, used: a.used }));
export const dropApp = async (env, id) => save(env, 'apps', (await load(env, 'apps')).filter((a) => a.id !== id));

// The student pressed allow: a code the app trades once, within five minutes, for its tokens.
export async function newCode(env, { client, name, redirect, challenge }, now = Date.now()) {
  const code = secret();
  await save(env, 'codes', [...(await load(env, 'codes')).filter((c) => c.exp > now), { h: await sha(code), exp: now + CODE_MS, client, name, redirect, challenge }].slice(-10));
  return { code };
}

async function issue(env, app, now) {
  const access = secret(), refresh = secret();
  Object.assign(app, { ah: await sha(access), ax: now + ACCESS_MS, rh: await sha(refresh), rx: now + REFRESH_MS });
  return { access, refresh };
}

// A code or a refresh token traded for new tokens. Both work once: one used twice may have been copied, so the app it
// made is disconnected.
export async function newTokens(env, a, now = Date.now()) {
  const apps = (await load(env, 'apps')).filter((x) => x.rx > now);
  const h = await sha(String(a.secret || ''));
  if (a.type === 'code') {
    const codes = await load(env, 'codes');
    const c = codes.find((x) => x.h === h && x.exp > now);
    if (!c) return null;
    if (c.app) { await save(env, 'apps', apps.filter((x) => x.id !== c.app)); return null; }
    if (c.client !== a.client || c.redirect !== a.redirect || c.challenge !== a.challenge) return null;
    const app = { id: secret(8), client: c.client, name: c.name, at: now, used: now };
    const out = await issue(env, app, now);
    c.app = app.id;
    await save(env, 'codes', codes);
    await save(env, 'apps', [app, ...apps].slice(0, 10));
    return out;
  }
  const app = apps.find((x) => x.client === a.client && (x.rh === h || x.prev === h));
  if (!app) return null;
  if (app.prev === h) { await save(env, 'apps', apps.filter((x) => x !== app)); return null; }
  app.prev = h;
  const out = await issue(env, app, now);
  await save(env, 'apps', apps);
  return out;
}

// One call from a connected app. null: its token is not good (any more). Otherwise { data } or { error } for a tool,
// or {} when the call only needed the token checked.
export async function useApp(env, { secret: token, tool, args }, now = Date.now()) {
  const apps = await load(env, 'apps');
  const h = await sha(String(token || ''));
  const app = apps.find((x) => x.ah === h && x.ax > now);
  if (!app) return null;
  if (now - app.used > 60000) { app.used = now; await save(env, 'apps', apps); }
  if (!tool) return {};
  const a = args && typeof args === 'object' ? args : {};
  const url = (id) => setLink(env, id);
  if (tool === 'list_sets') {
    const sets = await Promise.all((await listPages(env, 'cards')).map(async (p) => ({ set_id: p.id, title: p.title, cards: ((await getPage(env, 'cards', p.id))?.cards || []).length })));
    return { data: { sets } };
  }
  const id = /^[0-9a-f]{24}$/.test(a.set_id || '') ? a.set_id : null;
  const set = id ? await getPage(env, 'cards', id) : null;
  if (tool === 'get_set') return set ? { data: { set_id: id, title: set.title, cards: (set.cards || []).map((c) => ({ front: c.front, back: c.back })) } } : { error: 'no set with that set_id. call list_sets for the ids.' };
  if (tool !== 'create_set' && tool !== 'add_cards') return { error: 'unknown tool' };
  const sent = Array.isArray(a.cards) ? a.cards : [];
  const cards = cleanCards(sent);
  if (!cards.length) return { error: 'no cards. send cards as a list of objects with a front and a back.' };
  if (tool === 'create_set') {
    if ((await listPages(env, 'cards')).length >= 40) return { error: 'this account already has 40 sets, the most it can hold. add to an existing set, or ask the student to delete one.' };
    const title = String(a.title || '').trim().slice(0, 80) || 'Flashcards';
    const made = await putPage(env, 'cards', { title, cards });
    return { data: { set_id: made, title, added: cards.length, not_added: sent.length - cards.length, url: url(made) } };
  }
  if (!set) return { error: 'no set with that set_id. call list_sets for the ids.' };
  const room = Math.max(0, 300 - (set.cards || []).length);
  if (!room) return { error: 'that set already has 300 cards, the most a set can hold. make a new set.' };
  const added = cards.slice(0, room);
  await putPage(env, 'cards', { ...set, cards: [...(set.cards || []), ...added] }, id);
  return { data: { set_id: id, title: set.title, added: added.length, not_added: sent.length - added.length, url: url(id) } };
}
