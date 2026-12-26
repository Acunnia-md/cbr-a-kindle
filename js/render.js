/* Qué se ve en cada pantalla del Kindle y cómo se dibuja.
 * page: { w, h, panels, bg, trim }  — medidas de la imagen original; las cajas van de 0 a 1.
 * o: { W, H, gray, mode, overview, wide, trim, ground, rtl }
 */
(function (root) {
  'use strict';

  const DEVICES = [
    { id: 'KCS', name: 'Kindle Colorsoft', W: 1272, H: 1696 },
    { id: 'KSCS', name: 'Kindle Scribe Colorsoft', W: 1986, H: 2648 },
    { id: 'KPW6', name: 'Kindle Paperwhite (2024)', W: 1272, H: 1696, gray: true },
    { id: 'KPW5', name: 'Kindle Paperwhite (2021)', W: 1236, H: 1648, gray: true },
    { id: 'K11', name: 'Kindle básico (2022 y 2024)', W: 1072, H: 1448, gray: true },
    { id: 'KS3', name: 'Kindle Scribe (2025)', W: 1986, H: 2648, gray: true },
    { id: 'KS', name: 'Kindle Scribe (2022 y 2024)', W: 1860, H: 2480, gray: true },
    { id: 'KO', name: 'Kindle Oasis (2017 y 2019)', W: 1264, H: 1680, gray: true },
    { id: 'KPW34', name: 'Kindle Paperwhite (2015 y 2018)', W: 1072, H: 1448, gray: true },
    { id: 'APP', name: 'App Kindle en tableta', W: 1600, H: 2133 },
  ];

  const WHOLE = { x: 0, y: 0, w: 1, h: 1 };

  // Un poco de aire alrededor de la viñeta, sin llegar a la mitad del hueco que la separa de sus vecinas.
  function pad(b, all) {
    const by = [0.006, 0.006, 0.006, 0.006], over = (p, q, a, l) => Math.min(p[a] + p[l], q[a] + q[l]) - Math.max(p[a], q[a]) > 0.01;
    for (const o of all) {
      if (o === b) continue;
      if (over(b, o, 'y', 'h')) { if (o.x + o.w / 2 < b.x + b.w / 2) by[0] = Math.min(by[0], Math.max(0, b.x - o.x - o.w) / 2.5); else by[1] = Math.min(by[1], Math.max(0, o.x - b.x - b.w) / 2.5); }
      if (over(b, o, 'x', 'w')) { if (o.y + o.h / 2 < b.y + b.h / 2) by[2] = Math.min(by[2], Math.max(0, b.y - o.y - o.h) / 2.5); else by[3] = Math.min(by[3], Math.max(0, o.y - b.y - b.h) / 2.5); }
    }
    const x = Math.max(0, b.x - by[0]), y = Math.max(0, b.y - by[2]);
    return { x, y, w: Math.min(1, b.x + b.w + by[1]) - x, h: Math.min(1, b.y + b.h + by[3]) - y };
  }

  const fit = (page, r, o, rot) => {
    const w = r.w * page.w, h = r.h * page.h;
    return rot ? Math.min(o.W / h, o.H / w) : Math.min(o.W / w, o.H / h);
  };

  // Lista de pantallas de una página, en orden.
  function screens(page, o) {
    const full = o.trim && page.trim ? page.trim : WHOLE, ratio = r => r.w * page.w / (r.h * page.h);
    const list = [], turn = r => (o.wide === 'rotate' && ratio(r) > 1.25 ? 1 : 0);
    if (!page.panels.length || o.overview || o.mode === 'zoom') list.push({ kind: 'page', r: full, rot: page.panels.length ? 0 : turn(full) });
    page.panels.forEach((b, i) => {
      const r = pad(b, page.panels), a = ratio(r), zoom = fit(page, r, o) / fit(page, full, o);
      const n = o.wide === 'split' && a > 1.7 && zoom < 1.55 ? (a > 3.6 ? 3 : 2) : 1;
      if (n === 1) { list.push({ kind: 'panel', n: i + 1, r, rot: turn(r) }); return; }
      const f = (1 + (n - 1) * 0.14) / n, parts = [];
      for (let k = 0; k < n; k++) parts.push({ kind: 'panel', n: i + 1, part: k + 1, of: n, whole: r, r: { x: r.x + r.w * k * (1 - f) / (n - 1), y: r.y, w: r.w * f, h: r.h }, rot: 0 });
      if (o.rtl) { parts.reverse(); parts.forEach((p, k) => { p.part = k + 1; }); }
      list.push(...parts);
    });
    return list;
  }

  // Al partir una viñeta ancha, mueve cada corte a la columna con menos dibujo para no trocear un bocadillo.
  function settle(img, page, list) {
    let cv = null;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v.of || v.part !== 1) continue;
      const R = v.whole, w = 260, h = Math.max(24, Math.round(w * R.h * page.h / (R.w * page.w)));
      cv = cv || document.createElement('canvas'); cv.width = w; cv.height = h;
      const c = cv.getContext('2d', { willReadFrequently: true });
      c.drawImage(img, R.x * page.w, R.y * page.h, R.w * page.w, R.h * page.h, 0, 0, w, h);
      const px = c.getImageData(0, 0, w, h).data, cost = new Float32Array(w), L = (x, y) => { const p = (y * w + x) * 4; return px[p] * 0.3 + px[p + 1] * 0.59 + px[p + 2] * 0.11; };
      for (let x = 1; x < w - 1; x++) for (let y = 1; y < h; y++) cost[x] += (Math.abs(L(x + 1, y) - L(x - 1, y)) + Math.abs(L(x, y) - L(x, y - 1))) / h;
      const mean = cost.reduce((s, q) => s + q, 0) / w || 1;
      const best = at => { // busca a ±7 % del corte previsto
        let win = at, low = Infinity;
        for (let d = -0.07; d <= 0.07; d += 0.004) {
          const x = Math.round((at + d) * w); if (x < 3 || x > w - 4) continue;
          const q = (cost[x - 2] + cost[x - 1] + cost[x] + cost[x + 1] + cost[x + 2]) / 5 / mean + Math.abs(d) * 3;
          if (q < low) { low = q; win = at + d; }
        }
        return win;
      };
      const parts = list.slice(i, i + v.of).sort((p, q) => p.r.x - q.r.x);
      for (let k = 0; k < parts.length - 1; k++) {
        const a = parts[k].r, b = parts[k + 1].r;
        let end = best((a.x + a.w - R.x) / R.w), start = best((b.x - R.x) / R.w);
        if (start > end - 0.04) { const m = (start + end) / 2; start = m - 0.03; end = m + 0.03; }
        a.w = R.x + end * R.w - a.x;
        const stop = b.x + b.w; b.x = R.x + start * R.w; b.w = stop - b.x;
      }
    }
    return list;
  }

  // Color de fondo alrededor del dibujo.
  function ground(page, o) {
    if (o.ground === 'black') return '#000';
    if (o.ground === 'white' || !page.bg) return '#fff';
    return page.bg[0] * 0.3 + page.bg[1] * 0.59 + page.bg[2] * 0.11 < 70 ? '#000' : '#fff';
  }

  // Dónde cae el trozo v dentro de una pantalla W x H.
  function place(page, v, o) {
    const w = v.r.w * page.w, h = v.r.h * page.h, base = fit(page, WHOLE, o);
    let s = fit(page, v.r, o, v.rot);
    if (v.kind === 'panel') s = Math.min(s, Math.max(3.4 * (o.scale || 1), base * 1.6)); // no ampliar hasta que se vea borroso
    const dw = w * s, dh = h * s;
    return v.rot ? { s, x: (o.W - dh) / 2, y: (o.H - dw) / 2, w: dh, h: dw } : { s, x: (o.W - dw) / 2, y: (o.H - dh) / 2, w: dw, h: dh };
  }

  function draw(c, img, page, v, o) {
    const { W, H } = o, q = place(page, v, o), sx = v.r.x * page.w, sy = v.r.y * page.h, sw = v.r.w * page.w, sh = v.r.h * page.h;
    c.save();
    c.fillStyle = ground(page, o); c.fillRect(0, 0, W, H);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    if (v.rot) { c.translate(W / 2, H / 2); c.rotate(Math.PI / 2); c.drawImage(img, sx, sy, sw, sh, -sw * q.s / 2, -sh * q.s / 2, sw * q.s, sh * q.s); }
    else c.drawImage(img, sx, sy, sw, sh, q.x, q.y, q.w, q.h);
    c.restore();
    if (o.gray) { c.save(); c.globalCompositeOperation = 'saturation'; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.restore(); }
  }

  async function decode(blob) {
    if (typeof createImageBitmap === 'function') try { return await createImageBitmap(blob); } catch (_) { /* prueba con <img> */ }
    const url = URL.createObjectURL(blob), img = new Image();
    try { img.src = url; await img.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 3000); }
    if (!img.naturalWidth) throw new Error('imagen ilegible');
    return img;
  }
  const release = img => { if (img && img.close) img.close(); };

  root.Render = { DEVICES, screens, settle, draw, place, ground, decode, release };
})(self);
