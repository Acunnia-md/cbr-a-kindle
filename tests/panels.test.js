'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, drawPage, overlap } = require('./helpers');
const { Panels } = load('panels');

const box = (n, x0, y0, x1, y1) => ({ n, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
const order = (list, rtl = false, spread = false) => Panels.order(list, rtl, spread).map(b => b.n).join('');

function check(name, panels, o = {}) {
  test('detecta: ' + name, () => {
    const { px, W, H } = drawPage(panels, o), [best] = Panels.detect(px, W, H, !!o.rtl);
    assert.equal(best.boxes.length, panels.length, `${best.boxes.length} viñetas en vez de ${panels.length}`);
    panels.forEach((p, i) => assert.ok(overlap(best.boxes[i], p) > 0.85, `la viñeta ${i + 1} no coincide o está en otro orden`));
  });
}

const GRID = [[0.05, 0.04, 0.95, 0.32], [0.05, 0.345, 0.485, 0.64], [0.515, 0.345, 0.95, 0.64], [0.05, 0.665, 0.95, 0.96]];
check('filas con medianil blanco', GRID);
check('medianil negro y viñetas sin marco', GRID, { paper: [8, 8, 8], frame: 0, seed: 3 });
check('medianil de color', GRID, { paper: [236, 214, 168], seed: 11 });
check('seis viñetas en dos columnas', [0, 1, 2].flatMap(r => [0, 1].map(c => [0.05 + c * 0.46, 0.04 + r * 0.31, 0.49 + c * 0.46, 0.33 + r * 0.31])), { seed: 5 });
check('columna alta a la izquierda', [[0.05, 0.04, 0.42, 0.96], [0.45, 0.04, 0.95, 0.33], [0.45, 0.355, 0.95, 0.64], [0.45, 0.665, 0.95, 0.96]], { seed: 21 });
check('manga, de derecha a izquierda', [[0.05, 0.04, 0.95, 0.32], [0.515, 0.345, 0.95, 0.64], [0.05, 0.345, 0.485, 0.64], [0.05, 0.665, 0.95, 0.96]], { rtl: true });

test('una ilustración a toda página se queda entera', () => {
  const { px, W, H } = drawPage([[0, 0, 1, 1]], { frame: 0, seed: 9 });
  assert.equal(Panels.detect(px, W, H, false)[0].boxes.length, 0);
});

test('una página en blanco no inventa viñetas', () => {
  const { px, W, H } = drawPage([]);
  assert.equal(Panels.detect(px, W, H, false)[0].boxes.length, 0);
});

test('orden: dos filas escalonadas siguen siendo dos filas', () => {
  const page = [box('A', 0.04, 0.02, 0.5, 0.56), box('B', 0.5, 0.02, 0.98, 0.46), box('C', 0.04, 0.55, 0.49, 0.98), box('D', 0.48, 0.46, 0.97, 1)];
  assert.equal(order(page), 'ABCD'); assert.equal(order(page, true), 'BADC');
});

test('orden: una viñeta alta junto a tres apiladas', () => {
  assert.equal(order([box('3', 0.42, 0.82, 1, 1), box('1', 0.42, 0, 1, 0.4), box('T', 0, 0, 0.4, 1), box('2', 0.42, 0.42, 1, 0.8)]), 'T123');
  assert.equal(order([box('T', 0.6, 0, 1, 1), box('1', 0, 0, 0.58, 0.4), box('2', 0, 0.42, 0.58, 0.8), box('3', 0, 0.82, 0.58, 1)]), '123T');
});

test('orden: la incrustada va detrás de la que la contiene, salvo en su esquina de entrada', () => {
  assert.equal(order([box('i', 0.6, 0.3, 0.9, 0.45), box('P', 0, 0, 1, 0.5), box('Z', 0, 0.52, 1, 1)]), 'PiZ');
  assert.equal(order([box('P', 0, 0, 1, 0.5), box('i', 0.03, 0.02, 0.3, 0.2), box('Z', 0, 0.52, 1, 1)]), 'iPZ');
});

test('orden: doble página, primero una hoja y luego la otra', () => {
  const s = [box('1', 0.02, 0.02, 0.48, 0.5), box('2', 0.02, 0.52, 0.48, 0.98), box('3', 0.52, 0.02, 0.98, 0.5), box('4', 0.52, 0.52, 0.98, 0.98)];
  assert.equal(order(s, false, true), '1234'); assert.equal(order(s, true, true), '3412'); assert.equal(order([]), '');
});

test('la reducción es un promedio de área exacto, igual en todos los navegadores', () => {
  const W = 2400, H = 1600, px = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; px[i] = px[i + 1] = px[i + 2] = x % 2 ? 200 : 100; }
  const s = Panels.shrink(px, W, H); assert.deepEqual([s.W, s.H], [1200, 800]); assert.ok(s.px.every((v, i) => (i % 4 === 3 ? v === 255 : v === 150)));
});
