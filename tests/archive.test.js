'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeZip, makeRar4, makeRar5 } = require('./helpers');
const { Archive } = load('archive', 'vendor-unrar');

const INFO = '<?xml version="1.0"?><ComicInfo><Series>Prueba</Series></ComicInfo>';
const image = n => Buffer.alloc(900 + n, 65 + n); // el lector no mira dentro de las imágenes
// Desordenadas a propósito, con basura de macOS y Windows por medio.
const FILES = [['Cómic/pág 10.jpg', image(10)], ['Cómic/pág 2.jpg', image(2)], ['Cómic/ComicInfo.xml', Buffer.from(INFO)], ['Cómic/Thumbs.db', Buffer.from('x')], ['__MACOSX/pág 1.jpg', Buffer.from('x')], ['Cómic/pág 1.jpg', image(1)]];

function open(data) {
  return new Promise((ok, no) => {
    const got = { pages: [], errors: [] };
    Archive.open(new Blob([data]), m => { if (m.type === 'index') Object.assign(got, { names: m.names, info: m.info }); if (m.type === 'page') got.pages[m.i] = m.blob; if (m.type === 'error') { got.errors.push(m.message); ok(got); } if (m.type === 'end') ok(Object.assign(got, { bad: m.bad, cut: m.cut })); }).catch(no);
  });
}

for (const [name, make] of [['RAR 4', makeRar4], ['RAR 5', makeRar5], ['ZIP sin comprimir', f => makeZip(f)], ['ZIP comprimido', f => makeZip(f, true)]]) {
  test(`${name}: páginas en orden natural, sin basura y con ComicInfo`, async () => {
    const r = await open(make(FILES));
    assert.deepEqual(r.errors, []); assert.equal(r.names.length, 3); assert.deepEqual(r.names.map(n => n.match(/(\d+)\.jpg/)[1]), ['1', '2', '10']);
    assert.deepEqual(r.pages.map(b => b.size), [901, 902, 910]); assert.equal(r.pages[0].type, 'image/jpeg'); assert.equal(r.info, INFO); assert.deepEqual(r.bad, []); assert.equal(r.cut, false);
  });
}

test('una página dañada se salta y las demás se leen', async () => {
  const data = makeRar5(FILES), k = data.indexOf(image(2).subarray(0, 64)); data[k + 200] ^= 0xff;
  const r = await open(data); assert.deepEqual(r.errors, []); assert.equal(r.bad.length, 1); assert.match(r.bad[0], /pág 2/); assert.equal(r.pages.filter(Boolean).length, 2);
});

test('una descarga a medias aprovecha lo que llegó', async () => {
  const pages = Array.from({ length: 5 }, (_, i) => [`p${i + 1}.jpg`, Buffer.alloc(5000, 65 + i)]), all = makeRar5(pages), r = await open(all.subarray(0, all.length - 7000));
  assert.deepEqual(r.errors, []); assert.ok(r.pages.filter(Boolean).length >= 3);
});

test('lo que no es un cómic se explica', async () => {
  const say = async d => (await open(d)).errors[0];
  assert.match(await say(Buffer.from('hola, esto no es nada')), /No parece un CBR/); assert.match(await say(Buffer.from('%PDF-1.7 …')), /Es un PDF/);
  assert.match(await say(Buffer.from('377abcaf271c0004', 'hex')), /CB7/); assert.match(await say(makeZip([['leeme.txt', Buffer.from('x')]])), /no contiene imágenes/);
});
