'use strict';
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const zlib = require('node:zlib');

const ROOT = join(__dirname, '..');

// Los archivos de js/ son guiones clásicos que cuelgan su módulo de «self». Aquí se cargan sobre un objeto normal.
function load(...names) {
  const self = {};
  for (const n of names) new Function('self', readFileSync(join(ROOT, 'js', n + '.js'), 'utf8'))(self);
  return self;
}

/* ---------- páginas de cómic de mentira ---------- */

function random(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// panels: [[x0, y0, x1, y1], …] de 0 a 1, en orden de lectura. frame: grosor del marco negro (0 = sin marco).
function drawPage(panels, { W = 800, H = 1200, paper = [255, 255, 255], frame = 4, seed = 7 } = {}) {
  const px = new Uint8ClampedArray(W * H * 4), rnd = random(seed);
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, paper);
  for (const [a, b, c, d] of panels) {
    const x0 = Math.round(a * W), y0 = Math.round(b * H), x1 = Math.round(c * W), y1 = Math.round(d * H), tone = () => [60 + rnd() * 160, 60 + rnd() * 160, 60 + rnd() * 160];
    const p = tone(), q = tone();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y - y0) / (y1 - y0), n = rnd() * 14 - 7; put(x, y, [0, 1, 2].map(i => p[i] * (1 - k) + q[i] * k + n)); }
    for (let i = 0; i < 9; i++) { // manchas con contorno: hacen de figuras
      const cx = x0 + rnd() * (x1 - x0), cy = y0 + rnd() * (y1 - y0), rx = 14 + rnd() * (x1 - x0) * 0.22, ry = 14 + rnd() * (y1 - y0) * 0.22, t = tone();
      for (let y = Math.max(y0, Math.floor(cy - ry)); y < Math.min(y1, cy + ry); y++) for (let x = Math.max(x0, Math.floor(cx - rx)); x < Math.min(x1, cx + rx); x++) { const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (e < 1) put(x, y, e > 0.86 ? [15, 15, 15] : t); }
    }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (x - x0 < frame || x1 - x <= frame || y - y0 < frame || y1 - y <= frame) put(x, y, [10, 10, 10]);
  }
  return { px, W, H };
}

const overlap = (b, [x0, y0, x1, y1]) => {
  const w = Math.max(0, Math.min(b.x + b.w, x1) - Math.max(b.x, x0)), h = Math.max(0, Math.min(b.y + b.h, y1) - Math.max(b.y, y0));
  return w * h / (b.w * b.h + (x1 - x0) * (y1 - y0) - w * h);
};

/* ---------- archivos ---------- */

// Lee un ZIP y devuelve { nombre: Buffer }.
function unzip(data) {
  const b = Buffer.from(data), out = {}; let end = b.length - 22; while (b.readUInt32LE(end) !== 0x06054b50) end--;
  for (let p = b.readUInt32LE(end + 16), n = b.readUInt16LE(end + 10); n--;) {
    const size = b.readUInt32LE(p + 20), len = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + len), a = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
    const body = b.subarray(a, a + size); out[name] = b.readUInt16LE(p + 10) ? zlib.inflateRawSync(body) : body;
    p += 46 + len + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}

function makeZip(files, deflate = false) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), body = deflate ? zlib.deflateRawSync(data) : Buffer.from(data), crc = zlib.crc32(data), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(0x800, 8); d.writeUInt16LE(deflate ? 8 : 0, 10); d.writeUInt32LE(crc, 16); d.writeUInt32LE(body.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, n, body); dir.push(d, n); at += 30 + n.length + body.length;
  }
  const size = dir.reduce((s, b) => s + b.length, 0), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...dir, end]);
}

// RAR sin comprimir, lo justo para probar el lector con archivos hechos aquí mismo.
function makeRar4(files) {
  const block = b => { const crc = Buffer.alloc(2); crc.writeUInt16LE(zlib.crc32(b) & 0xffff); return Buffer.concat([crc, b]); };
  const main = Buffer.alloc(11); main[0] = 0x73; main.writeUInt16LE(13, 3); const out = [Buffer.from('526172211a0700', 'hex'), block(main)];
  for (const [name, data] of files) {
    const n = Buffer.from(name.replace(/\//g, '\\'), 'latin1'), h = Buffer.alloc(30); h[0] = 0x74; h.writeUInt16LE(0x8000, 1); h.writeUInt16LE(32 + n.length, 3); h.writeUInt32LE(data.length, 5); h.writeUInt32LE(data.length, 9); h[13] = 2; h.writeUInt32LE(zlib.crc32(data), 14); h.writeUInt32LE(0x5a8f6b20, 18); h[22] = 20; h[23] = 0x30; h.writeUInt16LE(n.length, 24); h.writeUInt32LE(0x20, 26);
    out.push(block(Buffer.concat([h, n])), Buffer.from(data));
  }
  return Buffer.concat([...out, Buffer.from('c43d7b00400700', 'hex')]);
}
function makeRar5(files) {
  const vint = n => { const r = []; do { r.push(n & 127 | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(r); }, u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const block = (...parts) => { const body = Buffer.concat(parts), b = Buffer.concat([vint(body.length), body]); return Buffer.concat([u32(zlib.crc32(b)), b]); };
  const out = [Buffer.from('526172211a070100', 'hex'), block(vint(1), vint(0), vint(0))];
  for (const [name, data] of files) { const n = Buffer.from(name); out.push(block(vint(2), vint(2), vint(data.length), vint(4), vint(data.length), vint(0x20), u32(zlib.crc32(data)), vint(0), vint(1), vint(n.length), n), Buffer.from(data)); }
  return Buffer.concat([...out, block(vint(5), vint(0), vint(0))]);
}

module.exports = { ROOT, load, drawPage, overlap, unzip, makeZip, makeRar4, makeRar5 };
