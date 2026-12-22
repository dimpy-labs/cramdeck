# Cramdeck

**Know it by exam day.**

Cramdeck is an open-source study app built by [Dimpy Labs](https://cramdeck.fyi). It works offline and installs on your phone or computer.

## Features

- **Four study modes:**
  - **Flashcards:** Tap, swipe, or use keyboard shortcuts. Supports both quick 2-button study ("still learning" / "know it") and 4-grade FSRS-6 **Review** mode (Again, Hard, Good, Easy) with undo and browse-only review.
  - **Learn:** Rounds of 7 mixing multiple choice and typed answers with typo forgiveness, exact number matching, and letter-by-letter diffing.
  - **Match:** Timed 6-pair grid against the clock.
  - **Practice Tests:** Up to 20 mixed multiple choice, true/false, and typed questions with "retake missed".
- **Chapters:** split one set into chapters and study one, several or all of them. Upload detects them (PowerPoint sections, "Chapter 3" slides and headings), a pasted line like `## Cells` starts one, and a connected AI can set them.
- **FSRS-6 spaced repetition and exam readiness:** Set an exam date to see predicted recall on exam day, daily study pacing, rest days, catch-up offers, and automatic **crunch mode** (weakest cards first in the final 3 days).
- **Math and chemistry:** Built-in KaTeX rendering (`$...$`, `$$...$$`, and `\ce{...}` chemistry notation) with strict escaping.
- **Import and export:** Import from Anki text exports, Quizlet/Knowt tab lists, or CSV with live paste preview. Export back to Quizlet/Knowt or Anki TSV.
- **Files to flashcards, no AI:** PowerPoint, PDF, Word, Excel, OpenDocument, web pages, scans and photos become cards in the browser by rules (`src/importer.js`), and every line that did not become a card is listed.
- **Bring your own AI:** an MCP server at `/mcp` with OAuth (`src/mcp.js`, `src/apps.js`), so Claude or ChatGPT can write sets into your account, set exam dates, read your progress, share or publish a set when you ask, search community decks and set up study crews.
- **Profile pictures:** upload your own or pick one of 16 (CC0: [Open Peeps](https://www.openpeeps.com/) by Pablo Stanley, Lorelei by Lisa Wischofsky, Notionists by Zoish, and Thumbs and Pixel Art by [DiceBear](https://www.dicebear.com/)).
- **Community library and Crews:** Publish decks with subjects and filters, share read-only links, or create private study **Crews** joined by link or 6-letter code with a shared exam date.
- **Offline-first and multi-device sync:** Installable PWA with offline caching, local progress storage, and conflict-safe FSRS review log merging across devices.
- **Privacy-focused auth:** Supports Clerk (email, Google, Apple, passkeys with RS256 JWKS verification) or direct Google OAuth (`openid profile`), storing only first name and a keyed HMAC of the user ID, never storing email or tokens, with fail-closed sign-out that wipes browser storage and caches.
- **Optional Teach It Back:** AI-graded explanation practice (disabled by default until `TEACH_BACK = "on"` and `ANTHROPIC_API_KEY` are configured).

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

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Security

To report a security issue, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
