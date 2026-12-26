// La web entera en un navegador de verdad: abrir un CBR, corregir, exportar en los tres formatos y usarla sin conexión.
//   npx playwright install chromium   (una vez)   →   npm run test:e2e
// Si ya tienes Chrome y no puedes descargar Chromium: CHROME=/usr/bin/google-chrome npm run test:e2e
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { serve } from '../../tools/serve.mjs';

const { makeRar5, unzip } = createRequire(import.meta.url)('../helpers.js');
let site, browser, comic;

const INFO = '<?xml version="1.0"?><ComicInfo><Series>Faro &amp; Cía</Series><Number>3</Number><Writer>Nadie</Writer></ComicInfo>';

async function visit(options = {}) {
  const cx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...options }), page = await cx.newPage();
  page.problems = []; page.on('pageerror', e => page.problems.push(String(e))); page.on('console', m => m.type() === 'error' && page.problems.push(m.text()));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(site.url)) page.problems.push('petición a fuera: ' + r.url()); });
  await page.goto(site.url); await ready(page); return page;
}
const ready = page => page.waitForFunction(() => document.getElementById('bar').hidden && /viñeta/.test(document.getElementById('sum').textContent) && !/Buscando/.test(document.getElementById('sum').textContent), null, { timeout: 60000 });
async function open(page, file = comic) {
  await page.setInputFiles('#file', { name: 'Faro_dormido.cbr', mimeType: 'application/octet-stream', buffer: file });
  await page.waitForFunction(() => !document.getElementById('name').textContent.startsWith('Muestra')); await ready(page);
}
async function download(page) {
  await page.evaluate(() => document.getElementById('run').click()); await page.waitForSelector('#files button', { timeout: 60000 });
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#files button')]); return { name: d.suggestedFilename(), data: await readFile(await d.path()) };
}
const panels = page => page.locator('#boxes .box').count();

before(async () => {
  site = await serve(); browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'], env: { ...process.env, LC_ALL: 'C.UTF-8' } }); // sin UTF-8, Chrome pierde los nombres con tildes
  // El cómic de prueba se hace con las páginas de la muestra, que dibuja la propia web.
  const page = await visit(), pages = await page.evaluate(async () => Promise.all((await Sample.load()).map(async p => Array.from(new Uint8Array(await p.blob.arrayBuffer())))));
  comic = makeRar5([...pages.map((p, i) => [`Faro/página ${i + 1}.jpg`, Buffer.from(p)]).reverse(), ['Faro/ComicInfo.xml', Buffer.from(INFO)]]); await page.context().close();
});
after(async () => { await browser?.close(); site?.close(); });

test('la muestra se abre sola, sin errores ni peticiones a otros sitios', async () => {
  const page = await visit(); assert.equal(await page.locator('#strip li').count(), 3); assert.equal(await panels(page), 4);
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('un CBR se convierte en EPUB guiado, EPUB con Panel View y PDF', async () => {
  const page = await visit(); await open(page);
  assert.equal(await page.textContent('#name'), 'Faro & Cía #3'); assert.equal(await page.inputValue('#author'), 'Nadie');
  const facts = await page.textContent('#sum'), screens = +facts.match(/(\d+) pantallas/)[1]; assert.match(facts, /^3 páginas/);

  const epub = await download(page), z = unzip(epub.data); assert.equal(epub.name, 'Faro Cía 3.epub'); assert.equal(Object.keys(z).filter(n => n.endsWith('.xhtml') && n.includes('Text/')).length, screens);
  const xml = Object.entries(z).filter(([n]) => /\.(xhtml|opf|ncx|xml)$/.test(n)).map(([n, d]) => [n, d.toString()]);
  assert.deepEqual(await page.evaluate(list => list.filter(([, t]) => new DOMParser().parseFromString(t, 'text/xml').querySelector('parsererror')).map(([n]) => n), xml), [], 'XML mal formado');

  await page.check('input[value=zoom]'); const zoom = unzip((await download(page)).data); assert.ok(Object.values(zoom).some(d => d.includes('app-amzn-magnify')));
  await page.check('input[value=pdf]'); const pdf = await download(page); assert.match(pdf.name, /\.pdf$/); assert.ok(pdf.data.includes(`/Count ${screens} `));
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('en el móvil: borrar, deshacer y recordar las correcciones al volver a abrir', async () => {
  const page = await visit({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await open(page);
  const n = await panels(page); await page.locator('#boxes .box').first().tap(); await page.tap('[data-t=del]'); assert.equal(await panels(page), n - 1);
  await page.tap('[data-t=undo]'); assert.equal(await panels(page), n); await page.tap('[data-t=redo]'); assert.equal(await panels(page), n - 1);
  await page.reload(); await ready(page); await open(page); assert.equal(await panels(page), n - 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'la página se desborda a lo ancho');
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('las herramientas cambian con la viñeta elegida, y tocarla otra vez la suelta sin moverla', async () => {
  const page = await visit({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await open(page);
  const seen = () => page.locator('#tools button:visible').evaluateAll(l => l.map(b => b.dataset.t)), box = page.locator('#boxes .box').first();
  assert.deepEqual(await seen(), ['add', 'order', 'find', 'whole']);
  await box.tap(); assert.deepEqual(await seen(), ['cols', 'rows', 'join', 'del']); assert.match(await page.textContent('#dockText'), /^Viñeta 1/);
  await box.tap(); assert.deepEqual(await seen(), ['add', 'order', 'find', 'whole']); assert.equal(await page.isDisabled('[data-t=undo]'), true);
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('en el móvil, Guardar abre el menú de compartir con el archivo', async () => {
  const page = await visit({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: d => d.files.length === 1 }); Object.defineProperty(navigator, 'share', { value: async d => { window.sent = [d.files[0].name, d.files[0].type, d.files[0].size > 1e5]; } }); });
  await page.evaluate(() => document.getElementById('run').click()); await page.waitForSelector('#files button', { timeout: 60000 }); await page.tap('#files button');
  assert.deepEqual(await page.evaluate(() => window.sent), ['El faro dormido.epub', 'application/epub+zip', true]); await page.context().close();
});

test('después de la primera visita funciona sin conexión', async () => {
  const page = await visit(); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.context().setOffline(true); await page.reload(); await ready(page); await open(page);
  assert.equal(await page.textContent('#name'), 'Faro & Cía #3'); await page.context().close();
});

test('la hoja de contactos analiza un cómic entero', async () => {
  const page = await visit(); await page.goto(site.url + 'tools/hoja.html?ancho=200'); await page.setInputFiles('#file', { name: 'x.cbr', mimeType: 'application/octet-stream', buffer: comic });
  await page.waitForFunction(() => document.body.dataset.done === '3', null, { timeout: 60000 }); assert.ok(await page.evaluate(() => HOJA.every(p => p.boxes.length > 1))); await page.context().close();
});
