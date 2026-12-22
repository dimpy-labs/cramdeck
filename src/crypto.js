// Keys and signed links. Account ids for Google sign-ins are an HMAC of the Google ID under ID_KEY, so an account's
// storage name says nothing about who it belongs to. ID_KEY never rotates, or every Google account would be orphaned.
// A Dimpy member's Cramdeck account uses the id Dimpy already has for them (sent over the service binding).
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const DAY = 86400000;

// Settings as the code reads them: a secret pasted with a byte-order mark or a line break around it is read without
// it. ID_KEY and STATE_KEY are read byte for byte: ids and links were made from them as set.
const AS_SET = new Set(['ID_KEY', 'STATE_KEY']);
export const cleanEnv = (env) => new Proxy(env, {
  get: (t, k) => { const v = Reflect.get(t, k); return typeof v === 'string' && !AS_SET.has(k) ? v.trim() : v; },
});

export async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

// Equal strings, compared in time that does not depend on where they differ.
export function sameText(a, b) {
  const x = String(a);
  const y = String(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) | 0) ^ (y.charCodeAt(i) | 0);
  return diff === 0;
}

export const userId = async (env, address) => {
  if (!env.ID_KEY) throw new Error('ID_KEY is not set');
  return (await hmac(env.ID_KEY, `user:${address}`)).slice(0, 32);
};

// "<uid>.<exp>.<sig>", signed for one kind of page.
export async function pageToken(env, uid, kind, days = 14, now = Date.now()) {
  const exp = String(now + days * DAY);
  return `${uid}.${exp}.${(await hmac(env.STATE_KEY, `${kind}:${uid}:${exp}`)).slice(0, 32)}`;
}
export async function readPageToken(env, token, kind, now = Date.now()) {
  const [uid, exp, sig] = String(token || '').split('.');
  if (!uid || !/^\d+$/.test(exp || '') || !sig || !env.STATE_KEY || now > Number(exp)) return null;
  return sameText(sig, (await hmac(env.STATE_KEY, `${kind}:${uid}:${exp}`)).slice(0, 32)) ? uid : null;
}
