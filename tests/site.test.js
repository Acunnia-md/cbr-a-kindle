'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { ROOT } = require('./helpers');
const read = f => readFileSync(join(ROOT, f), 'utf8');

const local = [...read('index.html').matchAll(/<(?:script|link|img)\b[^>]*?(?:src|href)="([^"#]+)"/g)].map(m => m[1]);
const offline = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

test('todo lo que pide la página existe y es propio', () => {
  assert.ok(local.length > 8);
  for (const f of local) { assert.doesNotMatch(f, /^(https?:)?\/\//, `${f} viene de fuera: el cómic y quien lo lee no salen de aquí`); assert.ok(existsSync(join(ROOT, f)), `falta ${f}`); }
  for (const [, f] of read('css/app.css').matchAll(/url\(\.\.\/([^)]+)\)/g)) assert.ok(offline.includes(f), `${f} no está en sw.js`);
});

test('sw.js guarda la página completa para usarla sin conexión', () => {
  for (const f of offline) assert.ok(f === './' || existsSync(join(ROOT, f)), `sw.js pide ${f}, que no existe`);
  for (const f of [...local, ...readdirSync(join(ROOT, 'js')).map(f => 'js/' + f), ...readdirSync(join(ROOT, 'icons')).map(f => 'icons/' + f)]) assert.ok(offline.includes(f), `${f} no está en sw.js`);
});

test('no hay cómics ni libros en el repositorio', () => {
  const walk = d => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap(e => (['node_modules', '.git', 'test-results'].includes(e.name) ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  assert.deepEqual(walk('.').filter(f => /\.(cb[rz7t]|rar|epub|pdf|mobi|azw3)$/i.test(f)), []);
});
