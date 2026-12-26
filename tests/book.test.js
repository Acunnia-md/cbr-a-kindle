'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, unzip } = require('./helpers');

// Lienzo de pega: no dibuja, pero apunta los textos y devuelve «imágenes» del tamaño que se le pida.
let texts = [], size = 100e3;
const context = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 90, actualBoundingBoxAscent: 60, actualBoundingBoxDescent: 0 }) : k === 'fillText' ? s => texts.push(s) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context, toBlob: (ok, type) => ok(new Blob([Buffer.alloc(size, 1)], { type })) }) };
const { Render, Book } = load('render', 'book');
globalThis.Render = Object.assign(Render, { decode: async () => ({ close() {} }) });

const PANELS = [{ x: 0.05, y: 0.05, w: 0.9, h: 0.4 }, { x: 0.05, y: 0.5, w: 0.4, h: 0.45 }, { x: 0.5, y: 0.5, w: 0.45, h: 0.45 }];
const book = (n, first = []) => ({ title: 'Título & <raro>', author: 'Autora', lang: 'es', pages: Array.from({ length: n }, (_, i) => ({ blob: 1, w: 1000, h: 1500, panels: i ? PANELS : first, bg: [255, 255, 255], trim: null, chapter: '' })) });
const opts = o => ({ W: 1272, H: 1696, scale: 1, gray: false, mode: 'pages', overview: true, trim: true, wide: 'whole', ground: 'auto', rtl: false, limit: 190, quality: 0.85, from: 1, to: 99, ...o });
async function build(b, o) { texts = []; const r = await Book.build(b, opts(o), () => {}, null); return Promise.all(r.files.map(async f => ({ ...f, data: Buffer.from(await f.blob.arrayBuffer()) }))); }
const spine = z => [...z['OEBPS/content.opf'].toString().matchAll(/<itemref idref="page_(\d+)"/g)].map(m => z[`OEBPS/Text/${m[1]}.xhtml`].toString().match(/<title>(.*?)<\/title>/)[1]);

test('EPUB viñeta a viñeta: página entera y luego sus viñetas', async () => {
  const [f, more] = await build(book(3)), z = unzip(f.data); assert.equal(more, undefined);
  assert.equal(f.name, 'Título raro.epub'); assert.equal(f.data.toString('latin1', 30, 58), 'mimetypeapplication/epub+zip');
  assert.deepEqual(spine(z), ['Portada', 'Página 2', 'Página 2, viñeta 1', 'Página 2, viñeta 2', 'Página 2, viñeta 3', 'Página 3', 'Página 3, viñeta 1', 'Página 3, viñeta 2', 'Página 3, viñeta 3']);
  const opf = z['OEBPS/content.opf'].toString(); assert.match(opf, /<dc:title>Título &amp; &lt;raro&gt;<\/dc:title>/); assert.match(opf, /properties="cover-image"/); assert.match(opf, /pre-paginated/); assert.match(opf, /name="region-mag" content="false"/);
  assert.deepEqual(texts, [], 'un solo archivo no lleva número en la portada');
});

test('Panel View: una pantalla por página con zonas que se amplían', async () => {
  const [f] = await build(book(2), { mode: 'zoom' }), z = unzip(f.data); assert.deepEqual(spine(z), ['Portada', 'Página 2']);
  const page = Object.entries(z).find(([n, d]) => /xhtml$/.test(n) && d.includes('app-amzn-magnify'))[1].toString();
  assert.equal(page.match(/data-app-amzn-magnify/g).length, 3); assert.match(page, /"targetId":"PV-1-P", "ordinal":1/); assert.match(z['OEBPS/content.opf'].toString(), /name="region-mag" content="true"/);
});

test('si se divide, cada parte lleva 1/x en la portada y empieza por ella', async () => {
  const files = await build(book(12), { limit: 3.5 }), n = files.length; assert.ok(n > 1);
  files.forEach((f, i) => {
    const z = unzip(f.data), s = spine(z);
    assert.equal(f.name, `Título raro ${i + 1} de ${n}.epub`); assert.match(z['OEBPS/content.opf'].toString(), new RegExp(`\\(${i + 1} de ${n}\\)</dc:title>`));
    assert.equal(s[0], i ? `Portada, parte ${i + 1} de ${n}` : 'Portada'); assert.notEqual(s[1], 'Portada'); assert.ok(f.data.length < 3.5e6);
  });
  assert.deepEqual(texts, files.flatMap((_, i) => [`${i + 1}/${n}`, `${i + 1}/${n}`]), 'una vez para la biblioteca y otra para la primera pantalla');
  const sizes = files.map(f => f.data.length); assert.ok(Math.max(...sizes) < 1.8 * Math.min(...sizes), 'partes de tamaño parecido');
});

test('si la primera pantalla era una viñeta, la portada numerada se añade también a la parte 1', async () => {
  const files = await build(book(12, PANELS), { limit: 3.5, overview: false }); assert.equal(spine(unzip(files[0].data))[0], `Portada, parte 1 de ${files.length}`);
});

test('PDF: una página por pantalla y la tabla de referencias apunta bien', async () => {
  const [f] = await build(book(3), { mode: 'pdf' }), s = f.data.toString('latin1'); assert.match(f.name, /\.pdf$/); assert.match(s, /^%PDF-1\.5/); assert.match(s, /\/Type \/Pages \/Count 9 /);
  const xref = +s.match(/startxref\n(\d+)/)[1]; assert.equal(s.slice(xref, xref + 4), 'xref');
  s.slice(xref).match(/\d{10} 00000 n/g).forEach((row, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, +row.slice(0, 10)), `objeto ${i + 1}`));
});

test('nombres de archivo que cualquier sistema acepta', () => {
  assert.equal(Book.fileName('  ¿Qué? / Año #1: "El fin"  '), 'Qué Año 1 El fin'); assert.equal(Book.fileName('???'), 'comic');
});
