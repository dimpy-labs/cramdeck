// The libraries a page runs on the student's device: pdf.js reads PDFs and tesseract.js reads scans and photos for the
// file upload (src/importer.js), and KaTeX draws the math on a set kept only in the browser (src/cards.js). They are
// served from this domain, so a student's browser talks only to Cramdeck, and each file must match the hash of the
// pinned release or it is not served.
const CDN = 'https://cdn.jsdelivr.net/npm';
const FILES = {
  'pdf.mjs': ['pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs', '522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42'],
  'pdf.worker.mjs': ['pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs', 'b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31'],
  'ocr.mjs': ['tesseract.js@7.0.0/dist/tesseract.esm.min.js', '64871d76c75609fd5413b88a8171e2ef40deedd77d5875ba23df104b2d05eb29'],
  'ocr.worker.js': ['tesseract.js@7.0.0/dist/worker.min.js', '576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d'],
  'ocr.core.js': ['tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js', 'c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38'],
  'katex.mjs': ['katex@0.19.1/dist/katex.mjs', '5f0c3749f8b28ce1a63b68de34d3950bb4aa1a9e0130865e4b09ecc9a250c8b7'],
  'contrib/mhchem.mjs': ['katex@0.19.1/dist/contrib/mhchem.mjs', 'd590d100ede9335bda7648d029db5510877205538af36b53d56cd8bac1de79c1'],
  'eng.traineddata.gz': ['@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz', '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91'],
};
// The path carries this, so a new release is a new address and browsers may keep a file for a year.
export const VENDOR = '/vendor/1';

export async function vendorAsset(name) {
  if (!Object.hasOwn(FILES, name)) return null;
  const [path, hash] = FILES[name];
  const r = await fetch(`${CDN}/${path}`, { cf: { cacheEverything: true, cacheTtl: 86400 } });
  if (!r.ok) return new Response('Not available', { status: 502 });
  const bytes = await r.arrayBuffer();
  const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (got !== hash) { console.error('vendor: hash mismatch', name); return new Response('Not available', { status: 502 }); }
  const type = name.endsWith('.gz') ? 'application/gzip' : 'text/javascript; charset=utf-8';
  return new Response(bytes, { headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}
