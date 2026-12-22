// cramdeck.fyi before launch (Ethan, 2026-11-23: "Lets push out a coming soon page on the cramdeck.fyi page", then
// "give less info"): the name, one line and "coming soon" (soonHtml in src/studyhome.js), and nothing else. No
// database, no Dimpy, no keys, no cookies. Deployed with wrangler.soon.toml under the same Worker name, so the main deploy replaces it.
import { soonHtml } from './studyhome.js';
import { ICON_180, ICON_512 } from './cramicon.js';
import { FAVICON_SVG, FAVICON_ICO, APPLE_TOUCH, OG_IMAGE } from './soonassets.js';

const HTML = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'" };
const ASSET = { 'cache-control': 'public, max-age=604800' };
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Not allowed', { status: 405 });
    if (url.pathname === '/') return new Response(soonHtml(env), { headers: HTML });
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    // The two fonts, passed through from Dimpy Labs' site, as src/index.js does.
    const font = url.pathname.match(/^\/fonts\/(Fraunces|InstrumentSans)\.woff2$/);
    if (font) {
      const r = await fetch(`https://meetdimpy.us/fonts/${font[1]}.woff2`);
      return new Response(r.body, { status: r.status, headers: { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=604800' } });
    }
    if (url.pathname === '/favicon.svg') return new Response(FAVICON_SVG, { headers: { 'content-type': 'image/svg+xml; charset=utf-8', ...ASSET } });
    if (url.pathname === '/favicon.ico') return new Response(bytes(FAVICON_ICO), { headers: { 'content-type': 'image/x-icon', ...ASSET } });
    if (url.pathname === '/apple-touch-icon.png') return new Response(bytes(APPLE_TOUCH), { headers: { 'content-type': 'image/png', ...ASSET } });
    if (url.pathname === '/og-image.png') return new Response(bytes(OG_IMAGE), { headers: { 'content-type': 'image/png', ...ASSET } });
    const icon = url.pathname.match(/^\/img\/study-icon(-512)?\.png$/);
    if (icon) return new Response(bytes(icon[1] ? ICON_512 : ICON_180), { headers: { 'content-type': 'image/png', ...ASSET } });
    return Response.redirect(`${url.origin}/`, 302);
  },
};
