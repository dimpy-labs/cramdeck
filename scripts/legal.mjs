// Copies the legal drafts in legal/Active into src/legaltext.js, which /privacy and /terms show. Run: npm run legal.
// test/legal-test.mjs fails when the two differ.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../legal/Active/${name} 2026-11-19 (Draft)/${name}.md`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
writeFileSync(new URL('../src/legaltext.js', import.meta.url), `// Made by \`npm run legal\` from the drafts in legal/Active. Edit them there, never here.
export const PRIVACY = ${JSON.stringify(read('Cramdeck Privacy Policy'))};
export const TERMS = ${JSON.stringify(read('Cramdeck Terms of Service'))};
`);
