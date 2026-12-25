// Shared fakes for the tests: no network, no Cloudflare.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

// ctx.storage of a SQLite-backed Durable Object, on node:sqlite.
export function fakeCtx(id = 'test-user') {
  let db = new DatabaseSync(':memory:');
  const storage = {
    alarm: null,
    sql: {
      exec(q, ...args) {
        if (!args.length && q.split(';').filter((x) => x.trim()).length > 1) { db.exec(q); return { toArray: () => [], rowsWritten: 0 }; }
        const st = db.prepare(q);
        const rows = st.columns().length ? st.all(...args) : (st.run(...args), []);
        const rowsWritten = /^\s*select/i.test(q) ? 0 : Number(db.prepare('SELECT changes() AS c').get().c);
        return { toArray: () => rows.map((r) => ({ ...r })), rowsWritten };
      },
    },
    transactionSync: (fn) => fn(),
    setAlarm: async (t) => { storage.alarm = t; },
    getAlarm: async () => storage.alarm,
    deleteAlarm: async () => { storage.alarm = null; },
    deleteAll: async () => { db = new DatabaseSync(':memory:'); storage.alarm = null; },
  };
  // Hibernation sockets: they belong to ctx, not to the object, so a new object on the same ctx (an eviction) still has them.
  const sockets = [];
  return { id: { toString: () => id }, storage, blockConcurrencyWhile: async (fn) => fn(),
    acceptWebSocket: (ws, tags = []) => { ws.tags = tags; sockets.push(ws); }, getWebSockets: (tag) => sockets.filter((ws) => !tag || ws.tags.includes(tag)),
    setWebSocketAutoResponse() {}, getWebSocketAutoResponseTimestamp: (ws) => ws.pinged || null };
}

// A socket pair as Workers makes it: [0] goes to the browser, [1] stays with the object. The browser's end keeps what it
// was told (got) and why it was closed (code). wired(end, object) says which object hears it.
class FakePair {
  constructor() {
    const far = { got: [], code: null }, near = { readyState: 1, far, att: null,
      serializeAttachment(v) { near.att = structuredClone(v); }, deserializeAttachment: () => structuredClone(near.att),
      send(t) { if (near.readyState !== 1) throw new Error('closed'); far.got.push(JSON.parse(t)); },
      close(code = 1005) { if (near.readyState === 1) { near.readyState = 2; far.code = code; } } };
    far.near = near;
    this[0] = far; this[1] = near;
  }
}
globalThis.WebSocketPair ||= FakePair;
// Node's Response has no 101 and no webSocket.
if (!globalThis.Response.is101) {
  const Real = globalThis.Response;
  globalThis.Response = class Response extends Real {
    static is101 = true;
    constructor(body, init) { if (init?.status === 101) { super(null); Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = init.webSocket; } else super(body, init); }
  };
}

// The shared D1 index (index.sql), on node:sqlite. It refuses the usernames we make up (src/usernames.js giveUsername), so
// tests see the display names they set; `given = true` on it lets them in, as the live one does.
export function fakeIndex() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../index.sql', import.meta.url), 'utf8'));
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => db.prepare(q).get(...args) ?? null,
    all: async () => ({ results: db.prepare(q).all(...args) }),
    now: () => ({ meta: { changes: !index.given && q.startsWith('INSERT OR IGNORE INTO usernames') ? 0 : Number(db.prepare(q).run(...args).changes) } }),
    run() { return Promise.resolve().then(() => this.now()); },
  });
  // D1's batch: the statements in order, all of them or none.
  const index = { given: false, prepare: (q) => stmt(q), batch: async (list) => { db.exec('BEGIN'); try { const out = list.map((x) => x.now()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } }, db };
  return index;
}

// The whole Cramdeck Worker with its accounts, its D1 index and a fake Dimpy on the other end of the service binding.
// dimpy.answers[op] answers Dimpy's side (login, member, crew_note); dimpy.calls lists what Cramdeck asked it.
// fromDimpy(op, body) is Dimpy calling the CramdeckInternal entrypoint (its answer goes through structuredClone, as
// RPC does). Each account object is made once and kept.
export async function world(extra = {}) {
  const { Account } = await import('../src/account.js');
  const { default: worker, fromDimpy: internal, CrewRound } = await import('../src/index.js');
  globalThis.fetch = async () => new Response('', { status: 500 });
  const objects = new Map(), rounds = new Map();
  const dimpy = { calls: [], answers: {} };
  const env = {
    ID_KEY: 'i'.repeat(64), STATE_KEY: 's'.repeat(64), PUBLIC_URL: 'https://cramdeck.example', DIMPY_NUMBER: '+12015550123',
    INDEX: fakeIndex(),
    DIMPY: { ask: async (op, b) => { dimpy.calls.push({ op, ...b }); return structuredClone(dimpy.answers[op] ? await dimpy.answers[op](b) : null); } },
    ACCOUNT: { idFromName: (n) => n, get: (id) => { if (!objects.has(id)) objects.set(id, new Account(fakeCtx(id), env)); return objects.get(id); } },
    ROUND: { idFromName: (n) => n, get: (id) => { if (!rounds.has(id)) rounds.set(id, new CrewRound(fakeCtx(id), env)); return rounds.get(id); } },
    ...extra,
  };
  const req = (path, init) => worker.fetch(new Request(`https://cramdeck.example${path}`, init), env);
  const fromDimpy = async (op, body) => structuredClone(await internal(env, op, body));
  // A form post from a Cramdeck page, with a browser's cookie if given.
  const post = (path, fields, cookie) => req(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://cramdeck.example', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields) });
  // An account's own state, read straight from its database.
  const state = async (uid, key) => objects.get(uid)?.ctx.storage.sql.exec('SELECT value FROM state WHERE key = ?', key).toArray()[0]?.value ?? null;
  return { env, req, post, fromDimpy, dimpy, state, objects, rounds, worker };
}
// The sign in confirm's button (PR2 N1): the same-site POST that turns a texted token into the cookie.
export const signIn = (w, token, to = '/study', cookie) => w.post('/signin', { u: token, to }, cookie);
// Two Dimpy member ids (Dimpy's ids are 32 hex).
export const A = 'a'.repeat(32), B = 'b'.repeat(32);

// A local Clerk identity with a real signed session token and a fake JWKS response.
export const CLERK_DOMAIN = 'smoke.clerk.accounts.dev';
export const CLERK_KEYS = { CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from(`${CLERK_DOMAIN}$`).toString('base64')}` };
let clerkPair;
export async function mockClerkSignIn(w, sub = 'user_smoke', name = 'Gia', extra = {}) {
  clerkPair ||= await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', clerkPair.publicKey), kid: 'smoke' };
  const enc = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const input = `${enc({ alg: 'RS256', kid: 'smoke' })}.${enc({ sub, iss: `https://${CLERK_DOMAIN}`, exp: Math.floor(Date.now() / 1000) + 300, ...extra })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', clerkPair.privateKey, new TextEncoder().encode(input));
  const real = globalThis.fetch;
  globalThis.fetch = async (url, ...args) => String(url) === `https://${CLERK_DOMAIN}/.well-known/jwks.json` ? Response.json({ keys: [jwk] }) : real(url, ...args);
  try {
    const done = await w.req('/signin/clerk/callback', { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ token: `${input}.${Buffer.from(sig).toString('base64url')}`, name }) });
    if (!done.ok) throw new Error(`mock Clerk sign-in failed: ${done.status}`);
    const jar = done.headers.getSetCookie().find((c) => c.startsWith('__Host-o=')).split(';')[0];
    const u = jar.slice('__Host-o='.length);
    return { jar, u, uid: u.split('.')[0] };
  } finally { globalThis.fetch = real; }
}

// The mock Google sign-in (QA's hook): a made-up Google user signs in through the real routes, with Google's token
// answer faked here, so nothing calls Google. The world needs GOOGLE_KEYS. Returns the cookie, the token and the id.
export const GOOGLE_KEYS = { CRAMDECK_GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', CRAMDECK_GOOGLE_CLIENT_SECRET: 'sec' };
export async function mockGoogleSignIn(w, sub = 'g-1', name = 'Gia') {
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => (String(u) === 'https://oauth2.googleapis.com/token'
    ? Response.json({ id_token: `${b64({ alg: 'RS256' })}.${b64({ sub, aud: GOOGLE_KEYS.CRAMDECK_GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', exp: Math.floor(Date.now() / 1000) + 3600, given_name: name, email: `${sub}@example.com` })}.sig` })
    : new Response('', { status: 500 }));
  try {
    const start = await w.req('/signin/google');
    const gs = start.headers.get('set-cookie').split(';')[0];
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const done = await w.req(`/signin/google/callback?state=${encodeURIComponent(state)}&code=mock`, { headers: { cookie: gs } });
    const jar = done.headers.getSetCookie().find((c) => c.startsWith('__Host-o=')).split(';')[0];
    const u = jar.slice('__Host-o='.length);
    return { jar, u, uid: u.split('.')[0] };
  } finally { globalThis.fetch = real; }
}
