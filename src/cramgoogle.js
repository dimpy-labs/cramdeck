// "continue with google" on Cramdeck, for people without Dimpy (Ethan, 2026-11-19: "build the google sign in now").
// The client lives in the Dimpy Labs Google account (Google Cloud project cramdeck-dimpylabs): CRAMDECK_GOOGLE_CLIENT_ID
// is a var, CRAMDECK_GOOGLE_CLIENT_SECRET a Worker secret. Only "openid profile" is asked for, and only the Google
// account's ID and first name are used: the ID picks the account, the name titles the study page. Nothing from Google is
// kept but that first name, and no Google token is kept at all.
import { hmac, sameText, userId } from './crypto.js';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const GS = '__Host-gs'; // the sign-in attempt this browser started, so a callback can't be pushed onto someone else
const TEN_MIN = 600000;
export const googleOn = (env) => Boolean(env.CRAMDECK_GOOGLE_CLIENT_ID && env.CRAMDECK_GOOGLE_CLIENT_SECRET && env.STATE_KEY);
const back = (env) => `${env.PUBLIC_URL.replace(/\/$/, '')}/signin/google/callback`;
const sign = async (env, n, exp) => (await hmac(env.STATE_KEY, `gstate:${n}:${exp}`)).slice(0, 32);

// The redirect to Google, with a signed state and the cookie that ties it to this browser.
export async function googleStart(env, now = Date.now()) {
  const n = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const exp = now + TEN_MIN;
  const q = new URLSearchParams({ client_id: env.CRAMDECK_GOOGLE_CLIENT_ID, redirect_uri: back(env), response_type: 'code',
    scope: 'openid profile', state: `${n}.${exp}.${await sign(env, n, exp)}`, prompt: 'select_account' });
  return new Response(null, { status: 302, headers: { location: `${AUTH}?${q}`, 'cache-control': 'no-store',
    'set-cookie': `${GS}=${n}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax` } });
}

// The callback: the state must be ours, fresh and from this browser; the code becomes an ID token straight from Google
// (so it needs no signature check of its own); then the account is found or made by the Google ID.
export async function googleCallback(env, url, cookie, op, now = Date.now()) {
  const [n, exp, sig] = String(url.searchParams.get('state') || '').split('.');
  if (!n || !cookie || !sameText(n, cookie) || !(Number(exp) > now) || !sameText(String(sig || ''), await sign(env, n, exp))) return null;
  const code = url.searchParams.get('code');
  if (!code) return null;
  const r = await fetch(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.CRAMDECK_GOOGLE_CLIENT_ID, client_secret: env.CRAMDECK_GOOGLE_CLIENT_SECRET, redirect_uri: back(env), grant_type: 'authorization_code' }) }).catch(() => null);
  const tok = r && r.ok ? await r.json().catch(() => null) : null;
  let c = null;
  try { c = JSON.parse(atob(String(tok?.id_token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { c = null; }
  if (!c?.sub || c.aud !== env.CRAMDECK_GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || !(c.exp * 1000 > now)) return null;
  const id = await userId(env, `google:${c.sub}`);
  const d = await op(env, id, { op: 'google', name: String(c.given_name || '').slice(0, 40) });
  return d?.u ? d : null;
}
export const clearGs = `${GS}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`;
export const GS_COOKIE = GS;
