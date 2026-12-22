// /merge reads at most 1,000,000 bytes of body (PR2-L2): a content-length over the cap is a 413 before any read, and
// a body with no content-length or a lying one stops being read once it passes the cap. Through the real Worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A } from './fakes.mjs';

const MAX = 1000000;
const linkOf = async (w) => new URL((await w.fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
// A body that counts how many chunks were pulled from it.
const counted = (chunks, size) => {
  const seen = { n: 0 };
  const body = new ReadableStream({ pull(c) { if (seen.n >= chunks) return c.close(); seen.n++; c.enqueue(new Uint8Array(size).fill(32)); } }, { highWaterMark: 0 });
  return { body, seen };
};
const merge = (w, body, headers = {}) => w.req('/merge', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://cramdeck.example', ...headers }, body, duplex: 'half' });

test('/merge: a content-length over the cap is a 413 and the body is never read', async () => {
  const w = await world();
  const { body, seen } = counted(4, 1024);
  const r = await merge(w, body, { 'content-length': String(MAX + 1) });
  assert.equal(r.status, 413);
  assert.equal(seen.n, 0);
});

test('/merge: a 5 MB body with no content-length or a lying one stops being read past the cap', async () => {
  const w = await world();
  for (const headers of [{}, { 'content-length': '10' }]) {
    const { body, seen } = counted(80, 65536); // 5 MB in 64 KB chunks
    const r = await merge(w, body, headers);
    assert.equal(r.status, 413, JSON.stringify(headers));
    assert.ok(seen.n <= 18, `${seen.n} chunks read`);
  }
});

test('/merge: exactly the cap is read, a small merge still works, and cross-site is refused before any read', async () => {
  const w = await world();
  const u = await linkOf(w);
  const ok = JSON.stringify({ u, src: 'abcabcabcabc', title: 'Bio', cards: [{ front: 'a', back: 'b' }] });
  const full = ok + ' '.repeat(MAX - new TextEncoder().encode(ok).length);
  const atCap = await merge(w, full);
  assert.notEqual(atCap.status, 413);
  assert.equal(atCap.status, 200);
  assert.equal((await merge(w, ok)).status, 200);
  const { body, seen } = counted(4, 1024);
  assert.equal((await merge(w, body, { origin: 'https://evil.example' })).status, 403);
  assert.equal(seen.n, 0);
});
