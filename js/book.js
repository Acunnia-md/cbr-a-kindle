/* Escribe el libro: EPUB de diseño fijo (con o sin Panel View) o PDF.
 *
 * Las marcas siguen la guía de publicación de Kindle (KDP, «Fixed-Layout Books with Image Pop-Ups»)
 * y la estructura que Kindle Comic Converter usa para que Send to Kindle acepte cómics.
 */
(function (root) {
  'use strict';

  const enc = new TextEncoder();
  // Quita lo que XML no admite: controles, sustitutos sueltos y no caracteres (salen de nombres de archivo mal codificados).
  const legal = c => { const p = c.codePointAt(0); return p === 9 || p === 10 || p === 13 || (p > 31 && p < 0xd800) || (p > 0xdfff && p < 0xfffe) || p > 0xffff; };
  const esc = s => [...String(s)].filter(legal).join('').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n, w = 4) => String(n).padStart(w, '0');
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));

  /* ---------- ZIP sin compresión (los JPEG ya vienen comprimidos) ---------- */

  const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  class Zip {
    constructor() { this.parts = []; this.dir = []; this.size = 0; }
    async add(name, data) {
      const text = typeof data === 'string', bytes = text ? enc.encode(data) : new Uint8Array(await data.arrayBuffer());
      const crc = crc32(bytes), n = enc.encode(name), d = new Date();
      const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
      const common = v => { v.set16(0x0800); v.set16(0); v.set16(time); v.set16(date); v.set32(crc); v.set32(bytes.length); v.set32(bytes.length); v.set16(n.length); v.set16(0); };
      const head = this.record(30 + n.length, v => { v.set32(0x04034b50); v.set16(20); common(v); v.raw(n); });
      const at = this.size;
      this.dir.push(this.record(46 + n.length, v => { v.set32(0x02014b50); v.set16(20); v.set16(20); common(v); v.set16(0); v.set16(0); v.set16(0); v.set32(0); v.set32(at); v.raw(n); }));
      this.parts.push(head, text ? bytes : data);
      this.size += head.length + bytes.length;
    }
    record(size, fill) {
      const b = new Uint8Array(size), d = new DataView(b.buffer); let p = 0;
      fill({ set16(x) { d.setUint16(p, x, true); p += 2; }, set32(x) { d.setUint32(p, x, true); p += 4; }, raw(x) { b.set(x, p); p += x.length; } });
      return b;
    }
    finish(type) {
      const len = this.dir.reduce((s, b) => s + b.length, 0), n = this.dir.length, at = this.size;
      const end = this.record(22, v => { v.set32(0x06054b50); v.set16(0); v.set16(0); v.set16(n); v.set16(n); v.set32(len); v.set32(at); v.set16(0); });
      return new Blob([...this.parts, ...this.dir, end], { type });
    }
  }

  // toc: [[título, destino, capítulo]]. Dónde empieza cada capítulo, o null si solo hay uno.
  const chapters = toc => (new Set(toc.map(t => t[2])).size > 1 ? toc.filter((t, i) => !i || t[2] !== toc[i - 1][2]).map(t => [t[2] || t[0], t[1]]) : null);

  /* ---------- EPUB ---------- */

  // pages: [{ title, chapter, shots: [{ blob, alt, tap }] }]. En modo 'zoom', shots[0] es la página y el resto sus viñetas.
  async function epub(pages, meta, o) {
    const { W, H, rtl } = o, zoom = o.mode === 'zoom', id = 'urn:uuid:' + uuid(), z = new Zip();
    await z.add('mimetype', 'application/epub+zip');
    await z.add('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
    const manifest = [], spine = [], toc = []; let n = 0, side = rtl ? 'right' : 'left';
    const image = async blob => { const name = num(++n); await z.add(`OEBPS/Images/${name}.jpg`, blob); manifest.push(`<item id="img_${name}" href="Images/${name}.jpg" media-type="image/jpeg"/>`); return name; };
    const sheet = async (name, alt, body) => {
      await z.add(`OEBPS/Text/${name}.xhtml`, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(meta.lang)}" xml:lang="${esc(meta.lang)}">\n<head>\n<title>${esc(alt)}</title>\n<link href="style.css" type="text/css" rel="stylesheet"/>\n<meta name="viewport" content="width=${W}, height=${H}"/>\n</head>\n<body>\n${body}\n</body>\n</html>\n`);
      manifest.push(`<item id="page_${name}" href="Text/${name}.xhtml" media-type="application/xhtml+xml"/>`);
      spine.push(`<itemref idref="page_${name}" linear="yes" properties="page-spread-${side}"/>`);
      side = side === 'left' ? 'right' : 'left';
    };
    const main = (name, alt) => `<div class="page"><div style="display:none;">.</div><img width="${W}" height="${H}" src="../Images/${name}.jpg" alt="${esc(alt)}"/></div>`;
    await z.add('OEBPS/Images/cover.jpg', meta.cover);
    for (const p of pages) {
      if (zoom) {
        const first = await image(p.shots[0].blob), taps = p.shots.slice(1), pop = [];
        for (const t of taps) pop.push(await image(t.blob));
        const pc = v => (v * 100).toFixed(3) + '%';
        await sheet(first, p.shots[0].alt, main(first, p.shots[0].alt) + (taps.length ? '\n<div id="PV">\n' + taps.map((t, i) => `<div id="PV-${i + 1}" style="position:absolute;left:${pc(t.tap.x)};top:${pc(t.tap.y)};width:${pc(t.tap.w)};height:${pc(t.tap.h)};"><a style="display:inline-block;width:100%;height:100%;" class="app-amzn-magnify" data-app-amzn-magnify='{"targetId":"PV-${i + 1}-P", "ordinal":${i + 1}}'></a></div>`).join('\n') + '\n</div>\n' + taps.map((t, i) => `<div class="PV-P" id="PV-${i + 1}-P"><img width="${W}" height="${H}" src="../Images/${pop[i]}.jpg" alt="${esc(t.alt)}"/></div>`).join('\n') : ''));
        toc.push([p.title, first, p.chapter]);
      } else {
        for (const [k, s] of p.shots.entries()) { const name = await image(s.blob); await sheet(name, s.alt, main(name, s.alt)); if (!k) toc.push([p.title, name, p.chapter]); }
      }
    }
    await z.add('OEBPS/Text/style.css', '@page { margin: 0; }\nbody { display: block; margin: 0; padding: 0; }\nimg { display: block; }\n.page { text-align: center; }\n' + (zoom ? '#PV { position: absolute; width: 100%; height: 100%; top: 0; left: 0; }\n.PV-P { width: 100%; height: 100%; top: 0; left: 0; position: absolute; display: none; }\n' : ''));

    // Índice: los cómics de la colección o las carpetas del archivo; si no hay, una entrada por página (o cada diez en tomos largos).
    const step = toc.length > 80 ? 10 : 1, marks = chapters(toc) || toc.filter((t, i) => i % step === 0);
    await z.add('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(meta.lang)}" xml:lang="${esc(meta.lang)}">\n<head><title>${esc(meta.title)}</title></head>\n<body><nav epub:type="toc" id="toc"><h1>Índice</h1><ol>${marks.map(([t, f]) => `<li><a href="Text/${f}.xhtml">${esc(t)}</a></li>`).join('')}</ol></nav></body>\n</html>\n`);
    await z.add('OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>\n<ncx version="2005-1" xml:lang="${esc(meta.lang)}" xmlns="http://www.daisy.org/z3986/2005/ncx/">\n<head><meta name="dtb:uid" content="${id}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>\n<docTitle><text>${esc(meta.title)}</text></docTitle>\n<navMap>${marks.map(([t, f], i) => `<navPoint id="n${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(t)}</text></navLabel><content src="Text/${f}.xhtml"/></navPoint>`).join('')}</navMap>\n</ncx>\n`);
    await z.add('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" unique-identifier="BookID" xmlns="http://www.idpf.org/2007/opf">
<metadata xmlns:opf="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:title>${esc(meta.title)}</dc:title>
<dc:language>${esc(meta.lang)}</dc:language>
<dc:identifier id="BookID">${id}</dc:identifier>
${meta.author ? `<dc:creator>${esc(meta.author)}</dc:creator>\n` : ''}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta>
<meta name="cover" content="cover"/>
<meta name="fixed-layout" content="true"/>
<meta name="original-resolution" content="${W}x${H}"/>
<meta name="book-type" content="comic"/>
<meta name="primary-writing-mode" content="horizontal-${rtl ? 'rl' : 'lr'}"/>
<meta name="zero-gutter" content="true"/>
<meta name="zero-margin" content="true"/>
<meta name="ke-border-color" content="#FFFFFF"/>
<meta name="ke-border-width" content="0"/>
<meta name="orientation-lock" content="none"/>
<meta name="region-mag" content="${zoom}"/>
<meta property="rendition:layout">pre-paginated</meta>
<meta property="rendition:spread">landscape</meta>
<meta property="rendition:orientation">auto</meta>
</metadata>
<manifest>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>
<item id="css" href="Text/style.css" media-type="text/css"/>
<item id="cover" href="Images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
${manifest.join('\n')}
</manifest>
<spine page-progression-direction="${rtl ? 'rtl' : 'ltr'}" toc="ncx">
${spine.join('\n')}
</spine>
</package>
`);
    return z.finish('application/epub+zip');
  }

  /* ---------- PDF ---------- */

  async function pdf(pages, meta, o) {
    const parts = [], at = []; let size = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length === undefined ? b.size : b.length; };
    const obj = (n, body) => { at[n] = size; put(`${n} 0 obj\n${body}\nendobj\n`); };
    const str = s => '<FEFF' + [...String(s)].map(c => { const p = c.codePointAt(0), u = p > 0xffff ? [0xd800 + ((p - 0x10000) >> 10), 0xdc00 + ((p - 0x10000) & 0x3ff)] : [p]; return u.map(v => num(v.toString(16).toUpperCase())).join(''); }).join('') + '>';
    const w = (o.W * 72 / 300).toFixed(2), h = (o.H * 72 / 300).toFixed(2);
    put('%PDF-1.5\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    let next = 5; const kids = [], toc = [];
    for (const p of pages) for (const [k, s] of p.shots.entries()) {
      const page = next++, body = next++, img = next++;
      kids.push(page); if (!k) toc.push([p.title, page, p.chapter]);
      obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I ${img} 0 R >> >> /Contents ${body} 0 R >>`);
      const ops = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
      obj(body, `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`);
      at[img] = size; put(`${img} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${o.W} /Height ${o.H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${s.blob.size} >>\nstream\n`);
      put(s.blob); put('\nendstream\nendobj\n');
    }
    const marks = chapters(toc) || toc, first = next; next += marks.length;
    marks.forEach(([t, page], i) => obj(first + i, `<< /Title ${str(t)} /Parent 4 0 R /Dest [${page} 0 R /Fit]${i ? ` /Prev ${first + i - 1} 0 R` : ''}${i < marks.length - 1 ? ` /Next ${first + i + 1} 0 R` : ''} >>`));
    obj(1, `<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R /ViewerPreferences << /Direction /${o.rtl ? 'R2L' : 'L2R'} /DisplayDocTitle true >> /Lang (${meta.lang.replace(/[^\w-]/g, '')}) >>`);
    obj(2, `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] >>`);
    obj(3, `<< /Title ${str(meta.title)}${meta.author ? ` /Author ${str(meta.author)}` : ''} /Producer ${str('CBR a Kindle guiado')} >>`);
    obj(4, `<< /Type /Outlines /First ${first} 0 R /Last ${first + marks.length - 1} 0 R /Count ${marks.length} >>`);
    const xref = size;
    put(`xref\n0 ${next}\n0000000000 65535 f \n${Array.from({ length: next - 1 }, (_, i) => num(at[i + 1], 10) + ' 00000 n \n').join('')}trailer\n<< /Size ${next} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  /* ---------- proceso completo ---------- */

  const toJpeg = (cv, q) => new Promise((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error('el navegador no pudo crear la imagen'))), 'image/jpeg', q));

  // book: { title, author, lang, pages }. En una colección, page.comic es el cómic de cada página y page.no su número dentro de él, desde 0.
  // tick({ done, total, bytes }) informa del avance; signal permite cancelar.
  async function build(book, o, tick, signal) {
    const stop = () => { if (signal && signal.aborted) throw new DOMException('Cancelado', 'AbortError'); };
    const cv = document.createElement('canvas'); cv.width = o.W; cv.height = o.H;
    const c = cv.getContext('2d', { alpha: false }), all = [], limit = o.limit * 1e6 - 2e6;
    let bytes = 0, screens = 0, front = null, skipped = [];
    const range = book.pages.slice(o.from - 1, o.to);
    for (const [k, page] of range.entries()) {
      stop();
      const no = o.from + k, own = page.no === undefined ? no : page.no + 1, title = own === 1 ? 'Portada' : 'Página ' + own;
      let img;
      try { img = await Render.decode(page.blob); } catch (_) { skipped.push(no); continue; }
      const views = Render.settle(img, page, Render.screens(page, o)), shots = []; let sum = 0, base = null;
      if (!front || front.comic !== page.comic) front = { comic: page.comic, page, view: views[0] };
      for (const v of views) {
        stop();
        Render.draw(c, img, page, v, o);
        const blob = await toJpeg(cv, o.quality);
        const alt = v.kind === 'page' ? title : `${title}, viñeta ${v.n}${v.of ? ` (${v.part} de ${v.of})` : ''}`;
        const shot = { blob, alt };
        if (v.kind === 'page') base = { v, q: Render.place(page, v, o) };
        else if (o.mode === 'zoom') { // zona que se toca, en proporción de la pantalla
          const { v: b, q } = base, u = v.r;
          shot.tap = { x: (q.x + (u.x - b.r.x) * page.w * q.s) / o.W, y: (q.y + (u.y - b.r.y) * page.h * q.s) / o.H, w: u.w * page.w * q.s / o.W, h: u.h * page.h * q.s / o.H };
        }
        shots.push(shot); sum += blob.size + 1200;
      }
      Render.release(img);
      all.push({ title, chapter: page.chapter, shots, sum, front, opens: front.page === page });
      bytes += sum; screens += shots.length;
      tick({ done: k + 1, total: range.length, bytes });
      await new Promise(r => setTimeout(r)); // deja respirar a la interfaz
    }
    cv.width = cv.height = 1;
    if (!screens) throw new Error('ninguna página se pudo leer');
    const files = [], ext = o.mode === 'pdf' ? 'pdf' : 'epub', groups = divide(all, limit, o.each), n = groups.length;
    let face = null;
    if (n > 1) await numerals();
    for (const [i, g] of groups.entries()) {
      stop();
      const tag = n > 1 ? `${i + 1}/${n}` : '', title = tag ? `${book.title} (${i + 1} de ${n})` : book.title;
      // La portada es la del cómic por el que empieza la parte. Se dibuja ahora, y no al leerla, para no tener un lienzo por cómic en memoria.
      const { front: start, opens } = g[0], comics = [...new Set(g.map(p => p.front.comic))];
      if (!face || face.start !== start) { const img = await Render.decode(start.page.blob); face = { start, ...makeFront(img, start.page, start.view, o) }; Render.release(img); }
      const cover = await toJpeg(tag ? stamp(face.art, { x: 0, y: 0, w: face.art.width, h: face.art.height }, tag) : face.art, 0.88);
      // Cada parte empieza por la portada con su número: en los PDF, Kindle usa la primera página como portada.
      if (tag) {
        const blob = await toJpeg(stamp(face.screen, face.at, tag), o.quality);
        if (opens && face.own) g[0].shots[0].blob = blob; else g.unshift({ title: 'Portada', chapter: g[0].chapter, shots: [{ blob, alt: `Portada, parte ${i + 1} de ${n}` }] });
      }
      const meta = { title, author: book.author, lang: book.lang || 'es', cover };
      const blob = await (o.mode === 'pdf' ? pdf : epub)(g, meta, o);
      files.push({ name: fileName(book.title) + (tag ? ` ${i + 1} de ${n}` : '') + '.' + ext, blob, comics, pages: g.length, screens: g.reduce((s, p) => s + p.shots.length, 0) });
    }
    return { files, screens, skipped };
  }

  const weight = pages => pages.reduce((s, p) => s + p.sum, 0);

  // Una colección se corta entre cómic y cómic; por dentro, solo el que no cabe en un archivo. each: cada cómic va aparte.
  function divide(pages, limit, each) {
    const comics = [];
    for (const p of pages) { if (!comics.length || comics.at(-1)[0].front !== p.front) comics.push([]); comics.at(-1).push(p); }
    const blocks = comics.flatMap(c => share(c, limit));
    return each || comics.length < 2 ? blocks : pack(blocks, limit);
  }

  // Junta bloques seguidos en los archivos justos y, entre los repartos posibles, elige el que deja más pequeño el archivo mayor.
  function pack(blocks, limit) {
    const w = blocks.map(weight);
    const fill = cap => { const out = []; let room = Infinity; blocks.forEach((b, i) => { if (room + w[i] > cap) { out.push([]); room = 0; } out.at(-1).push(...b); room += w[i]; }); return out; };
    const n = fill(limit).length; let low = Math.max(...w), cap = Math.max(limit, low);
    while (cap - low > 1000) { const mid = (low + cap) / 2; if (fill(mid).length <= n) cap = mid; else low = mid; }
    return fill(cap);
  }

  // Reparte las páginas en los archivos justos para no pasar del límite, todos de un tamaño parecido.
  function share(pages, limit) {
    const total = weight(pages);
    for (let n = Math.ceil(total / limit); ; n++) {
      const out = [[]]; let size = 0, left = total, room = 0;
      for (const p of pages) {
        const goal = (left + room) / (n - out.length + 1);
        if (room && out.length < n && room + p.sum / 2 > goal) { out.push([]); room = 0; }
        out[out.length - 1].push(p); room += p.sum; left -= p.sum; size = Math.max(size, room);
      }
      if (size <= limit || n >= pages.length) return out;
    }
  }

  const sheetOf = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.round(w); cv.height = Math.round(h); return cv; };

  // La portada, sin numerar: como imagen de la biblioteca (art) y como primera pantalla (screen, con el dibujo en at).
  // own: la primera pantalla del libro ya es la portada entera, así que se numera esa y no se añade otra.
  function makeFront(img, page, first, o) {
    const s = Math.min(1, 1600 / page.h), art = sheetOf(page.w * s, page.h * s), c = art.getContext('2d', { alpha: false });
    c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, art.width, art.height);
    if (o.gray) { c.globalCompositeOperation = 'saturation'; c.fillStyle = '#000'; c.fillRect(0, 0, art.width, art.height); }
    const own = first.kind === 'page', v = own ? first : { kind: 'page', r: { x: 0, y: 0, w: 1, h: 1 }, rot: 0 }, screen = sheetOf(o.W, o.H);
    Render.draw(screen.getContext('2d', { alpha: false }), img, page, v, o);
    return { art, screen, at: Render.place(page, v, o), own };
  }

  const FACE = '"Londrina Solid","Arial Black",Arial,sans-serif';
  // Espera a la letra de los números; si no llega, sirve la del sistema.
  const numerals = () => Promise.race([document.fonts ? document.fonts.load('900 100px ' + FACE, '0123456789/').catch(() => {}) : null, new Promise(r => setTimeout(r, 3000))]);

  // Copia de cv con «1/2» abajo y en el centro de R: grande, para leerse en la miniatura de la biblioteca,
  // y lejos de las esquinas, donde Kindle pone sus propias marcas.
  function stamp(cv, R, text) {
    const out = sheetOf(cv.width, cv.height), c = out.getContext('2d', { alpha: false }); c.drawImage(cv, 0, 0);
    const u = Math.min(R.w, R.h * 0.7), size = u * 0.21; c.font = `900 ${size}px ${FACE}`; c.textAlign = 'center';
    const m = c.measureText(text), w = Math.max(m.width + size * 0.75, size * 1.7), h = size * 1.2, x = R.x + (R.w - w) / 2, y = R.y + R.h - h - u * 0.08;
    const box = g => { const r = h * 0.24 + g, a = x - g, b = y - g, p = x + w + g, q = y + h + g; c.beginPath(); c.moveTo(a + r, b); c.arcTo(p, b, p, q, r); c.arcTo(p, q, a, q, r); c.arcTo(a, q, a, b, r); c.arcTo(a, b, p, b, r); c.closePath(); c.fill(); };
    c.fillStyle = '#131313'; box(u * 0.032); c.fillStyle = '#fff'; box(u * 0.02); c.fillStyle = '#e3173e'; box(0);
    c.fillStyle = '#fff'; c.fillText(text, x + w / 2, y + (h + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    return out;
  }

  const fileName = s => (String(s).normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 90) || 'comic');

  // Nombre de una colección: lo que comparten los títulos al principio, sin número ni «tomo». Con «Faro 01» y «Faro 02», «Faro».
  function common(titles) {
    const [a] = titles, word = c => /[\p{L}\p{N}]/u.test(c || ''); let n = 0;
    while (n < a.length && titles.every(t => t[n] === a[n])) n++;
    while (n && word(a[n - 1]) && titles.some(t => word(t[n]))) n--; // nada de palabras o números a medias
    const name = a.slice(0, n).replace(/[\s\-–—:;,.#([]+((vol|volumen|tomo|n[ºo°]|n\.º|n[uú]m|n[uú]mero|cap|cap[ií]tulo|parte)[\s.]*)?[\s\-–—:;,.#([]*$/i, '');
    return name.length > 2 ? name : 'Colección';
  }

  root.Book = { build, fileName, common, Zip };
})(self);
