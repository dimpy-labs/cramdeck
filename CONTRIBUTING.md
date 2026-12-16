# Contributing to Cramdeck

Thanks for helping make Cramdeck better.

## Setup

Cramdeck runs on Node.js 22.13+ with minimal dependencies (`katex` at runtime, `wrangler` for dev/deploy).

```bash
git clone https://github.com/dimpy-labs/cramdeck.git
cd cramdeck
npm ci
npm test
```

If you change any UI or client script, also run the headless Chrome smoke test:

```bash
npm run smoke
```

## Guidelines

- **Keep it small and dependency-free:** Cramdeck ships as a single Cloudflare Worker with vanilla HTML/CSS/JS and KaTeX. Avoid adding build steps or frontend frameworks unless discussed in an issue first.
- **Match the existing visual language:** Reuse the shared page frame (`src/frame.js`), chips, pills, and light/dark CSS variables. Test both mobile (390px) and desktop layouts in light and dark mode.
- **Security and privacy first:** Never introduce unescaped user HTML, cross-site state changes without `sameSite()` checks, or extra personal data collection.
- **Tests required:** Every bug fix or feature must include unit tests under `test/` using `node:test` and `test/fakes.mjs`.
- **Legal text sync:** If you edit files in `legal/Active`, run `npm run legal` and commit the updated `src/legaltext.js`.

## Pull Requests

1. Fork the repo and create a feature branch from `main`.
2. Make focused commits with clear descriptions.
3. Verify `npm test` (and `npm run smoke` for UI changes) pass.
4. Open a pull request describing what changed and why.
