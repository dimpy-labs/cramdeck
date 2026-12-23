// Turns a student's file into flashcards in their own browser, with rules and no AI. The file is never uploaded.
// makeImporter is served to the editor page as /import.js (its own source, below), so it must stay self-contained:
// no imports and nothing from outside its body. Tests call it in Node.
//
// Every line of the file becomes part of a card or is listed in `left`, so nothing is dropped unseen. The exceptions
// are a heading whose lines all made cards of their own, slide numbers, dates, and running headers and footers.
export function makeImporter() {
  const MAX_UNZIPPED = 80e6;
  const clean = (t) => String(t ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\ufeff]/g, '').replace(/[ \u00a0]+/g, ' ').trim();
  const BULLET = /^\s*(?:[\u2022\u2023\u25aa\u25ab\u25cf\u25cb\u25a0\u25a1\u25e6\u2043\u2219\u27a2\u2713\u00b7\uf0b7\uf0a7\uf0d8*>-]|\d{1,3}[.)]|[a-z][.)])\s+/i;
  const unbullet = (t) => clean(t).replace(BULLET, '').trim();

  // ---------- Rules: what counts as a card ----------
  const PRONOUN = /^(?:this|that|these|those|it|they|there|he|she|we|you|i|which|what|who|here|so|but|and|also|for|if|when|then|one|each|some|most|all|many|note|example|e\.g)\b/i;
  const words = (t) => t.split(/\s+/).filter(Boolean).length;
  const isTerm = (t) => t.length > 0 && t.length <= 80 && words(t) <= 10 && !/[.!?]$/.test(t) && /[\p{L}\p{N}$\\]/u.test(t);

  // "term: definition" and its cousins, on one line.
  function splitLine(line) {
    const t = unbullet(line);
    const tab = t.indexOf('\t');
    if (tab > 0) {
      const a = clean(t.slice(0, tab)), b = clean(t.slice(tab + 1).replace(/\t+/g, ' '));
      return a && b ? [a, b] : null;
    }
    const m = t.match(/^(.+?)(?:\s+[-\u2013\u2014=]\s+|\s*[\u2013\u2014]\s*|\s*(?:=>|->|\u2192)\s*|:\s+)(.+)$/);
    if (m && isTerm(clean(m[1])) && clean(m[2]).length > 1 && !PRONOUN.test(m[1])) return [clean(m[1]), clean(m[2])];
    const d = t.match(/^(.{2,60}?)\s+(?:is defined as|are defined as|is known as|refers to|refer to|means)\s+(.{8,})$/i);
    if (d && isTerm(d[1]) && words(d[1]) <= 6 && !PRONOUN.test(d[1])) return [clean(d[1]), clean(d[2])];
    return null;
  }

  const SKIP_TITLE = /^(?:agenda|outline|overview|contents|table of contents|objectives|questions\??|thank you[.!]?|thanks[.!]?|the end|references|sources|works cited|bibliography)$/i;
  const Q_MARK = /^(?:q|question)\s*\d*\s*[:.)]\s*/i;
  const A_MARK = /^(?:a|ans|answer)\s*[:.)]\s*/i;
  const join = (lines) => lines.join('; ');

  // Chapters (the card's `chapter`): the file's own marks when it has them (PowerPoint sections and section slides,
  // named spreadsheet tabs: a block's `chapter`), else titles like "Chapter 3" or "Unit 2", else top headings with two
  // cards or more apiece. A file that comes to one chapter gets none.
  const CHAPTER = /^(?:chapter|ch\.|unit|module|lecture|section|part|week|topic)\s*(?:\d{1,3}\b|[ivx]{1,6}\b)/i;
  const numbered = (t) => (CHAPTER.exec(t)?.[0] || '').toLowerCase().replace(/\s+/g, ' ');

  // blocks: { kind: 'slide', title, lines, extra } | { kind: 'heading' | 'line' | 'row' | 'term', text, cells, term, def }
  function toCards(blocks) {
    let chapter = '';
    const marked = blocks.some((b) => b.chapter);
    const texts = blocks.map((b) => unbullet(b.kind === 'slide' ? b.title || '' : b.kind === 'heading' ? b.text : ''));
    const byTop = !marked && !texts.some((t) => CHAPTER.test(t)) && blocks.filter((b) => b.top).length > 1;
    const enter = (name) => {
      const next = clean(name).replace(/\s*[-(]?\s*cont(?:inued|'d|\.)?\s*\)?$/i, '').slice(0, 60);
      // "Chapter 3: review" is still chapter 3.
      if (next && !(numbered(next) && numbered(next) === numbered(chapter))) chapter = next;
    };
    const tag = (c) => (chapter ? { ...c, chapter } : c);
    const cards = [], left = [], seen = new Map();
    const add = (front, back) => {
      front = unbullet(front); back = clean(back);
      if (!front || !back) { if (front || back) left.push(front || back); return; }
      if (/^(?:term|word|vocab(?:ulary)?|concept|front|question)$/i.test(front) && /^(?:definition|meaning|description|back|answer)$/i.test(back)) return;
      const k = front.toLowerCase();
      const at = seen.get(k);
      if (at === undefined) { seen.set(k, cards.length); cards.push(tag({ front: front.slice(0, 300), back: back.slice(0, 600) })); if (front.length > 300 || back.length > 600) left.push(`cut short, check this card: ${front.slice(0, 60)}`); return; }
      if (cards[at].back === back.slice(0, 600)) return;
      const both = `${cards[at].back}; ${back}`;
      if (both.length <= 600) cards[at].back = both;
      else { let n = 2; while (seen.has(`${k} (${n})`)) n += 1; seen.set(`${k} (${n})`, cards.length); cards.push(tag({ front: `${front} (${n})`.slice(0, 300), back: back.slice(0, 600) })); }
    };
    // A heading or slide title whose lines are not cards of their own becomes one card, split when too long.
    const titled = (title, lines) => {
      const parts = [[]];
      for (const l of lines) {
        if (parts.at(-1).length && join([...parts.at(-1), l]).length > 600) parts.push([]);
        parts.at(-1).push(l);
      }
      parts.forEach((p, i) => add(i ? `${title} (${i + 1})` : title, join(p)));
    };
    // Lines under one title: pairs and question/answers first, the rest is the title's answer.
    const consume = (lines, title) => {
      const rest = [];
      for (let i = 0; i < lines.length; i += 1) {
        const line = unbullet(lines[i]);
        if (!line) continue;
        const marked = Q_MARK.test(line);
        const q = line.replace(Q_MARK, '');
        if (marked || (q.endsWith('?') && q.length > 8)) {
          const ans = [];
          while (i + 1 < lines.length) {
            const n = unbullet(lines[i + 1]);
            if (!n) { i += 1; continue; }
            if (Q_MARK.test(n) || (n.endsWith('?') && !A_MARK.test(n))) break;
            if (ans.length && (splitLine(n) || join([...ans, n]).length > 600)) break;
            ans.push(n.replace(A_MARK, ''));
            i += 1;
            if (A_MARK.test(n)) break;
          }
          if (ans.length) add(q, join(ans)); else left.push(line);
          continue;
        }
        const pair = splitLine(lines[i]);
        if (pair) add(pair[0], pair[1]); else rest.push(line);
      }
      if (!rest.length) return;
      if (title && !SKIP_TITLE.test(title)) titled(title, rest);
      else left.push(...rest);
    };
    let head = '', run = [];
    const flush = () => {
      const before = cards.length;
      if (run.length) consume(run, head);
      else if (head && head.slice(0, 60) !== chapter) left.push(head);
      // A heading over lines that made no card is listed with them.
      if (run.length && cards.length === before && head && !left.includes(head)) left.push(head);
      head = ''; run = [];
    };
    for (const b of blocks) {
      if (b.kind === 'slide') {
        flush();
        if (b.cover?.length) left.push(...b.cover);
        const title = unbullet(b.title || '');
        let lines = (b.lines || []).map(clean).filter(Boolean);
        const mark = marked ? b.chapter : CHAPTER.test(title) && title;
        if (mark) {
          // A slide that only opens a chapter (a title, at most a short subtitle) is its name, not a card.
          const opens = (b.divider || CHAPTER.test(title)) && lines.length < 2 && (!lines[0] || (lines[0].length <= 60 && !splitLine(lines[0]) && !/[.?!]$/.test(lines[0])));
          enter(opens && lines[0] && numbered(title) === title.toLowerCase().replace(/\s+/g, ' ') ? `${title}: ${lines[0]}` : mark);
          if (opens) { if (b.extra?.length) consume(b.extra.map(clean).filter(Boolean), ''); continue; }
        }
        const before = cards.length;
        if (lines.length) consume(lines, title);
        if (title && !lines.length) left.push(title);
        else if (title && cards.length === before && SKIP_TITLE.test(title)) left.push(title);
        if (b.extra?.length) consume(b.extra.map(clean).filter(Boolean), '');
        continue;
      }
      if (marked && b.chapter) { flush(); enter(b.chapter); }
      if (b.kind === 'heading') {
        flush();
        head = unbullet(b.text);
        if (!marked && (CHAPTER.test(head) || (byTop && b.top))) enter(head);
      } else if (b.kind === 'row') {
        const full = b.cells.map(clean).filter(Boolean);
        if (full.length < 2) { if (full.length) run.push(full[0]); continue; }
        add(full[0], full.slice(1).join(', '));
      } else if (b.kind === 'term') add(b.term, b.def);
      else if (clean(b.text)) run.push(clean(b.text));
    }
    flush();
    const groups = new Set(cards.map((c) => c.chapter || '')).size;
    if (groups < 2 || (byTop && cards.length < groups * 2)) for (const c of cards) delete c.chapter;
    return { cards, left: [...new Set(left.filter(Boolean))] };
  }

  // ---------- Zip and XML, enough for Office and OpenDocument files ----------
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let end = -1;
    for (let i = u8.length - 22; i >= 0 && i > u8.length - 66000; i -= 1) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('damaged');
    const files = new Map();
    let at = v.getUint32(end + 16, true);
    for (let i = 0; i < v.getUint16(end + 10, true) && at + 46 <= u8.length; i += 1) {
      const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(u8.subarray(at + 46, at + 46 + nameLen));
      files.set(name, { method, size, local });
      at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    let total = 0;
    const read = async (name) => {
      const f = files.get(name);
      if (!f) return '';
      const start = f.local + 30 + v.getUint16(f.local + 26, true) + v.getUint16(f.local + 28, true);
      const raw = u8.subarray(start, start + f.size);
      if (f.method === 0) return new TextDecoder().decode(raw);
      const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const parts = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > MAX_UNZIPPED) { await reader.cancel(); throw new Error('big'); }
        parts.push(value);
      }
      return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
    };
    return { has: (n) => files.has(n), names: () => [...files.keys()], read };
  }
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014', rarr: '\u2192', bull: '\u2022', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', deg: '\u00b0', times: '\u00d7' };
  const decode = (t) => t.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? all;
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
  const attr = (tag, name) => decode((tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1] || '');
  const all = (xml, re) => xml.match(re) || [];
  const rels = async (zip, part) => {
    const slash = part.lastIndexOf('/');
    const xml = await zip.read(`${part.slice(0, slash)}/_rels/${part.slice(slash + 1)}.rels`);
    return all(xml, /<Relationship\b[^>]*>/g).map((r) => {
      const target = attr(r, 'Target');
      const path = target.startsWith('/') ? target.slice(1) : `${part.slice(0, slash)}/${target}`;
      const out = [];
      for (const s of path.split('/')) if (s === '..') out.pop(); else if (s !== '.') out.push(s);
      return { id: attr(r, 'Id'), type: attr(r, 'Type'), path: out.join('/') };
    });
  };

  // ---------- PowerPoint ----------
  // Paragraphs of DrawingML text (a:p), with line breaks and tabs kept.
  const aParas = (xml) => all(xml, /<a:p[ >][\s\S]*?<\/a:p>/g).flatMap((p) => decode(all(p, /<a:t(?: [^>]*)?>[^<]*<\/a:t>|<a:br\b[^>]*>|<a:tab\/>/g)
    .map((x) => (x.startsWith('<a:br') ? '\n' : x.startsWith('<a:tab') ? '\t' : x.replace(/<[^>]+>/g, ''))).join('')).split('\n')).map(clean).filter(Boolean);
  async function pptx(zip) {
    const main = await zip.read('ppt/presentation.xml');
    const byId = new Map((await rels(zip, 'ppt/presentation.xml')).map((r) => [r.id, r.path]));
    const listed = all(main, /<p:sldId\b[^>]*>/g).map((s) => ({ id: attr(s, 'id'), path: byId.get(attr(s, 'r:id')) })).filter((s) => s.path);
    let slides = listed.map((s) => s.path);
    if (!slides.length) slides = zip.names().filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
    const sections = all(main, /<p14:section\b[\s\S]*?<\/p14:section>/g)
      .map((s) => ({ name: clean(attr(s.slice(0, s.indexOf('>') + 1), 'name')), ids: all(s, /<p14:sldId\b[^>]*>/g).map((x) => attr(x, 'id')) }))
      .filter((s) => s.ids.length && s.name && !/^(?:default|untitled) section$/i.test(s.name));
    const starts = new Map(sections.length > 1 ? sections.map((s) => [listed.find((x) => s.ids.includes(x.id))?.path, s.name]) : []);
    const layouts = new Map();
    const sectionSlide = async (path) => {
      if (!layouts.has(path)) layouts.set(path, /<p:sldLayout\b[^>]*\btype="secHead"/.test(await zip.read(path)));
      return layouts.get(path);
    };
    const blocks = [];
    for (const path of slides) {
      const xml = await zip.read(path);
      let title = '';
      let cover = false, words = [];
      const lines = [], extra = [];
      for (const shape of all(xml, /<p:sp>[\s\S]*?<\/p:sp>|<a:tbl>[\s\S]*?<\/a:tbl>/g)) {
        if (shape.startsWith('<a:tbl>')) {
          for (const tr of all(shape, /<a:tr\b[\s\S]*?<\/a:tr>/g)) {
            const cells = all(tr, /<a:tc\b[\s\S]*?<\/a:tc>/g).map((c) => aParas(c).join(' '));
            lines.push(cells.filter(Boolean).join('\t'));
          }
          continue;
        }
        const ph = (shape.match(/<p:ph\b[^>]*>/) || [''])[0];
        const type = attr(ph, 'type');
        if (/^(?:sldNum|dt|ftr|hdr)$/.test(type)) continue;
        const paras = aParas(shape);
        if (!title && /^(?:title|ctrTitle)$/.test(type)) title = paras.join(' ');
        else lines.push(...paras);
        if (type === 'ctrTitle') cover = true;
      }
      const links = await rels(zip, path);
      // SmartArt keeps its words in a part of its own.
      for (const r of links.filter((x) => x.type.endsWith('/diagramData'))) lines.push(...aParas(await zip.read(r.path)));
      for (const r of links.filter((x) => x.type.endsWith('/notesSlide'))) {
        for (const shape of all(await zip.read(r.path), /<p:sp>[\s\S]*?<\/p:sp>/g)) if (/<p:ph\b[^>]*type="body"/.test(shape)) extra.push(...aParas(shape));
      }
      // The deck's own title slide (its name, the week, the professor) is not a card. Its words go to the leftovers.
      if (cover && path === slides[0] && !CHAPTER.test(title) && lines.length < 4 && !lines.some(splitLine)) { words = [title, ...lines].filter(Boolean); title = ''; lines.length = 0; }
      // A slide with text boxes and no title placeholder: a short first line followed by others reads as its title.
      if (!title && lines.length > 1 && lines[0].length <= 80 && !splitLine(lines[0]) && !BULLET.test(lines[0])) title = lines.shift();
      const layout = links.find((x) => x.type.endsWith('/slideLayout'));
      const divider = !starts.size && Boolean(title) && Boolean(layout) && await sectionSlide(layout.path);
      blocks.push({ kind: 'slide', title, lines, extra, cover: words, ...(starts.has(path) ? { chapter: starts.get(path) } : divider ? { chapter: title, divider } : {}) });
    }
    return blocks;
  }

  // ---------- Word ----------
  async function docx(zip) {
    const xml = await zip.read('word/document.xml');
    const headings = new Set(all(await zip.read('word/styles.xml'), /<w:style\b[\s\S]*?<\/w:style>/g)
      .filter((s) => /<w:name w:val="(?:heading \d|title|subtitle)"/i.test(s)).map((s) => attr(s, 'w:styleId')));
    const tops = new Set(all(await zip.read('word/styles.xml'), /<w:style\b[\s\S]*?<\/w:style>/g)
      .filter((s) => /<w:name w:val="heading 1"/i.test(s)).map((s) => attr(s, 'w:styleId')));
    const runs = (p) => all(p, /<w:r[ >][\s\S]*?<\/w:r>/g).map((r) => ({
      bold: /<w:b(?: w:val="(?:1|true|on)")?\s*\/>/.test((r.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0]),
      text: decode(all(r, /<w:t(?: [^>]*)?>[^<]*<\/w:t>|<w:tab\/>|<w:br\b[^>]*\/>|<w:cr\/>/g).map((x) => (x.startsWith('<w:tab') ? '\t' : /^<w:(?:br|cr)/.test(x) ? '\n' : x.replace(/<[^>]+>/g, ''))).join('')),
    })).filter((r) => r.text);
    const blocks = [];
    for (const el of all(xml, /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\/>|<w:p[ >][\s\S]*?<\/w:p>/g)) {
      if (el.startsWith('<w:tbl>')) {
        for (const tr of all(el, /<w:tr[ >][\s\S]*?<\/w:tr>/g)) blocks.push({ kind: 'row', cells: all(tr, /<w:tc>[\s\S]*?<\/w:tc>/g).map((c) => all(c, /<w:p[ >][\s\S]*?<\/w:p>/g).map((p) => runs(p).map((r) => r.text).join('')).join(' ')) });
        continue;
      }
      const rs = runs(el);
      const text = rs.map((r) => r.text).join('');
      if (!clean(text)) continue;
      const style = attr((el.match(/<w:pStyle\b[^>]*>/) || [''])[0], 'w:val');
      if (headings.has(style) || /^(?:heading\d|title)$/i.test(style)) { blocks.push({ kind: 'heading', text, ...(tops.has(style) || /^heading1$/i.test(style) ? { top: true } : {}) }); continue; }
      // A bold opening followed by plain words is a term and what it means.
      let k = 0;
      while (k < rs.length && (rs[k].bold || !rs[k].text.trim())) k += 1;
      const term = unbullet(rs.slice(0, k).map((r) => r.text).join('')).replace(/[\s:\-\u2013\u2014=]+$/, '');
      const def = clean(rs.slice(k).map((r) => r.text).join('')).replace(/^[\s:\-\u2013\u2014=]+/, '');
      if (k && term && def.length > 1 && isTerm(term)) { blocks.push({ kind: 'term', term, def }); continue; }
      if (k === rs.length && clean(text).length <= 80 && !splitLine(text) && !BULLET.test(text) && !/<w:numPr>/.test(el) && !/[.?!]$/.test(clean(text))) { blocks.push({ kind: 'heading', text }); continue; }
      for (const line of text.split('\n')) blocks.push({ kind: 'line', text: line });
    }
    return blocks;
  }

  // ---------- OpenDocument (Google Docs and Slides export these too) ----------
  const odText = (x) => decode(x.replace(/<text:tab\/>/g, '\t').replace(/<text:s(?: [^>]*)?\/>/g, ' ').replace(/<text:line-break\/>/g, '\n').replace(/<[^>]+>/g, ''));
  const odRows = (table) => all(table, /<table:table-row\b[\s\S]*?<\/table:table-row>/g).map((tr) => ({ kind: 'row', cells: all(tr, /<table:table-cell\b[^>]*\/>|<table:table-cell\b[\s\S]*?<\/table:table-cell>/g).map((c) => all(c, /<text:p\b[\s\S]*?<\/text:p>/g).map(odText).join(' ')) }));
  async function opendocument(zip) {
    const xml = (await zip.read('content.xml')).replace(/<office:automatic-styles>[\s\S]*?<\/office:automatic-styles>/, '');
    if (/<draw:page\b/.test(xml)) {
      return all(xml, /<draw:page\b[\s\S]*?<\/draw:page>/g).map((page) => {
        let title = '';
        const lines = [];
        const body = page.replace(/<presentation:notes\b[\s\S]*?<\/presentation:notes>/g, '');
        for (const frame of all(body, /<draw:frame\b[\s\S]*?<\/draw:frame>|<draw:custom-shape\b[\s\S]*?<\/draw:custom-shape>/g)) {
          if (/presentation:class="(?:page-number|date-time|footer|header)"/.test(frame)) continue;
          if (/<table:table\b/.test(frame)) { for (const r of odRows(frame)) lines.push(r.cells.filter(Boolean).join('\t')); continue; }
          const paras = all(frame, /<text:p\b[^>]*\/>|<text:p\b[\s\S]*?<\/text:p>/g).map((p) => clean(odText(p))).filter(Boolean);
          if (!title && /presentation:class="title"/.test(frame)) title = paras.join(' ');
          else lines.push(...paras);
        }
        return { kind: 'slide', title, lines };
      });
    }
    return all(xml, /<table:table[ >][\s\S]*?<\/table:table>|<text:h\b[\s\S]*?<\/text:h>|<text:p\b[^>]*\/>|<text:p\b[\s\S]*?<\/text:p>/g).flatMap((el) => {
      if (el.startsWith('<table:table')) return odRows(el);
      if (el.startsWith('<text:h')) return [{ kind: 'heading', text: odText(el), ...(attr(el.slice(0, el.indexOf('>') + 1), 'text:outline-level') === '1' ? { top: true } : {}) }];
      return odText(el).split('\n').map((text) => ({ kind: 'line', text }));
    });
  }

  // ---------- Excel ----------
  async function xlsx(zip) {
    const si = (x) => decode(all(x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''), /<t(?: [^>]*)?>[^<]*<\/t>/g).map((t) => t.replace(/<[^>]+>/g, '')).join(''));
    const shared = all(await zip.read('xl/sharedStrings.xml'), /<si>[\s\S]*?<\/si>|<si\/>/g).map(si);
    const blocks = [];
    const byId = new Map((await rels(zip, 'xl/workbook.xml')).map((r) => [r.id, r.path]));
    const tabs = new Map(all(await zip.read('xl/workbook.xml'), /<sheet\b[^>]*>/g).map((s) => [byId.get(attr(s, 'r:id')), attr(s, 'name')]));
    for (const name of zip.names().filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()) {
      const tab = tabs.size > 1 && !/^sheet\s*\d+$/i.test(tabs.get(name) || '') ? tabs.get(name) : '';
      let first = true;
      for (const row of all(await zip.read(name), /<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)) {
        const cells = all(row, /<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g).map((c) => {
          const t = attr(c.slice(0, c.indexOf('>') + 1), 't');
          if (t === 'inlineStr') return si(c);
          const val = decode((c.match(/<v>([^<]*)<\/v>/) || [])[1] || '');
          return t === 's' ? shared[Number(val)] || '' : val;
        });
        if (cells.some(clean)) { blocks.push({ kind: 'row', cells, ...(tab && first ? { chapter: tab } : {}) }); first = false; }
      }
    }
    return blocks;
  }

  // ---------- Text, Markdown, web pages, rich text ----------
  function markdown(text) {
    const blocks = [];
    for (let line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
      line = line.trimEnd();
      if (!line.trim() || /^\s*(?:```|---+|===+|\|?[\s:|-]+\|[\s:|-]*$)/.test(line)) continue;
      const h = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
      if (h) { blocks.push({ kind: 'heading', text: h[2].replace(/\*\*|__/g, ''), ...(h[1] === '#' ? { top: true } : {}) }); continue; }
      if (/^\s*\|.*\|\s*$/.test(line)) { blocks.push({ kind: 'row', cells: line.trim().slice(1, -1).split('|').map((c) => c.replace(/\*\*|__|`/g, '')) }); continue; }
      const bold = unbullet(line).match(/^(?:\*\*|__)(.+?)(?:\*\*|__)\s*[:\-\u2013\u2014=]?\s*(.+)$/);
      if (bold) { blocks.push({ kind: 'term', term: bold[1].replace(/:$/, ''), def: bold[2].replace(/\*\*|__/g, '') }); continue; }
      blocks.push({ kind: 'line', text: line.replace(/\*\*|__|`/g, '') });
    }
    return blocks;
  }
  // A web page is rewritten as Markdown (headings, table rows, bold terms) and read the same way.
  function html(text) {
    const flat = (x) => clean(x.replace(/<[^<>]+>/g, ' ')).replace(/\|/g, '/');
    const md = String(text)
      .replace(/<(script|style|head|svg|noscript)\b[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\r?\n/g, ' ')
      .replace(/<tr\b[^<>]*>([\s\S]*?)<\/tr>/gi, (m, row) => `\n|${all(row, /<t[dh]\b[^<>]*>[\s\S]*?<\/t[dh]>/gi).map(flat).join('|')}|\n`)
      .replace(/<dt\b[^<>]*>([\s\S]*?)<\/dt>\s*<dd\b[^<>]*>([\s\S]*?)<\/dd>/gi, (m, t, d) => `\n**${flat(t)}** ${flat(d)}\n`)
      .replace(/<(h[1-6])\b[^<>]*>([\s\S]*?)<\/\1>/gi, (m, h, t) => `\n# ${flat(t)}\n`)
      .replace(/<(?:b|strong)\b[^<>]*>([\s\S]*?)<\/(?:b|strong)>/gi, (m, t) => `**${t}**`)
      .replace(/<\/?(?:p|li|ul|ol|div|br|blockquote|pre|table|tbody|thead|body|html|section|article)\b[^<>]*>/gi, '\n')
      .replace(/<[^<>]+>/g, '');
    return markdown(decode(md));
  }
  function rtf(text) {
    // Line breaks in the file itself mean nothing in RTF, except one escaped with a backslash.
    const out = String(text).replace(/\\\r?\n/g, '\\par ').replace(/(\\[a-z]+-?\d*)[\r\n]+/gi, '$1 ').replace(/[\r\n]+/g, '')
      .replace(/\{\\(?:\*|fonttbl|colortbl|stylesheet|info|pict)[^{}]*(?:\{[^{}]*(?:\{[^{}]*\})*[^{}]*\})*[^{}]*\}/g, '')
      .replace(/\\'([0-9a-f]{2})/gi, (m, h) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(h, 16))))
      .replace(/\\u(-?\d+)\s?\??/g, (m, n) => String.fromCharCode((Number(n) + 65536) % 65536))
      .replace(/\\(?:par|line|row)\b ?/g, '\n').replace(/\\(?:tab|cell)\b ?/g, '\t')
      .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
    return out.split('\n').map((t) => ({ kind: 'line', text: t.replace(/\t+$/, '') }));
  }

  // Text read from a picture: a wide gap is a table's column, and a line that carries on in lower case is one sentence.
  function scanned(text) {
    const lines = [];
    for (const raw of String(text).split('\n')) {
      const line = raw.replace(/^[‘’'`|]\s*(?=[A-Z])/, '').trim().replace(/ {3,}/g, '\t');
      const prev = lines.at(-1);
      if (prev && /^[a-z]/.test(line) && !/[.?!:]$/.test(prev) && !prev.includes('\t') && !splitLine(line)) lines[lines.length - 1] = `${prev} ${line}`;
      else lines.push(line);
    }
    return markdown(lines.join('\n'));
  }

  // ---------- PDF ----------
  // pages: [{ width, height, items: [{ str, x, y, size, width }] }] with y growing downward.
  function pdfBlocks(pages) {
    const lined = pages.map((page) => {
      const lines = [];
      for (const it of [...page.items].filter((i) => clean(i.str)).sort((a, b) => a.y - b.y || a.x - b.x)) {
        const line = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(l.size, it.size) * 0.45);
        if (line) line.items.push(it); else lines.push({ y: it.y, size: it.size, items: [it] });
      }
      return lines.sort((a, b) => a.y - b.y).map((l) => {
        l.items.sort((a, b) => a.x - b.x);
        const parts = [{ x: l.items[0].x, end: l.items[0].x, text: '' }];
        for (const it of l.items) {
          const p = parts.at(-1), gap = it.x - p.end;
          if (p.text && gap > it.size * 2.2) parts.push({ x: it.x, end: it.x + it.width, text: it.str });
          else { p.text += (p.text && gap > it.size * 0.2 && !/\s$/.test(p.text) && !/^\s/.test(it.str) ? ' ' : '') + it.str; p.end = it.x + it.width; }
        }
        return { y: l.y, size: Math.max(...l.items.map((i) => i.size)), x: parts[0].x, end: parts.at(-1).end, parts: parts.map((p) => ({ ...p, text: clean(p.text) })).filter((p) => p.text) };
      }).filter((l) => l.parts.length);
    });
    // Running headers, footers and page numbers: the same words at a page edge on most pages.
    const key = (l, h) => ((l.y < h * 0.09 || l.y > h * 0.91) ? l.parts.map((p) => p.text).join(' ').replace(/\d+/g, '#') : null);
    const seen = new Map();
    lined.forEach((ls, i) => new Set(ls.map((l) => key(l, pages[i].height)).filter(Boolean)).forEach((k) => seen.set(k, (seen.get(k) || 0) + 1)));
    const blocks = [];
    lined.forEach((found, i) => {
      const page = pages[i];
      let lines = found.filter((l) => {
        const k = key(l, page.height);
        return !(k && (/^(?:page )?#(?: ?(?:\/|of) ?#)?$/i.test(k) || (pages.length > 2 && seen.get(k) > pages.length * 0.6)));
      });
      if (!lines.length) return;
      const slide = page.width > page.height * 1.15;
      // Two columns of running text are read one after the other, not as a table.
      const split = lines.filter((l) => l.parts.length === 2 && l.parts[0].text.length > 28 && l.parts[1].text.length > 28);
      if (!slide && split.length > lines.length * 0.4) {
        const side = (n) => lines.filter((l) => l.parts.length > n || (n === 0 && l.parts.length)).map((l) => {
          const p = l.parts.length > 1 ? l.parts[n] : l.parts[0];
          return p && { ...l, x: p.x, end: p.end, parts: [p] };
        }).filter(Boolean);
        lines = [...side(0), ...side(1)];
      }
      const sizes = lines.flatMap((l) => Array(Math.ceil(l.parts.map((p) => p.text).join(' ').length / 10)).fill(l.size)).sort((a, b) => a - b);
      const body = sizes[Math.floor(sizes.length / 2)] || lines[0].size;
      const right = Math.max(...lines.map((l) => l.end));
      const textOf = (l) => l.parts.map((p) => p.text).join(l.parts.length > 1 ? '\t' : '');
      // Wrapped lines are one sentence again.
      const paras = [];
      for (const l of lines) {
        const prev = paras.at(-1), text = textOf(l);
        const wraps = prev && l.parts.length === 1 && prev.last.parts.length === 1 && !BULLET.test(text)
          && Math.abs(l.size - prev.size) < 1 && l.y - prev.last.y > 0 && l.y - prev.last.y < l.size * 1.8
          && l.x >= prev.x - 2 && !/[.?!:]$/.test(prev.text) && !splitLine(text)
          && (prev.last.end > (slide ? page.width * 0.78 : right * 0.82) || /^[a-z(]/.test(text) || /(?:[,\-]|\b(?:the|a|an|of|to|and|or|in|for|with|that|is|are))$/i.test(prev.text));
        if (wraps) { prev.text = /\p{L}-$/u.test(prev.text) ? prev.text.slice(0, -1) + text : `${prev.text} ${text}`; prev.last = l; }
        else paras.push({ text, size: l.size, x: l.x, last: l });
      }
      if (slide) {
        const max = Math.max(...paras.map((p) => p.size));
        const titleAt = paras.findIndex((p) => p.size === max);
        const clear = paras.length === 1 || max > body * 1.12 || (titleAt === 0 && paras[0].text.length <= 80);
        const title = clear ? paras[titleAt].text : '';
        blocks.push({ kind: 'slide', title, lines: paras.filter((p, n) => !clear || n !== titleAt).map((p) => p.text) });
        return;
      }
      for (const p of paras) {
        const heading = p.text.length <= 90 && !p.text.includes('\t') && !splitLine(p.text) && !BULLET.test(p.text) && (p.size > body * 1.15);
        blocks.push({ kind: heading ? 'heading' : 'line', text: p.text });
      }
    });
    return blocks;
  }

  async function readPdf(buf, tools, say) {
    const pdfjs = await tools.pdf();
    let doc;
    try { doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; } catch (e) { throw new Error(e?.name === 'PasswordException' ? 'locked' : 'damaged'); }
    const pages = [], scans = [];
    const n = Math.min(doc.numPages, 300);
    for (let i = 1; i <= n; i += 1) {
      say(`reading page ${i} of ${n}`);
      const page = await doc.getPage(i);
      const view = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      const placed = items.filter((t) => t.str !== undefined).map((t) => {
        const m = pdfjs.Util.transform(view.transform, t.transform);
        return { str: t.str, x: m[4], y: m[5], size: Math.hypot(m[2], m[3]) || t.height || 10, width: t.width };
      });
      pages.push({ width: view.width, height: view.height, items: placed });
      if (placed.map((t) => t.str).join('').trim().length < 12) scans.push(i);
    }
    const out = { blocks: pdfBlocks(pages), notes: [] };
    if (doc.numPages > n) out.notes.push(`only the first ${n} pages were read.`);
    // Pages that are pictures of text (scans): read them with on-device text recognition.
    if (scans.length && tools.ocr && tools.canvas) {
      const some = scans.slice(0, 30);
      for (const [k, i] of some.entries()) {
        say(`reading scanned page ${k + 1} of ${some.length}`);
        const page = await doc.getPage(i);
        const view = page.getViewport({ scale: 2 });
        const canvas = tools.canvas(view.width, view.height);
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: view }).promise;
        out.blocks.push(...scanned(await tools.ocr(canvas)));
      }
      out.notes.push('some pages were scans, so check their spelling.');
      if (scans.length > some.length) out.notes.push(`only ${some.length} scanned pages were read.`);
    }
    return out;
  }

  // A plain list (one card a line, as Quizlet, Knowt and Anki export it) is left to the paste box as it is.
  function isList(text) {
    const lines = String(text).split(/\r?\n/).filter((l) => l.trim() && !/^#/.test(l));
    if (!lines.length) return false;
    const pairs = lines.filter((l) => l.includes('\t') || /^"(?:[^"]|"")*"\s*[,;]/.test(l) || /^[^.?!]{1,80}?(?: - |: | = |,)./.test(l));
    return pairs.length >= lines.length * 0.8;
  }

  // file: a File or { name, arrayBuffer }. tools: { pdf(), ocr(source), canvas(w, h), say(text) }, all optional.
  async function read(file, tools = {}) {
    const say = tools.say || (() => {});
    const ext = (String(file.name || '').match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
    if (/^(?:ppt|doc|xls)$/.test(ext)) throw new Error('old');
    if (/^(?:key|pages|numbers)$/.test(ext)) throw new Error('apple');
    say('reading your file');
    const buf = await file.arrayBuffer();
    const head = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
    const is = (...b) => b.every((x, i) => head[i] === x);
    let blocks, notes = [];
    if (is(0x25, 0x50, 0x44, 0x46)) {
      if (!tools.pdf) throw new Error('kind');
      ({ blocks, notes } = await readPdf(buf, tools, say));
    } else if (/^(?:png|jpe?g|webp|gif|bmp|heic|heif|tiff?)$/.test(ext) || is(0x89, 0x50, 0x4e, 0x47) || is(0xff, 0xd8, 0xff)) {
      if (!tools.ocr) throw new Error('kind');
      say('reading the picture');
      blocks = scanned(await tools.ocr(file));
      notes = ['this was read from a picture, so check the spelling.'];
    } else if (is(0x50, 0x4b)) {
      const zip = await unzip(buf);
      if (zip.has('ppt/presentation.xml')) blocks = await pptx(zip);
      else if (zip.has('word/document.xml')) blocks = await docx(zip);
      else if (zip.has('xl/workbook.xml')) blocks = await xlsx(zip);
      else if (zip.has('content.xml')) blocks = await opendocument(zip);
      else throw new Error('kind');
    } else {
      if (is(0xd0, 0xcf, 0x11, 0xe0)) throw new Error('old');
      const text = new TextDecoder(is(0xff, 0xfe) ? 'utf-16le' : is(0xfe, 0xff) ? 'utf-16be' : 'utf-8').decode(buf);
      if (text.slice(0, 4000).includes('\u0000')) throw new Error('kind');
      if (ext === 'rtf' || text.startsWith('{\\rtf')) blocks = rtf(text);
      else if (/^x?html?$/.test(ext) || /^\s*<(?:!doctype html|html)/i.test(text)) { if (text.length > 3e6) throw new Error('big'); blocks = html(text); }
      else if (/^(?:csv|tsv)$/.test(ext) || (isList(text) && !/^#{1,6}\s/m.test(text))) return { list: text, cards: [], left: [], notes };
      else blocks = markdown(text);
    }
    return { ...toCards(blocks), notes };
  }

  return { read, toCards, pdfBlocks, splitLine, isList };
}

// The script the editor page imports.
export const IMPORTER_JS = `const __name=(f)=>f;export default (${makeImporter})();`;
