# Cramdeck

**Know it by exam day.**

Cramdeck is an open-source study app built by [Dimpy Labs](https://cramdeck.fyi). It runs as a single, zero-bloat Cloudflare Worker backed by per-account SQLite Durable Objects and a D1 database, with offline PWA support and no client framework overhead.

## Features

- **Four study modes:**
  - **Flashcards:** Tap, swipe, or use keyboard shortcuts. Supports both quick 2-button study ("still learning" / "know it") and 4-grade FSRS-6 **Review** mode (Again, Hard, Good, Easy) with undo and browse-only review.
  - **Learn:** Rounds of 7 mixing multiple choice and typed answers with typo forgiveness, exact number matching, and letter-by-letter diffing.
  - **Match:** Timed 6-pair grid against the clock.
  - **Practice Tests:** Up to 20 mixed multiple choice, true/false, and typed questions with "retake missed".
- **Chapters:** split one set into chapters and study one, several or all of them. Upload detects them (PowerPoint sections, "Chapter 3" slides and headings), a pasted line like `## Cells` starts one, and a connected AI can set them.
- **FSRS-6 spaced repetition and exam readiness:** Set an exam date to see predicted recall on exam day, daily study pacing, rest days, catch-up offers, and automatic **crunch mode** (weakest cards first in the final 3 days).
- **Math and chemistry:** Built-in KaTeX rendering (`$...$`, `$$...$$`, and `\ce{...}` chemistry notation) served from the Worker with strict escaping.
- **Import and export:** Import from Anki text exports, Quizlet/Knowt tab lists, or CSV with live paste preview. Export back to Quizlet/Knowt or Anki TSV.
- **Files to flashcards, no AI:** PowerPoint, PDF, Word, Excel, OpenDocument, web pages, scans and photos become cards in the browser by rules (`src/importer.js`), and every line that did not become a card is listed.
- **Bring your own AI:** an MCP server at `/mcp` with OAuth (`src/mcp.js`, `src/apps.js`), so Claude or ChatGPT can write sets into your account, set exam dates, read your progress, share or publish a set when you ask, search community decks and set up study crews.
- **Profile pictures:** upload your own or pick one of 16 (CC0: [Open Peeps](https://www.openpeeps.com/) by Pablo Stanley, Lorelei by Lisa Wischofsky, Notionists by Zoish, and Thumbs and Pixel Art by [DiceBear](https://www.dicebear.com/)).
- **Community library and Crews:** Publish decks with subjects and filters, share read-only links, or create private study **Crews** joined by link or 6-letter code with a shared exam date.
- **Offline-first and multi-device sync:** Installable PWA with service worker caching, local progress storage, and conflict-safe FSRS review log merging across devices.
- **Privacy-focused auth:** Supports Clerk (email, Google, Apple, passkeys with RS256 JWKS verification) or direct Google OAuth (`openid profile`), storing only first name and a keyed HMAC of the user ID, never storing email or tokens, with fail-closed sign-out that wipes browser storage and caches.
- **Optional Teach It Back:** AI-graded explanation practice (disabled by default until `TEACH_BACK = "on"` and `ANTHROPIC_API_KEY` are configured).

## Architecture

- **Runtime:** Cloudflare Workers (`src/worker.js`, `src/index.js`), ES modules, zero runtime dependencies except `katex`.
- **Per-account state:** One SQLite-backed Durable Object (`Account` in `src/account.js`) per user for sets, progress, share links, and profile.
- **Shared index:** Cloudflare D1 (`index.sql`) for the public community library and private crews.
- **Tests:** Native Node.js test runner (`node --test`, Node >= 22.13) using in-memory `node:sqlite` fakes, plus a headless Chrome end-to-end smoke script (`scripts/smoke.mjs`).

## Local Development

Requirements: Node.js 22.13 or newer.

```bash
npm ci
npm test
```

Run the end-to-end headless Chrome smoke suite:

```bash
npm run smoke
# If Chrome is not in a default path:
CHROME=/path/to/chrome npm run smoke
```

Run locally with Wrangler:

```bash
cp wrangler.example.toml wrangler.toml
cp .dev.vars.example .dev.vars
# Fill in ID_KEY and STATE_KEY in .dev.vars
npx wrangler dev
```

## Self-Hosting on Cloudflare

Cramdeck runs standalone on any Cloudflare Workers Paid account (Durable Objects with SQLite + D1):

1. Copy `wrangler.example.toml` to `wrangler.toml` and update `PUBLIC_URL` and `routes` (or enable `workers_dev = true`).
2. Create the D1 database and apply the schema:

   ```bash
   npx wrangler d1 create cramdeck
   # Paste the printed database_id into wrangler.toml
   npx wrangler d1 execute cramdeck --remote --file index.sql
   ```

3. Generate two 32-byte base64url secrets (`ID_KEY` and `STATE_KEY`) and deploy:

   ```bash
   node -e 'const c=require("node:crypto"),fs=require("node:fs");fs.writeFileSync("/tmp/cramdeck-secrets.json",JSON.stringify({ID_KEY:c.randomBytes(32).toString("base64url"),STATE_KEY:c.randomBytes(32).toString("base64url")}),{mode:0o600})'
   npx wrangler deploy --secrets-file /tmp/cramdeck-secrets.json
   rm -f /tmp/cramdeck-secrets.json
   ```

   > Keep `ID_KEY` constant after launch: it derives every Google account's Durable Object ID.

4. Enable sign-in (Clerk or direct Google OAuth):
   - **Clerk (recommended):** Create an app in the Clerk Dashboard, copy its Publishable Key (`pk_test_...` or `pk_live_...`), set `CLERK_PUBLISHABLE_KEY` in `wrangler.toml`, and redeploy. Cramdeck verifies Clerk's RS256 session JWTs against Clerk's JWKS endpoint automatically.
   - **Direct Google OAuth:** Create an OAuth 2.0 Web Client in Google Cloud Console with authorized redirect URI `https://<your-domain>/signin/google/callback` and scopes `openid` and `profile`, set `CRAMDECK_GOOGLE_CLIENT_ID` in `wrangler.toml`, run `npx wrangler secret put CRAMDECK_GOOGLE_CLIENT_SECRET`, and redeploy.
   - When no `DIMPY` service binding is configured, Cramdeck runs in standalone mode and routes directly to Clerk (or Google).

5. Optional features:
   - **Teach it back:** Set `TEACH_BACK = "on"` in `wrangler.toml` and run `npx wrangler secret put ANTHROPIC_API_KEY`.
   - **Mailing address page (`/address`):** Run `npx wrangler secret put MAILING_ADDRESS` (use `|` between lines).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Security

To report a security issue, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
