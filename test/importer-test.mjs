// The file upload's reader (src/importer.js): the rules that turn a file into cards, and that nothing is dropped unseen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { makeImporter, IMPORTER_JS } from '../src/importer.js';
import { world } from './fakes.mjs';

const im = makeImporter();
const file = (name, data) => ({ name, arrayBuffer: async () => new Uint8Array(Buffer.from(data)).buffer });
// A zip as Office writes one: deflated entries and a central directory.
function zip(parts) {
  const local = [], central = [];
  let at = 0;
  for (const [name, text] of Object.entries(parts)) {
    const n = Buffer.from(name), body = deflateRawSync(Buffer.from(text));
    const l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(body.length, 18); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(body.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(l, n, body); central.push(c, n);
    at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, dir, end]);
}
const pairs = (r) => r.cards.map((c) => [c.front, c.back]);

test('term and definition lines, in the ways notes write them', () => {
  for (const line of ['Osmosis: water moving', 'Osmosis - water moving', 'Osmosis \u2013 water moving', 'Osmosis = water moving', '\u2022 Osmosis -> water moving', '2. Osmosis\twater moving', 'Osmosis refers to water moving']) {
    assert.deepEqual(im.splitLine(line), ['Osmosis', 'water moving'], line);
  }
  assert.equal(im.splitLine('This means the cell shrinks over time'), null);
  assert.equal(im.splitLine('The cell shrinks when salt is added to the water around it'), null);
});

test('a powerpoint: title and bullets make a card, pairs their own, and the rest is listed', async () => {
  const sp = (ph, ...lines) => `<p:sp><p:nvSpPr><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : '<p:ph idx="1"/>'}</p:nvPr></p:nvSpPr><p:txBody>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
  const slide = (...shapes) => `<p:sld><p:cSld><p:spTree>${shapes.join('')}</p:spTree></p:cSld></p:sld>`;
  const r = await im.read(file('bio.pptx', zip({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="rId2" Target="slides/slide1.xml"/><Relationship Id="rId3" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide1.xml': slide(sp('title', 'Key terms'), sp('', 'Ribosome - builds proteins'), sp('sldNum', '2')),
    'ppt/slides/slide2.xml': slide(sp('title', 'Mitochondria'), sp('', 'Makes ATP', 'Has two membranes &amp; DNA')),
    'ppt/slides/_rels/slide2.xml.rels': '<Relationships><Relationship Id="rId1" Type="x/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    'ppt/notesSlides/notesSlide1.xml': slide(sp('body', 'ask about this on friday')),
  })));
  assert.deepEqual(pairs(r), [['Mitochondria', 'Makes ATP; Has two membranes & DNA'], ['Ribosome', 'builds proteins']]);
  assert.deepEqual(r.left, ['ask about this on friday']);
});

test('the title slide of a powerpoint is a leftover, not a card, and only the first slide', async () => {
  const sp = (ph, l) => `<p:sp><p:nvSpPr><p:nvPr><p:ph type="${ph}"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${l}</a:t></a:r></a:p></p:txBody></p:sp>`;
  const slide = (t, b) => `<p:sld><p:cSld><p:spTree>${sp('ctrTitle', t)}${sp('subTitle', b)}</p:spTree></p:cSld></p:sld>`;
  const r = await im.read(file('t.pptx', zip({ 'ppt/presentation.xml': '<p:presentation/>', 'ppt/slides/slide1.xml': slide('Bio 101: cells', 'Week 3'), 'ppt/slides/slide2.xml': slide('Osmosis', 'Water moving across a membrane') })));
  assert.deepEqual(pairs(r), [['Osmosis', 'Water moving across a membrane']]);
  assert.deepEqual(r.left, ['Bio 101: cells', 'Week 3']);
  const c = await im.read(file('c.pptx', zip({ 'ppt/presentation.xml': '<p:presentation/>', 'ppt/slides/slide1.xml': slide('Chapter 1: Cells', 'Week 3'), 'ppt/slides/slide2.xml': slide('Osmosis', 'Water moving across a membrane'), 'ppt/slides/slide3.xml': slide('Chapter 2: Genes', 'Week 4'), 'ppt/slides/slide4.xml': slide('Allele', 'One version of a gene') })));
  assert.deepEqual(c.cards.map((x) => [x.chapter, x.front]), [['Chapter 1: Cells', 'Osmosis'], ['Chapter 2: Genes', 'Allele']]);
});

test('a word file: bold terms, headings, tables, questions', async () => {
  const p = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  const r = await im.read(file('guide.docx', zip({ 'word/document.xml': `<w:document><w:body>
    ${p('Photosynthesis', 'Heading1')}${p('Plants make glucose from light.')}
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Stroma</w:t></w:r><w:r><w:t xml:space="preserve"> the fluid inside</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc>${p('C4')}</w:tc><w:tc>${p('corn')}</w:tc></w:tr></w:tbl>
    ${p('What gas is released?')}${p('oxygen')}</w:body></w:document>` })));
  assert.deepEqual(pairs(r), [['Stroma', 'the fluid inside'], ['C4', 'corn'], ['What gas is released?', 'oxygen'], ['Photosynthesis', 'Plants make glucose from light.']]);
  assert.deepEqual(r.left, []);
});

test('excel, markdown, web pages and rich text', async () => {
  const x = await im.read(file('v.xlsx', zip({ 'xl/workbook.xml': '<workbook/>', 'xl/sharedStrings.xml': '<sst><si><t>Term</t></si><si><t>Definition</t></si><si><t>la casa</t></si><si><t>the house</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row r="2"><c t="s"><v>2</v></c><c t="s"><v>3</v></c></row></sheetData></worksheet>' })));
  assert.deepEqual(pairs(x), [['la casa', 'the house']]);
  const m = await im.read(file('n.md', '## Moles\nA counting unit used in chemistry.\n- **Molar mass**: grams in one mole\n'));
  assert.deepEqual(pairs(m), [['Molar mass', 'grams in one mole'], ['Moles', 'A counting unit used in chemistry.']]);
  const h = await im.read(file('p.html', '<html><head><title>x</title></head><body><h2>Treaty</h2><p>It ended the war.</p><table><tr><td>1914</td><td>war begins</td></tr></table></body></html>'));
  assert.deepEqual(pairs(h), [['1914', 'war begins'], ['Treaty', 'It ended the war.']]);
  const t = await im.read(file('r.rtf', '{\\rtf1\\ansi{\\fonttbl\\f0 Times;}\\f0 Armistice: a stop to fighting\\par\n1917\\cell \n the US joins\\cell \\row\n}'));
  assert.deepEqual(pairs(t), [['Armistice', 'a stop to fighting'], ['1917', 'the US joins']]);
});

test('a plain list goes to the paste box as it is, and bad files say why', async () => {
  const csv = await im.read(file('q.csv', 'dog,perro\ncat,gato\n'));
  assert.equal(csv.list, 'dog,perro\ncat,gato\n');
  await assert.rejects(() => im.read(file('old.ppt', 'x')), /old/);
  await assert.rejects(() => im.read(file('a.bin', Buffer.from([1, 0, 2, 0]))), /kind/);
  await assert.rejects(() => im.read(file('x.pptx', Buffer.from([0x50, 0x4b, 1, 2]))), /damaged/);
});

test('long text under one title is split into cards that fit', () => {
  const r = im.toCards([{ kind: 'slide', title: 'Long', lines: Array.from({ length: 8 }, (_, i) => `point ${i} ${'word '.repeat(30)}`.trim()) }]);
  assert.ok(r.cards.length > 1);
  assert.ok(r.cards.every((c) => c.back.length <= 600));
  assert.equal(r.cards[1].front, 'Long (2)');
});

test('pdf pages: a slide page gives its big line as the title', () => {
  const item = (str, y, size, x = 40) => ({ str, x, y, size, width: str.length * size * 0.5 });
  const blocks = im.pdfBlocks([{ width: 720, height: 405, items: [item('Supply', 60, 34), item('What sellers offer', 140, 20), item('Rises with price', 175, 20)] }]);
  assert.deepEqual(blocks, [{ kind: 'slide', title: 'Supply', lines: ['What sellers offer', 'Rises with price'] }]);
});

test('the editor offers the upload and may run it; other pages keep the stricter policy', async () => {
  const w = await world({ CLERK_PUBLISHABLE_KEY: '' });
  const u = new URL((await w.fromDimpy('link', { uid: 'b'.repeat(32), name: 'Sam' })).url).searchParams.get('u');
  const get = (path) => w.req(path, { headers: { cookie: `__Host-o=${u}` } });
  const ed = await get('/study/new');
  assert.match(await ed.text(), /upload a file/);
  assert.match(ed.headers.get('content-security-policy'), /script-src 'nonce-[0-9a-f]+' 'self' 'wasm-unsafe-eval'/);
  assert.doesNotMatch((await get('/study')).headers.get('content-security-policy'), /wasm|script-src 'nonce-[0-9a-f]+' 'self'/);
  const js = await w.req('/import.js');
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal(await js.text(), IMPORTER_JS);
  assert.equal((await w.req('/vendor/1/nope.js')).status, 404);
});

test('a web page full of unclosed brackets does not freeze the reader', async () => {
  const at = Date.now();
  await im.read(file('x.html', '<'.repeat(200000)));
  assert.ok(Date.now() - at < 3000);
});

test('chapters: powerpoint sections and section slides, numbered titles, top headings, spreadsheet tabs', async () => {
  const sp = (ph, ...lines) => `<p:sp><p:nvSpPr><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : '<p:ph idx="1"/>'}</p:nvPr></p:nvSpPr><p:txBody>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
  const slide = (title, ...lines) => `<p:sld><p:cSld><p:spTree>${sp('title', title)}${lines.length ? sp('', ...lines) : ''}</p:spTree></p:cSld></p:sld>`;
  const deck = (extra) => ({
    'ppt/presentation.xml': `<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>${extra}</p:presentation>`,
    'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>',
  });
  const section = (name, id) => `<p14:section name="${name}" id="{x}"><p14:sldIdLst><p14:sldId id="${id}"/></p14:sldIdLst></p14:section>`;
  const chapters = async (parts, name = 'a.pptx') => (await im.read(file(name, zip(parts)))).cards.map((c) => [c.chapter, c.front]);

  assert.deepEqual(await chapters({ ...deck(`<p14:sectionLst>${section('Cells', 256)}${section('Genes', 257)}</p14:sectionLst>`),
    'ppt/slides/slide1.xml': slide('Organelle', 'Makes ATP'), 'ppt/slides/slide2.xml': slide('Allele', 'A version of a gene') }), [['Cells', 'Organelle'], ['Genes', 'Allele']]);

  const head = { 'ppt/slideLayouts/slideLayout1.xml': '<p:sldLayout type="secHead"/>', 'ppt/slideLayouts/slideLayout2.xml': '<p:sldLayout type="obj"/>' };
  const uses = (n) => `<Relationships><Relationship Id="rId1" Type="x/slideLayout" Target="../slideLayouts/slideLayout${n}.xml"/></Relationships>`;
  const d = await im.read(file('b.pptx', zip({ ...deck(''), ...head, 'ppt/slides/slide1.xml': slide('The cell'), 'ppt/slides/_rels/slide1.xml.rels': uses(1),
    'ppt/slides/slide2.xml': slide('Terms', 'Nucleus: holds DNA', 'Ribosome: builds protein'), 'ppt/slides/_rels/slide2.xml.rels': uses(2) })));
  // One chapter for every card is no chapters at all, and the section slide is not listed as a missed line.
  assert.deepEqual(d.cards.map((c) => c.chapter), [undefined, undefined]);
  assert.deepEqual(d.left, []);

  const n = im.toCards([{ kind: 'slide', title: 'Chapter 1', lines: ['Cells'] }, { kind: 'slide', title: 'Organelle', lines: ['Nucleus: holds DNA'] },
    { kind: 'slide', title: 'Chapter 2: Genetics', lines: [] }, { kind: 'slide', title: 'Chapter 2 (cont.)', lines: ['DNA: the code'] }]);
  assert.deepEqual(n.cards.map((c) => [c.chapter, c.front]), [['Chapter 1: Cells', 'Nucleus'], ['Chapter 2: Genetics', 'DNA']]);
  assert.deepEqual(n.left, []);

  const m = await im.read(file('n.md', '# Cells\nNucleus: holds DNA\nRibosome: builds protein\n# Genetics\nGene: unit of heredity\nAllele: a version of a gene\n'));
  assert.deepEqual(m.cards.map((c) => [c.chapter, c.front]), [['Cells', 'Nucleus'], ['Cells', 'Ribosome'], ['Genetics', 'Gene'], ['Genetics', 'Allele']]);
  assert.deepEqual(m.left, []);

  const row = (a, b) => `<worksheet><sheetData><row r="1"><c t="inlineStr"><is><t>${a}</t></is></c><c t="inlineStr"><is><t>${b}</t></is></c></row></sheetData></worksheet>`;
  assert.deepEqual(await chapters({ 'xl/workbook.xml': '<workbook><sheets><sheet name="Unit A" sheetId="1" r:id="rId1"/><sheet name="Unit B" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': row('casa', 'house'), 'xl/worksheets/sheet2.xml': row('perro', 'dog') }, 'v.xlsx'), [['Unit A', 'casa'], ['Unit B', 'perro']]);
});
