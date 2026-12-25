// Clerk sign-in on Cramdeck (Ethan, 2026-12-15): loads ClerkJS on /signin/clerk and verifies Clerk's RS256 session JWT
// against Clerk's JWKS using Web Crypto (zero runtime dependencies). Cramdeck keeps only the user's first name and an
// HMAC of the Clerk user ID ("clerk:<sub>"), never storing email addresses or Clerk tokens.
import { userId } from './crypto.js';
import { PAGE_CSS, CRAM_CSS } from './cards.js';
import { FRAME_CSS, FOOT_CSS, band, foot, esc } from './frame.js';
import { cleanName } from './library.js';

const JWKS_TTL = 600000; // 10 minutes
const jwksCache = new Map();

// Derive Clerk Frontend API hostname from a publishable key (pk_test_... or pk_live_...).
export function clerkDomain(pk) {
  const s = String(pk || '').trim();
  if (!/^pk_(?:test|live)_[A-Za-z0-9+/=_-]+$/.test(s)) return '';
  try {
    const raw = s.split('_')[2];
    const pad = raw + '='.repeat((4 - (raw.length % 4)) % 4);
    const dec = atob(pad.replace(/-/g, '+').replace(/_/g, '/'));
    if (!dec.endsWith('$')) return '';
    const host = dec.slice(0, -1);
    return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(host) ? host : '';
  } catch { return ''; }
}

export const clerkOn = (env) => Boolean(clerkDomain(env.CLERK_PUBLISHABLE_KEY) && env.ID_KEY && env.STATE_KEY);

const b64uBytes = (s) => {
  const pad = s + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(pad.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const b64uJson = (s) => JSON.parse(new TextDecoder().decode(b64uBytes(s)));

async function fetchJwks(domain, force = false, now = Date.now()) {
  const hit = jwksCache.get(domain);
  if (!force && hit && hit.exp > now) return hit.keys;
  const r = await fetch(`https://${domain}/.well-known/jwks.json`).catch(() => null);
  if (!r || !r.ok) return null;
  const j = await r.json().catch(() => null);
  const keys = Array.isArray(j?.keys) ? j.keys : null;
  if (keys) jwksCache.set(domain, { keys, exp: now + JWKS_TTL });
  return keys;
}

export function clearClerkCache() { jwksCache.clear(); }

// Cryptographically verify a Clerk RS256 session JWT against the instance's JWKS.
export async function verifyClerkToken(env, token, now = Date.now()) {
  const domain = clerkDomain(env.CLERK_PUBLISHABLE_KEY);
  if (!domain || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let hdr, claims, sig;
  try {
    hdr = b64uJson(parts[0]);
    claims = b64uJson(parts[1]);
    sig = b64uBytes(parts[2]);
  } catch { return null; }
  if (hdr?.alg !== 'RS256' || typeof hdr?.kid !== 'string' || !hdr.kid) return null;
  if (typeof claims?.sub !== 'string' || !claims.sub.startsWith('user_') || claims.sub.length > 128) return null;
  if (claims.iss !== `https://${domain}`) return null;
  if (!(Number(claims.exp) * 1000 > now)) return null;
  if (claims.nbf && Number(claims.nbf) * 1000 > now + 5000) return null;
  const origin = String(env.PUBLIC_URL || '').replace(/\/$/, '');
  if (claims.azp && origin && claims.azp !== origin) return null;
  // A session that still owes a step (a forced password reset) is not signed in yet.
  if (claims.sts === 'pending') return null;

  let keys = await fetchJwks(domain, false, now);
  let jwk = keys?.find((k) => k.kid === hdr.kid && k.kty === 'RSA');
  if (!jwk) {
    keys = await fetchJwks(domain, true, now);
    jwk = keys?.find((k) => k.kid === hdr.kid && k.kty === 'RSA');
  }
  if (!jwk) return null;

  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return ok ? { sub: claims.sub } : null;
  } catch { return null; }
}

// Exchange a verified Clerk session JWT for a Cramdeck account study token (u). fresh: this made the account.
export async function clerkCallback(env, token, name, op, now = Date.now()) {
  const claims = await verifyClerkToken(env, token, now);
  if (!claims) return null;
  const id = await userId(env, `clerk:${claims.sub}`);
  const d = await op(env, id, { op: 'clerk', name: cleanName(name) });
  return d?.u ? d : null;
}

// Is this Clerk session the login of this Cramdeck account? Asked before a deleted account's login is deleted too.
export async function clerkIs(env, token, uid, now = Date.now()) {
  const claims = await verifyClerkToken(env, token, now);
  return Boolean(claims) && (await userId(env, `clerk:${claims.sub}`)) === uid;
}

// Strict per-page CSP: this Clerk instance's CDN/API, Cloudflare Turnstile and Clerk's abuse protection hosts.
export function clerkHeaders(env, nonce) {
  const d = clerkDomain(env.CLERK_PUBLISHABLE_KEY);
  const origin = `https://${d}`;
  return {
    'content-type': 'text/html; charset=utf-8',
    'x-robots-tag': 'noindex',
    'cache-control': 'no-store',
    'referrer-policy': 'same-origin',
    'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}' ${origin} https://challenges.cloudflare.com https://*.protect.clerk.com; style-src 'unsafe-inline'; font-src 'self' ${origin}; img-src 'self' https://img.clerk.com data:; connect-src 'self' ${origin} https://clerk-telemetry.com https://*.clerk-telemetry.com https://*.protect.clerk.com:*; frame-src ${origin} https://challenges.cloudflare.com https://*.protect.clerk.com; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'`,
  };
}

// Dedicated Clerk sign-in page inside Cramdeck's own cream/ink page frame. keep: they pressed save on a community deck first.
export function clerkSignInHtml(env, nonce, end = null, keep = false) {
  const pk = String(env.CLERK_PUBLISHABLE_KEY || '').trim();
  const domain = clerkDomain(pk);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>sign in · cramdeck</title><meta name="theme-color" content="#FFDCA8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#F0B872" media="(prefers-color-scheme: dark)"><meta name="robots" content="noindex"><link rel="icon" type="image/png" href="/img/study-icon.png">
<style>${PAGE_CSS}
${CRAM_CSS}
${FRAME_CSS}
${FOOT_CSS}
.top :is(h1,.sub){text-align:center}.top .backl{margin-left:auto;margin-right:auto}
.clk{display:grid;justify-items:center;gap:1.1rem;padding:1rem 0 1.4rem}
.clk-card{width:100%;max-width:22rem;text-align:center;display:grid;gap:.85rem}
.clk-card h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.45rem;margin:0}
.clk-card p{margin:0;color:var(--ink2);font-size:.9375rem;line-height:1.45}
.clk-acts{display:grid;gap:.6rem;margin-top:.3rem}
.clk-err{color:var(--bad);font-weight:600;font-size:.9375rem;margin:0}
.clk-alt{font-size:.875rem;color:var(--muted);text-align:center}.clk-alt a{color:var(--ink);font-weight:600}
#clerkMount{width:100%;display:flex;justify-content:center}
#clerkMount :is(.cl-headerTitle,.cl-headerSubtitle):empty{display:none}
#clerkMount .cl-headerTitle{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.45rem;line-height:1.2}
#clerkMount .cl-headerSubtitle{font-size:.9375rem;color:var(--ink2)}
</style></head><body class="frame w-read">${band({ signin: false, h1: end ? (end.del ? 'deleting your account' : 'logging out') : `sign in or sign up${keep ? ' to save this deck' : ''}`, sub: end ? '' : 'free. no ads. no trackers.' })}
<main id="main" class="sheet"><div class="in"><div class="clk">
<div id="clerkMount"><p id="clkLoad" style="color:var(--muted)">loading sign-in...</p></div>
<div id="clkReady" class="clk-card" hidden><h2 id="clkWho">continue to cramdeck</h2><p>your study sets stay synced to this account.</p><div class="clk-acts"><button class="b1 full" id="clkGo" type="button">continue</button><button class="b2 full" id="clkSwitch" type="button">use a different account</button></div></div>
<p id="clkErr" class="clk-err" role="alert" hidden></p>
</div></div>${foot()}</main>
<script defer crossorigin="anonymous" src="https://${esc(domain)}/npm/@clerk/ui@1/dist/ui.browser.js"></script>
<script defer crossorigin="anonymous" data-clerk-publishable-key="${esc(pk)}" src="https://${esc(domain)}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script>
<script nonce="${esc(nonce)}">
(function(){
  const mount=document.getElementById('clerkMount'),ready=document.getElementById('clkReady'),who=document.getElementById('clkWho'),err=document.getElementById('clkErr'),goBtn=document.getElementById('clkGo'),swBtn=document.getElementById('clkSwitch');
  let sent=false,accepting=false;
  const END=${JSON.stringify(end)};
  // Clerk's form sits straight on the page, with no card of its own, in the page's colors and pill buttons.
  const flat={background:'transparent',boxShadow:'none',border:'0'},pill={borderRadius:'99px',minHeight:'2.75rem',boxShadow:'none'};
  const LOOK={variables:{colorPrimary:'var(--btn)',colorPrimaryForeground:'var(--btn-ink)',colorForeground:'var(--ink)',colorMutedForeground:'var(--muted)',colorBackground:'var(--card)',colorInput:'var(--card)',colorInputForeground:'var(--ink)',colorNeutral:'var(--ink)',fontFamily:'Instrument, system-ui, sans-serif'},
    elements:{cardBox:Object.assign({width:'100%',maxWidth:'22rem',overflow:'visible'},flat),card:Object.assign({padding:'0'},flat),footer:Object.assign({backgroundImage:'none'},flat),footerAction:{justifyContent:'center'},socialButtonsBlockButton:Object.assign({border:'1.5px solid var(--line2)'},pill),formButtonPrimary:pill,formFieldInput:{minHeight:'2.75rem',borderRadius:'.8rem'}}};
  // The first step's heading is the page's own h1. Later steps keep Clerk's (create your account, verify your email).
  const FIRST={signIn:{start:{title:'',titleCombined:'',subtitle:'',subtitleCombined:''}}};
  const fail=(m)=>{err.textContent=m;err.hidden=false;sent=false;goBtn.disabled=false};
  async function finish(){
    if(sent)return;sent=true;err.hidden=true;goBtn.disabled=true;
    try{
      const token=await window.Clerk.session.getToken();
      if(!token)return fail('could not verify sign-in. try again.');
      const name=(window.Clerk.user&&(window.Clerk.user.firstName||window.Clerk.user.username))||'';
      const r=await fetch('/signin/clerk/callback',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({token,name})});
      const j=await r.json().catch(()=>null);
      if(!r.ok||!j||!j.ok)return fail('sign-in did not finish. try again.');
      try{sessionStorage.removeItem('cd-clerk')}catch(e){}
      location.replace(j.to||'/study');
    }catch(e){fail('sign-in did not finish. try again.')}
  }
  // After "log out" or "delete my account" (src/index.js): Clerk's own session on this browser ends too, or one press
  // would sign straight back in. A deleted account takes its Clerk login with it, after checking it is the same one.
  async function end(){
    mount.innerHTML='';const p=document.createElement('p');p.style.color='var(--muted)';p.textContent=END.del?'removing your sign-in...':'signing out...';mount.append(p);
    try{
      if(!window.Clerk.session)return location.replace('/');
      if(END.del){
        const token=await window.Clerk.session.getToken();
        const r=await fetch('/signin/clerk/whose',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({token,uid:END.del})});
        const j=await r.json();
        if(j.ok){
          try{await window.Clerk.user.delete()}catch(e){
            p.textContent='your sets are deleted. your sign-in is still there: open security below, then delete account.';
            window.Clerk.openUserProfile();return}
          return location.replace('/');
        }
      }
      await window.Clerk.signOut();location.replace('/');
    }catch(e){p.textContent='';fail('could not finish signing out. refresh and try again.')}
  }
  function showForm(){
    accepting=true;ready.hidden=true;mount.hidden=false;mount.innerHTML='';
    // Google leaves this page and comes back: the mark says a sign-in started here, so it finishes by itself.
    try{sessionStorage.setItem('cd-clerk','1')}catch(e){}
    // A new account is a sign-up to Clerk, which has its own redirect settings; without them it lands on /.
    const back='/signin/clerk';
    window.Clerk.mountSignIn(mount,{appearance:LOOK,withSignUp:true,fallbackRedirectUrl:back,forceRedirectUrl:back,signUpFallbackRedirectUrl:back,signUpForceRedirectUrl:back});
  }
  window.addEventListener('load',async function(){
    if(!window.Clerk){const l=document.getElementById('clkLoad');if(l)l.remove();return fail('sign-in could not load. refresh and try again.')}
    try{
      // Clerk's own links ("already have an account?") stay on this page: its hosted page never sets Cramdeck's cookie.
      await window.Clerk.load({signInUrl:'/signin/clerk',signUpUrl:'/signin/clerk',localization:FIRST,ui:window.__internal_ClerkUICtor?{ClerkUI:window.__internal_ClerkUICtor}:undefined});
      const l=document.getElementById('clkLoad');if(l)l.remove();
      if(END)return end();
      window.Clerk.addListener((st)=>{if(accepting&&st&&st.session&&st.session.status!=='pending'&&!sent)finish()});
      if(window.Clerk.isSignedIn&&window.Clerk.session){
        const n=(window.Clerk.user&&window.Clerk.user.firstName)||'';
        who.textContent=n?'continue as '+n.toLowerCase():'continue to cramdeck';
        mount.hidden=true;ready.hidden=false;
        goBtn.onclick=finish;
        let started=null;try{started=sessionStorage.getItem('cd-clerk')}catch(e){}
        if(started)finish();
        swBtn.onclick=async()=>{swBtn.disabled=true;try{await window.Clerk.signOut()}catch(e){}swBtn.disabled=false;showForm()};
      }else{
        showForm();
      }
    }catch(e){fail('sign-in could not load. refresh and try again.')}
  });
})();
</script></body></html>`;
}
