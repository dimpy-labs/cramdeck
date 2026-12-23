# Cramdeck

**Know it by exam day.** Free, open-source flashcards that tell you what to study each day until your exam.

**[Open Cramdeck](https://cramdeck.fyi)** · [Make a set, no sign-up](https://cramdeck.fyi/new) · [Browse decks](https://cramdeck.fyi/community)

![Three Cramdeck screens: a set with an exam date and a readiness score, a flashcard, and a learn question](.github/images/cramdeck.png)

## What it does

- **Start without an account.** Make a set and study it right away. It stays in your browser until you sign up.
- **Bring what you have.** Paste from Quizlet or Anki, or turn a PowerPoint, PDF, Word file or photo of your notes into cards. Files are read on your device and never uploaded.
- **Study your way.** Flashcards, learn and practice tests.
- **Play your cards.** Match, falling cards and clear the board. Falling cards takes a close answer and shows you the exact one.
- **Plan it before you start.** [See how many cards a day](https://cramdeck.fyi/guides/flashcards-per-day) you need before your exam.
- **Add your exam date.** See how ready you are and what to do today. The last three days go to your weakest cards.
- **Review at the right time.** FSRS-6 spaced repetition brings each card back when you are about to forget it.
- **Write real math.** `$x^2$` and `$\ce{H2O}$` show up as formulas.
- **Study together.** Share a link, publish a deck, or start a crew: split the chapters, fill a weekly goal and play a live round together.
- **Use your own AI.** Connect Claude or ChatGPT and ask it to write a set into your account.

No ads and no trackers. It installs on your phone and works offline.

## Run it yourself

You need Node.js 22.13 or newer.

```bash
npm ci
npm test
npm run smoke   # clicks through the real pages in headless Chrome
```

Cramdeck is one Cloudflare Worker with no framework. Copy `wrangler.example.toml` to `wrangler.toml` and `.dev.vars.example` to `.dev.vars`, fill them in, then run `npx wrangler dev`.

<details>
<summary><b>How it is built</b></summary>

| Part | Where |
|---|---|
| Routes, pages and the offline worker | `src/index.js` |
| Study modes, exam readiness and the set page | `src/cards.js` |
| Spaced repetition (FSRS-6) | `src/fsrs.js` |
| Files to cards, by rules and without AI | `src/importer.js` |
| MCP server for Claude and ChatGPT | `src/mcp.js`, `src/apps.js` |
| Sign-in with Clerk, or directly with Google | `src/cramclerk.js`, `src/cramgoogle.js` |

Each account is its own Durable Object, and published decks are listed in D1. Cramdeck stores a first name and a one-way code made from the sign-in ID, never an email address or a password. If Chrome is not in the usual place for the smoke run, set `CHROME` to its path.

</details>

## Contributing

Ideas and fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems through [SECURITY.md](SECURITY.md).

## Credits

Profile pictures are CC0: [Open Peeps](https://www.openpeeps.com/) by Pablo Stanley, Lorelei by Lisa Wischofsky, Notionists by Zoish, and Thumbs and Pixel Art by [DiceBear](https://www.dicebear.com/).

[MIT license](LICENSE). Made by [Dimpy Labs](https://dimpylabs.us).
