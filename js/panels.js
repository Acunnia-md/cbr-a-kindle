/* Detector de viñetas.
 *
 * El medianil (el hueco entre viñetas) es un color casi plano conectado con el
 * borde de la página. Se inunda desde fuera y lo que queda aislado son viñetas.
 * Si un bocadillo o un personaje tapa parte del hueco, se busca un corte recto
 * (horizontal, vertical o inclinado) en el que el medianil aparece y desaparece
 * de golpe.
 *
 * Panels.detect(rgba, ancho, alto, manga, todas) -> [{ boxes, bg, trim, score, review }], la mejor primero.
 * Las cajas van en proporción de la página: { x, y, w, h } entre 0 y 1.
 */
(function (root) {
  'use strict';

  const ANALYSIS_SIDE = 1200; // lado mayor de la imagen que se analiza
  const STEP = 0.25; // cuánto pueden pisarse dos filas o columnas, en proporción de la viñeta más corta

  /* ---------- color del medianil ---------- */

  function near(px, i, c, tol) {
    return Math.abs(px[i] - c[0]) <= tol && Math.abs(px[i + 1] - c[1]) <= tol && Math.abs(px[i + 2] - c[2]) <= tol;
  }

  // Color dominante en el marco exterior de la página.
  function borderColour(px, W, H) {
    const t = Math.max(3, Math.round(Math.min(W, H) * 0.012)), bins = new Map(), idx = [];
    for (let y = 0; y < H; y += 2) {
      const edgeRow = y < t || y >= H - t;
      for (let x = 0; x < W; x += 2) {
        if (!edgeRow && x >= t && x < W - t) x = W - t;
        const i = (y * W + x) * 4, k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | (px[i + 2] >> 4);
        idx.push(i); bins.set(k, (bins.get(k) || 0) + 1);
      }
    }
    let key = 0, top = 0;
    for (const [k, n] of bins) if (n > top) { top = n; key = k; }
    let c = [(key >> 8) * 16 + 8, ((key >> 4) & 15) * 16 + 8, (key & 15) * 16 + 8], share = 0, dev = 0;
    for (let pass = 0; pass < 3; pass++) {
      let r = 0, g = 0, b = 0, n = 0; dev = 0;
      for (const i of idx) if (near(px, i, c, 34)) {
        r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
        dev += Math.abs(px[i] - c[0]) + Math.abs(px[i + 1] - c[1]) + Math.abs(px[i + 2] - c[2]);
      }
      if (!n) break;
      c = [r / n, g / n, b / n]; share = n / idx.length; dev /= n * 3;
    }
    return { c, share, dev };
  }

  // Colores de franjas lisas y largas: delatan medianiles de color en páginas a sangre.
  function stripColours(px, W, H) {
    const votes = new Map();
    const scan = (lines, len, at) => {
      for (let l = 2; l < lines; l += 3) {
        let from = 0, i0 = at(l, 0) * 4;
        for (let k = 2; k <= len; k += 2) {
          const i = k < len ? at(l, k) * 4 : -1;
          if (i >= 0 && Math.abs(px[i] - px[i0]) < 13 && Math.abs(px[i + 1] - px[i0 + 1]) < 13 && Math.abs(px[i + 2] - px[i0 + 2]) < 13) continue;
          if (k - from >= 0.3 * len) {
            const key = (px[i0] >> 4) << 8 | (px[i0 + 1] >> 4) << 4 | (px[i0 + 2] >> 4), v = votes.get(key) || [0, 0, 0, 0];
            v[0]++; v[1] += px[i0]; v[2] += px[i0 + 1]; v[3] += px[i0 + 2]; votes.set(key, v);
          }
          from = k; i0 = i;
        }
      }
    };
    scan(H, W, (y, x) => y * W + x);
    scan(W, H, (x, y) => y * W + x);
    return [...votes.values()].filter(v => v[0] >= 4).sort((p, q) => q[0] - p[0]).slice(0, 2).map(v => [v[1] / v[0], v[2] / v[0], v[3] / v[0]]);
  }

  function candidates(px, W, H) {
    const b = borderColour(px, W, H), list = [];
    const add = (c, tol, share, rare) => { if (list.every(o => Math.max(...o.c.map((v, i) => Math.abs(v - c[i]))) > 15)) list.push({ c, tol, share, rare }); };
    if (b.share > 0.6 && b.dev < 12) add(b.c, Math.min(56, Math.max(24, 18 + b.dev * 3)), b.share);
    add([254, 254, 254], 28, 0);
    add([2, 2, 2], 22, 0);
    for (const c of stripColours(px, W, H)) add(c, 22, 0, true);
    return list;
  }

  /* ---------- medianil conectado con el exterior ---------- */

  // Erosión cuadrada de radio r (lo que queda fuera de la imagen cuenta como lleno).
  function erode(M, W, H, r) {
    const T = new Uint8Array(M.length), E = new Uint8Array(M.length);
    for (let y = 0; y < H; y++) {
      let run = r; const o = y * W;
      for (let x = 0; x < W + r; x++) { run = x >= W || M[o + x] ? run + 1 : 0; if (x >= r && run > 2 * r) T[o + x - r] = 1; }
    }
    const run = new Int32Array(W).fill(r);
    for (let y = 0; y < H + r; y++) for (let x = 0; x < W; x++) {
      run[x] = y >= H || T[y * W + x] ? run[x] + 1 : 0;
      if (y >= r && run[x] > 2 * r) E[(y - r) * W + x] = 1;
    }
    return E;
  }

  // Mapa de clases: 0 = dibujo, 1 = medianil, 2 = del mismo color pero encerrado (interior de bocadillos).
  function gutterMap(px, W, H, cand) {
    const N = W * H, M = new Uint8Array(N), K = new Uint8Array(N), st = new Int32Array(N);
    for (let p = 0, i = 0; p < N; p++, i += 4) if (near(px, i, cand.c, cand.tol)) M[p] = 1;
    const wide = erode(M, W, H, 1), thick = erode(M, W, H, 3);
    const band = Math.max(2, Math.round(Math.min(W, H) * 0.012));
    let n = 0;
    const flood = (S, v, visit) => {
      while (n) {
        const p = st[--n], x = p % W; if (visit) visit(p, x);
        if (x && S[p - 1] && !K[p - 1]) { K[p - 1] = v; st[n++] = p - 1; }
        if (x < W - 1 && S[p + 1] && !K[p + 1]) { K[p + 1] = v; st[n++] = p + 1; }
        if (p >= W && S[p - W] && !K[p - W]) { K[p - W] = v; st[n++] = p - W; }
        if (p < N - W && S[p + W] && !K[p + W]) { K[p + W] = v; st[n++] = p + W; }
      }
    };
    // 1. Medianiles con cuerpo, desde el borde. Una mancha pequeña y maciza (un bocadillo cortado por la página) no cuenta.
    const lineal = (x0, x1, y0, y1, area) => (x1 - x0) > 0.3 * W || (y1 - y0) > 0.3 * H || area < 0.35 * (x1 - x0 + 1) * (y1 - y0 + 1);
    const drop = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (y >= band && y < H - band && x >= band && x < W - band) { x = W - band - 1; continue; }
      const p0 = y * W + x; if (!wide[p0] || K[p0]) continue;
      let x0 = x, x1 = x, y0 = y, y1 = y, area = 0; const from = p0;
      K[p0] = 1; st[n++] = p0;
      flood(wide, 1, (p, px_) => { const py = (p - px_) / W; area++; if (px_ < x0) x0 = px_; if (px_ > x1) x1 = px_; if (py < y0) y0 = py; if (py > y1) y1 = py; });
      if (!lineal(x0, x1, y0, y1, area)) drop.push(from);
    }
    for (const p of drop) { // se marca como encerrada
      n = 0; K[p] = 2; st[n++] = p;
      while (n) { const q = st[--n], x = q % W; for (const r of [x ? q - 1 : q, x < W - 1 ? q + 1 : q, q >= W ? q - W : q, q < N - W ? q + W : q]) if (K[r] === 1) { K[r] = 2; st[n++] = r; } }
    }
    const body = K.slice();
    for (let y = 0; y < H; y++) for (let x = 0, p = y * W; x < W; x++, p++) { // devuelve el píxel que quitó la erosión
      if (body[p] || !M[p]) continue;
      if ((x && body[p - 1] === 1) || (x < W - 1 && body[p + 1] === 1) || (y && body[p - W] === 1) || (y < H - 1 && body[p + W] === 1)) K[p] = 1;
    }
    // 2. Medianiles finos: siguen desde lo anterior o desde el borde. Solo valen si son rectos y no
    //    desembocan en una zona ancha (una fuga); así no se cuelan las líneas de tinta del dibujo.
    const L = Math.round(0.05 * Math.max(W, H)), thin = [];
    for (let p0 = 0; p0 < N; p0++) {
      if (!M[p0] || K[p0]) continue;
      const x = p0 % W;
      if (!(x < 2 || p0 < 2 * W || x >= W - 2 || p0 >= N - 2 * W || K[p0 - 1] === 1 || K[p0 + 1] === 1 || K[p0 - W] === 1 || K[p0 + W] === 1)) continue;
      const list = []; let fat = 0;
      K[p0] = 3; st[n++] = p0;
      flood(M, 3, p => { list.push(p); fat += thick[p]; });
      if (fat > 0.03 * list.length || list.length < L) { for (const p of list) K[p] = 2; continue; }
      let mx = 0, my = 0, a = 0, b = 0, c = 0; const m = list.length;
      for (const p of list) { const u = p % W; mx += u; my += (p - u) / W; }
      mx /= m; my /= m;
      for (const p of list) { const u = p % W - mx, v = (p - p % W) / W - my; a += u * u; b += u * v; c += v * v; }
      const half = (a + c) / 2, root_ = Math.sqrt((a - c) * (a - c) / 4 + b * b); // varianza a lo largo y a lo ancho de la recta
      if (Math.sqrt(Math.max(0, half - root_) / m) < 2.6 && Math.sqrt((half + root_) / m) > L * 0.29) for (const p of list) K[p] = 1;
      else thin.push(list);
    }
    const straight = (lines, len, at) => {
      for (let l = 0; l < lines; l++) for (let k = 0, from = -1; k <= len; k++) {
        const on = k < len && (K[at(l, k)] & 1); // 1 o 3
        if (on && from < 0) from = k;
        if (on || from < 0) continue;
        if (k - from >= L) for (let q = from; q < k; q++) if (K[at(l, q)] === 3) K[at(l, q)] = 5;
        from = -1;
      }
    };
    if (thin.length) {
      straight(H, W, (y, x) => y * W + x);
      straight(W, H, (x, y) => y * W + x);
      for (const list of thin) for (const p of list) K[p] = K[p] === 5 ? 1 : 2;
    }
    for (let p = 0; p < N; p++) if (M[p] && !K[p]) K[p] = 2;
    return K;
  }

  // Reduce el mapa a la mitad para que el resto del análisis sea rápido.
  function halve(K, W, H) {
    const w = W >> 1, h = H >> 1, C = new Uint8Array(w * h);
    for (let y = 0, q = 0; y < h; y++) for (let x = 0, p = y * 2 * W; x < w; x++, p += 2, q++) {
      const a = K[p], b = K[p + 1], c = K[p + W], d = K[p + W + 1];
      const g = (a === 1) + (b === 1) + (c === 1) + (d === 1);
      C[q] = g >= 2 ? 1 : (a === 2) + (b === 2) + (c === 2) + (d === 2) >= 3 ? 2 : 0;
    }
    return { C, w, h };
  }

  /* ---------- división recursiva ---------- */

  function segment(px, PW, PH, cand) {
    const { C: G, w: W, h: H } = halve(gutterMap(px, PW, PH, cand), PW, PH);
    const page = W * H, lab = new Uint16Array(page).fill(1), seen = new Int32Array(page), stack = new Int32Array(page);
    const leaves = [];
    let labels = 1, marks = 0, bridged = 0;

    // Por filas y columnas: medianil (g), dibujo propio (c) y todo lo propio, incluido el interior de bocadillos (a).
    function profiles(R) {
      const w = R.x1 - R.x0, h = R.y1 - R.y0;
      const P = { rc: new Int32Array(h), rg: new Int32Array(h), ra: new Int32Array(h), cc: new Int32Array(w), cg: new Int32Array(w), ca: new Int32Array(w) };
      for (let y = 0; y < h; y++) for (let x = 0, p = (R.y0 + y) * W + R.x0; x < w; x++, p++) {
        if (G[p] === 1) { P.rg[y]++; P.cg[x]++; } else if (lab[p] === R.l) { P.ra[y]++; P.ca[x]++; if (!G[p]) { P.rc[y]++; P.cc[x]++; } }
      }
      return P;
    }

    function trim(R) {
      for (let pass = 0; pass < 2; pass++) {
        const { ra, ca } = profiles(R), ry = 0.006 * (R.x1 - R.x0), rx = 0.006 * (R.y1 - R.y0);
        let a = 0, b = ra.length, c = 0, d = ca.length;
        while (a < b && ra[a] <= ry) a++;
        while (b > a && ra[b - 1] <= ry) b--;
        while (c < d && ca[c] <= rx) c++;
        while (d > c && ca[d - 1] <= rx) d--;
        R = { x0: R.x0 + c, x1: R.x0 + d, y0: R.y0 + a, y1: R.y0 + b, l: R.l, d: R.d };
        if (R.x1 <= R.x0 || R.y1 <= R.y0) return null;
      }
      return R;
    }

    // Franjas en las que casi todo es medianil.
    function clearRuns(c, g, len) {
      const runs = []; let s = -1;
      for (let i = 0; i <= c.length; i++) {
        const free = i < c.length && g[i] > 0.5 * len && c[i] <= 0.015 * (c[i] + g[i]);
        if (free && s < 0) s = i;
        if (!free && s >= 0) { runs.push([s, i]); s = -1; }
      }
      return runs;
    }

    // Manchas separadas entre sí, agrupadas en trozos con tamaño de viñeta.
    function split(R) {
      const comps = [], base = marks;
      for (let y = R.y0; y < R.y1; y++) for (let x = R.x0, p = y * W + x; x < R.x1; x++, p++) {
        if (G[p] === 1 || lab[p] !== R.l || seen[p] > base) continue;
        const id = ++marks; let n = 0, area = 0, x0 = x, x1 = x, y0 = y, y1 = y;
        seen[p] = id; stack[n++] = p;
        while (n) {
          const q = stack[--n], qx = q % W, qy = (q - qx) / W; area++;
          if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
          if (qx > R.x0 && G[q - 1] !== 1 && lab[q - 1] === R.l && seen[q - 1] <= base) { seen[q - 1] = id; stack[n++] = q - 1; }
          if (qx < R.x1 - 1 && G[q + 1] !== 1 && lab[q + 1] === R.l && seen[q + 1] <= base) { seen[q + 1] = id; stack[n++] = q + 1; }
          if (qy > R.y0 && G[q - W] !== 1 && lab[q - W] === R.l && seen[q - W] <= base) { seen[q - W] = id; stack[n++] = q - W; }
          if (qy < R.y1 - 1 && G[q + W] !== 1 && lab[q + W] === R.l && seen[q + W] <= base) { seen[q + W] = id; stack[n++] = q + W; }
        }
        comps.push({ id, area, x0, y0, x1: x1 + 1, y1: y1 + 1 });
      }
      const size = c => (c.x1 - c.x0) * (c.y1 - c.y0);
      const big = comps.filter(c => size(c) >= 0.009 * page && c.x1 - c.x0 >= 0.04 * W && c.y1 - c.y0 >= 0.03 * H && c.area > 0.1 * size(c));
      if (big.length < 2) return null;
      const groups = big.map(c => ({ ...c, ids: [c.id] }));
      for (let again = true; again;) { // junta los que se pisan mucho
        again = false;
        outer: for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
          const a = groups[i], b = groups[j];
          if (common(a, b) > 0.45 * Math.min(size(a), size(b))) {
            groups[i] = { ...join(a, b), ids: a.ids.concat(b.ids) }; groups.splice(j, 1); again = true; break outer;
          }
        }
      }
      if (groups.length < 2) return null;
      const owner = new Map();
      groups.forEach((g, k) => g.ids.forEach(id => owner.set(id, k)));
      for (const c of comps) if (!owner.has(c.id)) { // lo pequeño va con el trozo más cercano
        let best = 0, dist = Infinity;
        groups.forEach((g, k) => { const d = Math.max(gap(g, c), 0); if (d < dist) { dist = d; best = k; } });
        owner.set(c.id, dist < 0.02 * H ? best : -1);
        if (dist < 0.02 * H) Object.assign(groups[best], join(groups[best], c));
      }
      const tag = groups.map(() => ++labels), none = ++labels;
      for (let y = R.y0; y < R.y1; y++) for (let x = R.x0, p = y * W + x; x < R.x1; x++, p++) {
        if (G[p] === 1 || lab[p] !== R.l) continue;
        const k = owner.get(seen[p]); lab[p] = k >= 0 ? tag[k] : none;
      }
      return groups.map((g, k) => ({ x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, l: tag[k], d: R.d + 1 }));
    }

    // A cuántos extremos de la región llega el hueco siguiendo la línea de corte.
    function reach(R, vertical, s, at, len, dim) {
      const tip = Math.max(4, Math.round(len * 0.07));
      const end = t0 => {
        let g = 0, c = 0;
        for (let t = t0; t < t0 + tip; t++) {
          const j = at + Math.round((t - len / 2) * s); if (j < 0 || j >= dim) continue;
          const p = vertical ? (R.y0 + t) * W + R.x0 + j : (R.y0 + j) * W + R.x0 + t;
          if (G[p] === 1) g++; else if (!G[p] && lab[p] === R.l) c++;
        }
        return g + c < tip * 0.2 || g >= c ? 1 : 0;
      };
      return end(0) + end(len - tip);
    }

    // Busca en un perfil (0 = todo dibujo, 1 = todo medianil) una franja que suba y baje de golpe.
    function peakIn(f, dim, full, s, best, vertical, len, R) {
      let a = -1;
      const mean = (u, v) => { let z = 0, n = 0; for (let q = Math.max(0, u); q < Math.min(dim, v); q++) { z += f[q]; n++; } return n ? z / n : 1; };
      for (let i = 0; i <= dim; i++) {
        const on = i < dim && f[i] >= 0.5;
        if (on && a < 0) a = i;
        if (on || a < 0) continue;
        const from = a, to = i; a = -1;
        if (to - from > 0.05 * Math.max(W, H) || Math.min(from, dim - to) < 0.055 * full) continue;
        let peak = 0; for (let q = from; q < to; q++) if (f[q] > peak) peak = f[q];
        const jump = peak - Math.max(mean(from - 5, from - 1), mean(to + 1, to + 5));
        if (peak < 0.6 || jump < 0.33) continue;
        const q = peak + 0.6 * jump - Math.abs(s) * 0.25;
        if (best && q <= best.q) continue;
        const ends = reach(R, vertical, s, (from + to) >> 1, len, dim);
        if (ends < 2 && (ends < 1 || peak < 0.68)) continue;
        best = { q, vertical, s, at: (from + to) / 2, len };
      }
      return best;
    }

    // Corte recto con el hueco tapado en parte. s = inclinación (0 = recto).
    function bridgedCut(R, P) {
      const w = R.x1 - R.x0, h = R.y1 - R.y0;
      let free = 0; for (let i = 0; i < h; i++) free += P.rg[i];
      if (free < 0.5 * Math.min(w, h)) return null; // aquí dentro no hay medianil
      let best = null;
      const axes = [[false, h, w, H, P.rc, P.rg], [true, w, h, W, P.cc, P.cg]].filter(([v, dim, len, full]) => dim >= 0.14 * full && len >= 0.05 * (v ? H : W));
      for (const [vertical, dim, len, full, c, g] of axes) {
        const f = new Float32Array(dim);
        for (let i = 0; i < dim; i++) f[i] = g[i] > 0.3 * len ? g[i] / (c[i] + g[i]) : 0;
        best = peakIn(f, dim, full, 0, best, vertical, len, R);
      }
      if (best && best.q > 0.95) return best;
      for (const [vertical, dim, len, full] of axes) {
        const step = Math.max(1, Math.floor(len / 90)), M = Math.ceil(len / step), off = new Int32Array(M), f = new Float32Array(dim);
        const tryLine = s => {
          const lo = Math.ceil(Math.abs(s) * len / 2), stride = vertical ? 1 : W;
          if (lo > dim * 0.4) return;
          for (let m = 0; m < M; m++) {
            const j = Math.round((m * step - len / 2) * s);
            off[m] = vertical ? (R.y0 + m * step) * W + R.x0 + j : (R.y0 + j) * W + R.x0 + m * step;
          }
          for (let i = 0; i < dim; i++) {
            if (i < lo * 0.4 || i > dim - lo * 0.4) { f[i] = 0; continue; }
            const edge = i < lo || i >= dim - lo; let c = 0, g = 0;
            for (let m = 0; m < M; m++) {
              if (edge) { const j = i + Math.round((m * step - len / 2) * s); if (j < 0 || j >= dim) continue; }
              const p = off[m] + i * stride;
              if (G[p] === 1) g++; else if (!G[p] && lab[p] === R.l) c++;
            }
            f[i] = g > 0.3 * M ? g / (c + g) : 0;
          }
          best = peakIn(f, dim, full, s, best, vertical, len, R);
        };
        for (let k = -7; k <= 7; k++) if (k) tryLine(k * 0.036);
        for (let k = -7; k < 7; k++) tryLine(k * 0.036 + 0.018);
      }
      return best;
    }

    function cutAlong(R, c) {
      const A = ++labels, B = ++labels, w = R.x1 - R.x0, h = R.y1 - R.y0;
      for (let y = 0; y < h; y++) for (let x = 0, p = (R.y0 + y) * W + R.x0; x < w; x++, p++) {
        if (G[p] === 1 || lab[p] !== R.l) continue;
        const t = c.vertical ? y : x, v = c.vertical ? x : y;
        lab[p] = v < c.at + (t - c.len / 2) * c.s ? A : B;
      }
      return [A, B].map(l => ({ ...R, l, d: R.d + 1 }));
    }

    function solve(R0) {
      const R = trim(R0);
      if (!R) return;
      const w = R.x1 - R.x0, h = R.y1 - R.y0, P = profiles(R);
      let open = 0; for (let i = 0; i < h; i++) open += P.rg[i];
      R.ink = 1 - open / (w * h);
      if (R.d > 9 || w * h < 0.012 * page) { leaves.push(R); return; }
      const rows = clearRuns(P.rc, P.rg, w), cols = clearRuns(P.cc, P.cg, h);
      if (rows.length || cols.length) {
        const byRow = rows.length > 0; let s = 0;
        for (const [a, b] of [...(byRow ? rows : cols), [byRow ? h : w, 0]]) {
          if (a > s) solve(byRow ? { ...R, y0: R.y0 + s, y1: R.y0 + a, d: R.d + 1 } : { ...R, x0: R.x0 + s, x1: R.x0 + a, d: R.d + 1 });
          s = b;
        }
        return;
      }
      const parts = split(R);
      if (parts) { parts.forEach(solve); return; }
      const cut = bridgedCut(R, P);
      if (cut) { bridged++; cutAlong(R, cut).forEach(solve); return; }
      leaves.push(R);
    }

    const whole = { x0: 0, y0: 0, x1: W, y1: H, l: 1, d: 0 }, ink = trim(whole);
    solve(whole);
    const out = finish(leaves, G, W, H, bridged, cand);
    // Recorte de márgenes: solo si el borde de la página es liso y queda dibujo de sobra.
    if (ink && cand.share > 0.8 && sizeOf(ink) > 0.35 * page) {
      const m = 0.008, x = Math.max(0, ink.x0 / W - m), y = Math.max(0, ink.y0 / H - m);
      out.trim = { x, y, w: Math.min(1, ink.x1 / W + m) - x, h: Math.min(1, ink.y1 / H + m) - y };
    }
    return out;
  }

  /* ---------- limpieza y nota ---------- */

  const sizeOf = b => (b.x1 - b.x0) * (b.y1 - b.y0);
  const gap = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
  const join = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
  const common = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

  function finish(leaves, G, W, H, bridged, cand) {
    const page = W * H;
    const isPanel = b => sizeOf(b) >= 0.013 * page && b.x1 - b.x0 >= 0.055 * W && b.y1 - b.y0 >= 0.04 * H;
    const boxes = leaves.map(({ x0, y0, x1, y1, ink }) => ({ x0, y0, x1, y1, ink }));
    // Texto de un bocadillo abierto al medianil: poco dibujo y pegado a una viñeta que lo abarca.
    for (let i = 0; i < boxes.length; i++) {
      const s = boxes[i]; if (s.ink > 0.42) continue;
      let best = -1, d = 0.028 * H;
      boxes.forEach((b, j) => {
        if (j === i || b.ink < 0.5 || sizeOf(s) > 0.6 * sizeOf(b)) return;
        const ix = Math.min(s.x1, b.x1) - Math.max(s.x0, b.x0), iy = Math.min(s.y1, b.y1) - Math.max(s.y0, b.y0);
        if (ix < 0.8 * (s.x1 - s.x0) && iy < 0.8 * (s.y1 - s.y0)) return;
        const g = gap(s, b); if (g < d) { d = g; best = j; }
      });
      if (best >= 0) { boxes[best] = { ...join(boxes[best], s), ink: boxes[best].ink }; boxes.splice(i, 1); i = -1; }
    }
    // Cartelas y restos sueltos: se suman a la viñeta que tocan; si no, forman grupo entre ellos.
    let big = boxes.filter(isPanel);
    const loose = [];
    for (const s of boxes.filter(b => !isPanel(b))) {
      let best = null, d = 0.018 * H;
      for (const b of big) { const g = gap(s, b); if (g < d) { d = g; best = b; } }
      if (best && sizeOf(join(best, s)) < 1.35 * sizeOf(best)) Object.assign(best, join(best, s));
      else if (sizeOf(s) > 0.0006 * page) loose.push(s);
    }
    for (let again = true; again;) {
      again = false;
      outer: for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++)
        if (gap(loose[i], loose[j]) < 0.022 * H) { loose[i] = join(loose[i], loose[j]); loose.splice(j, 1); again = true; break outer; }
    }
    big = big.concat(loose.filter(b => isPanel(b) && sizeOf(b) > 0.02 * page));
    // Una caja metida casi entera en otra no aporta nada.
    big = big.filter((a, i) => !big.some((b, j) => i !== j && common(a, b) > 0.85 * sizeOf(a) && (sizeOf(b) > sizeOf(a) || (sizeOf(b) === sizeOf(a) && j < i))));
    align(big, W, H);

    // Nota: página cubierta, contorno que da de verdad a un hueco y metros de hueco comprobado.
    let score = 0, weak = 0, covered = 0, proof = 0, overlap = 0;
    big.forEach((b, i) => {
      const { fit, inner, flush } = outline(b, G, W, H), a = sizeOf(b) / page;
      b.solid = fit * flush; score += a * (0.1 + 0.9 * fit * flush); covered += a; proof += inner * flush / (W + H);
      if (fit * flush < 0.45) weak++;
      for (let j = i + 1; j < big.length; j++) overlap += common(b, big[j]) / page;
    });
    score += 0.35 * (1 - Math.exp(-proof / 3)) + 0.012 * Math.min(12, big.length) + 0.2 * cand.share - overlap * 0.8 - (cand.rare ? 0.1 : 0);
    if (big.length > 16) score *= 0.6;
    const single = big.length < 2, pad = 0.0015;
    if (single) score = 0.8; // página de una sola imagen: solo se parte si hay pruebas mejores
    const norm = single ? [] : big.map(b => {
      const x = Math.max(0, b.x0 / W - pad), y = Math.max(0, b.y0 / H - pad);
      return { x, y, w: Math.min(1, b.x1 / W + pad) - x, h: Math.min(1, b.y1 / H + pad) - y };
    });
    return {
      bridged, boxes: norm, zones: norm.length ? big.map(b => ({ x0: b.x0 * 2, y0: b.y0 * 2, x1: b.x1 * 2, y1: b.y1 * 2, solid: b.solid })) : [], bg: cand.c.map(Math.round), score,
      review: norm.length > 1 && (score < 0.95 || weak > 0 || covered < 0.5 || overlap > 0.06 || bridged > 2),
    };
  }

  // Alarga los lados que se quedaron cortos (cielos negros, fondos blancos) hasta los de sus vecinas.
  function align(boxes, W, H) {
    const free = (b, t) => boxes.every(o => o === b || t.x1 <= o.x0 || t.x0 >= o.x1 || t.y1 <= o.y0 || t.y0 >= o.y1);
    for (const b of boxes) for (const [k, span, grow] of [['x0', W, -1], ['x1', W, 1], ['y0', H, -1], ['y1', H, 1]]) {
      let to = b[k];
      for (const o of boxes) {
        const d = (o[k] - b[k]) * grow;
        if (o !== b && d > 0 && d < 0.05 * span && (o[k] - to) * grow > 0 && free(b, { ...b, [k]: o[k] })) to = o[k];
      }
      b[k] = to;
    }
  }

  // fit: parte del contorno que linda con medianil o con el borde de la página; inner: cuánto es medianil.
  // flush: cuánto del contorno es un borde recto con dibujo pegado (una viñeta) y no una silueta suelta.
  function outline(b, G, W, H) {
    let ok = 0, inner = 0, n = 0, flat = 0;
    const m = Math.round(0.012 * Math.min(W, H));
    const test = (x, y, dx, dy) => {
      n++;
      if (G[y * W + x] !== 1 || G[(y - dy) * W + x - dx] !== 1 || G[(y - 2 * dy) * W + x - 2 * dx] !== 1) flat++;
      for (let k = 1; k <= 3; k++) {
        const u = x + dx * k, v = y + dy * k;
        if (u < m || v < m || u >= W - m || v >= H - m) { ok++; return; }
        if (G[v * W + u] === 1) { ok++; inner += 2; return; }
      }
    };
    for (let x = b.x0; x < b.x1; x += 2) { test(x, b.y0, 0, -1); test(x, b.y1 - 1, 0, 1); }
    for (let y = b.y0; y < b.y1; y += 2) { test(b.x0, y, -1, 0); test(b.x1 - 1, y, 1, 0); }
    return n ? { fit: ok / n, inner, flush: flat / n } : { fit: 0, inner: 0, flush: 0 };
  }

  /* ---------- viñetas con marco ---------- */

  // Mapa de tinta: 1 = línea, 2 = vacío o bocadillo, 0 = dibujo; V = brillo; P = papel.
  function inkMap(px, W, H, light) {
    const N = W * H, base = new Uint8Array(N), V = new Uint8Array(N), P = new Uint8Array(N);
    for (let p = 0, i = 0; p < N; p++, i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2], hi = r > g ? (r > b ? r : b) : (g > b ? g : b), lo = r < g ? (r < b ? r : b) : (g < b ? g : b);
      V[p] = hi; base[p] = light ? (lo > 226 ? 1 : 0) : hi < 80 ? 1 : lo > 226 ? 2 : 0;
    }
    if (light) return { N, base, V, P };
    // Papel: el blanco que llega hasta el borde de la página y los medianiles que quedan encerrados entre viñetas
    // (tiras rectas o redes de tiras). El de los bocadillos no cuenta.
    const seen = new Uint8Array(N), list = new Int32Array(N); let n = 0;
    const go = p => { if (base[p] === 2 && !seen[p]) { seen[p] = 1; list[n++] = p; } };
    for (let s = 0; s < N; s++) {
      if (base[s] !== 2 || seen[s]) continue;
      let x0 = W, x1 = 0, y0 = H, y1 = 0; n = 0; go(s);
      for (let i = 0; i < n; i++) {
        const p = list[i], x = p % W, y = (p - x) / W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x) go(p - 1); if (x < W - 1) go(p + 1); if (y) go(p - W); if (y < H - 1) go(p + W);
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1, fill = n / (w * h), u = w / W, v = h / H;
      const net = (u > 0.3 || v > 0.3) && fill < 0.35, strip = Math.min(u, v) < 0.025 && Math.max(u, v) > 0.15 && fill > 0.8;
      if (!x0 || !y0 || x1 === W - 1 || y1 === H - 1 || net || strip) for (let i = 0; i < n; i++) P[list[i]] = 1;
    }
    return { N, base, V, P };
  }

  // Segunda vía, para páginas en las que unas viñetas se montan sobre otras y no hay un hueco limpio:
  // busca rectángulos dibujados con línea recta (negra o blanca). fine = marcos muy finos, que al reducir la página
  // quedan en una sola fila gris: se piden pruebas más fuertes, entre ellas que den al papel por algún lado.
  function frames({ N, base, V, P }, W, H, { light = false, fine = false }) {
    // Tramos largos y rectos; los de carriles contiguos forman una barra. Cada barra propone una línea.
    function lines(vertical) {
      const lanes = vertical ? W : H, len = vertical ? H : W, stepK = vertical ? W : 1, stepL = vertical ? 1 : W, T = base.slice();
      if (fine) for (let l = 3; l < lanes - 3; l++) for (let k = 0, p = l * stepL; k < len; k++, p += stepK)
        if (base[p] !== 1 && V[p] < 125 && V[p - 3 * stepL] - V[p] > 38 && V[p + 3 * stepL] - V[p] > 38) T[p] = 1;
      const min = Math.round(len * 0.05), bars = []; let open = [];
      for (let l = 0; l < lanes; l++) {
        const next = [];
        for (let k = 0, p = l * stepL, from = -1; k <= len; k++, p += stepK) {
          const on = k < len && T[p] === 1;
          if (on && from < 0) from = k;
          if (on || from < 0) continue;
          if (k - from >= min) {
            const b = open.find(o => !o.used && Math.min(o.b, k) - Math.max(o.a, from) > 0.7 * Math.min(o.b - o.a, k - from));
            if (b) { b.used = true; b.l1 = l; b.a = from; b.b = k; b.runs.push(k - from); next.push(b); } else { const n = { l0: l, l1: l, a: from, b: k, runs: [k - from] }; bars.push(n); next.push(n); }
          }
          from = -1;
        }
        open = next; for (const o of open) o.used = false;
      }
      const spots = new Map(), need = 0.065 * len;
      const add = (l, long) => { if (long < need) return; for (const q of spots.keys()) if (Math.abs(q - l) < 2) { spots.set(q, Math.max(spots.get(q), long)); return; } spots.set(l, long); };
      for (const { l0, l1, runs } of bars) {
        const n = runs.length, big = Math.max(...runs);
        if (n <= 8) { add((l0 + l1) >> 1, big); continue; }
        add(l0 + 1, Math.max(runs[0], runs[1], runs[2])); add(l1 - 1, Math.max(runs[n - 1], runs[n - 2], runs[n - 3]));
        for (let i = 0; i < n; i++) { // una línea que sobresale dentro de una mancha negra
          const u = i - 5 < 0 ? 0 : runs[i - 5], v = i + 5 >= n ? 0 : runs[i + 5];
          if (runs[i] > 1.2 * Math.max(u, v) && runs[i] >= Math.max(runs[i - 1] || 0, runs[i + 1] || 0)) add(l0 + i, runs[i]);
        }
      }
      const best = [...spots].sort((p, q) => q[1] - p[1]).slice(0, 110).map(q => q[0]).filter(l => l > 0.01 * lanes && l < 0.99 * lanes).sort((p, q) => p - q);
      const out = best.map(l => {
        const d = new Int32Array(len + 1), e = new Int32Array(len + 1), w = new Int32Array(len + 1), before = new Int32Array(len + 1), after = new Int32Array(len + 1), open_ = new Int32Array(len + 1), shut = new Int32Array(len + 1), slit = new Int32Array(len + 1), hasU = l >= 9, hasV = l < lanes - 9;
        for (let k = 0, p = l * stepL; k < len; k++, p += stepK) {
          const a0 = T[p - 2 * stepL] === 1, a1 = T[p - stepL] === 1, a2 = T[p] === 1, a3 = T[p + stepL] === 1, a4 = T[p + 2 * stepL] === 1;
          const on = (a0 && a1) || (a1 && a2) || (a2 && a3) || (a3 && a4) || (fine && (a0 || a1 || a2 || a3 || a4 || T[p - 3 * stepL] === 1 || T[p + 3 * stepL] === 1));
          d[k + 1] = d[k] + on; w[k + 1] = w[k] + (!on && T[p] === 2);
          before[k + 1] = before[k] + (hasU && P[p - 6 * stepL] && P[p - 8 * stepL]); after[k + 1] = after[k] + (hasV && P[p + 6 * stepL] && P[p + 8 * stepL]);
          const u = hasU && T[p - 8 * stepL] !== 1, v = hasV && T[p + 8 * stepL] !== 1;
          e[k + 1] = e[k] + (on && (light ? u && v : u || v)); // clara: dibujo a los dos lados; oscura: al menos a uno
          if (!fine) continue;
          const wu = hasU && P[p - 4 * stepL] && P[p - 6 * stepL], wv = hasV && P[p + 4 * stepL] && P[p + 6 * stepL];
          open_[k + 1] = open_[k] + (on || (wu && !wv)); shut[k + 1] = shut[k] + (on || (wv && !wu)); // canto recto contra el papel: a un lado blanco y al otro dibujo
          if (hasU && hasV) { let n = 0; for (let g = 2; g < 6; g++) n += P[p - g * stepL] + P[p + g * stepL]; slit[k + 1] = slit[k] + (n > 0); } // medianil muy estrecho
        }
        return { l, d, e, w, before, after, open: open_, shut, slit };
      });
      // El borde de la página hace de lado en las viñetas a sangre.
      for (const l of [0, lanes - 1]) {
        const d = new Int32Array(len + 1); for (let k = 0; k < len; k++) d[k + 1] = d[k] + (T[l * stepL + k * stepK] !== 2);
        const none = new Int32Array(len + 1); out.push({ l, d, e: d, w: none, before: none, after: none, open: d, shut: d, slit: none, edge: true });
      }
      return out.sort((p, q) => p.l - q.l);
    }
    const X = lines(true), Y = lines(false);

    // Qué parte del lado está dibujada (sin contar lo que tapan los bocadillos) y cuánto es línea y no mancha.
    const side = (s, a, b, end) => { const c = fine ? (end ? s.shut : s.open) : s.d, d = c[b] - c[a], n = b - a; return d < 0.42 * n ? 0 : Math.min(1, d / (n - 0.8 * Math.max(0, s.w[b] - s.w[a] - (d - s.d[b] + s.d[a])))); };
    const drawn = (s, a, b, end) => { const c = fine ? (end ? s.shut : s.open) : s.d; return 0.6 * side(s, a, b, end) + 0.4 * (c[b] - c[a]) / (b - a); };
    const thin = (s, a, b) => (s.edge ? 1 : (s.e[b] - s.e[a]) / Math.max(1, s.d[b] - s.d[a]));
    const meets = (s, k, n) => s.edge || Math.max(...[s.d, s.open, s.shut].slice(0, fine ? 3 : 1).map(c => c[Math.min(n, k + 8)] - c[Math.max(0, k - 7)])) >= 6;
    const found = [];
    for (let i = 0; i < X.length; i++) for (let j = i + 1; j < X.length; j++) {
      const L = X[i], R = X[j], w = R.l - L.l; if (w < 0.09 * W || (L.edge && R.edge)) continue;
      const rows = []; // horizontales que unen estas dos verticales
      for (const y of Y) { const c = side(y, L.l, R.l, false), z = fine ? side(y, L.l, R.l, true) : c; if (c < 0.7 && z < 0.7) continue; const q = thin(y, L.l, R.l); if (q >= 0.45) rows.push({ y, c, z, q }); }
      for (let m = 0; m < rows.length; m++) for (let n = m + 1; n < rows.length; n++) {
        const top = rows[m], bot = rows[n], a = top.y.l, b = bot.y.l, h = b - a; if (h < 0.06 * H || w * h < 0.018 * N) continue;
        const edges = !!L.edge + !!R.edge + !!top.y.edge + !!bot.y.edge; if (edges > 1 || (edges && w * h < 0.08 * N)) continue;
        if (top.c < 0.7 || bot.z < 0.7) continue;
        const l = side(L, a, b, false); if (l < 0.7) continue;
        const r = side(R, a, b, true); if (r < 0.7) continue;
        const mean = (top.c + bot.z + l + r) / 4; if (mean < 0.9) continue;
        const ql = thin(L, a, b), qr = thin(R, a, b), line = (top.q + bot.q + ql + qr) / 4; if (line < 0.78 || Math.min(ql, qr) < 0.45) continue;
        const out = [(top.y.before[R.l] - top.y.before[L.l]) / w, (bot.y.after[R.l] - bot.y.after[L.l]) / w, (L.before[b] - L.before[a]) / h, (R.after[b] - R.after[a]) / h]; // papel por fuera de cada lado
        const air = ((out[0] + out[1]) * w + (out[2] + out[3]) * h) / (2 * (w + h));
        const inside = [(top.y.after[R.l] - top.y.after[L.l]) / w, (bot.y.before[R.l] - bot.y.before[L.l]) / w, (L.after[b] - L.after[a]) / h, (R.before[b] - R.before[a]) / h]; // papel justo por dentro
        if (air < 0.1 && (inside[0] + inside[1] > 1.6 || inside[2] + inside[3] > 1.6)) continue; // es el borde exterior de un filete blanco: la viñeta está más adentro
        let cross = null, loose = null;
        if (fine) {
          if (air < (edges ? 0.27 : 0.12) || mean < 0.93 || line < 0.8 || Math.min(top.c, bot.z, l, r) < 0.78) continue;
          if (out.filter(v => v > 0.2).length < 2) continue; // tiene que dar al papel al menos por dos lados
          if (Math.max(...inside) > 0.7) continue;
          // Si los dos lados perpendiculares siguen más allá de este y no hay papel por medio, es una línea del dibujo.
          const past = (p, q, from, dir, n) => { const u = Math.max(0, dir < 0 ? from - 0.05 * n : from + 4) | 0, v = Math.min(n, dir < 0 ? from - 4 : from + 0.05 * n) | 0; return v - u > 0.02 * n && p.open[v] - p.open[u] > 0.8 * (v - u) && q.shut[v] - q.shut[u] > 0.8 * (v - u); };
          const shutOff = (s, i, a, b) => s.edge || out[i] > 0.3 || s.slit[b] - s.slit[a] > 0.6 * (b - a);
          const bare = [!shutOff(top.y, 0, L.l, R.l), !shutOff(bot.y, 1, L.l, R.l), !shutOff(L, 2, a, b), !shutOff(R, 3, a, b)];
          cross = [bare[0] && past(L, R, a, -1, H), bare[1] && past(L, R, b, 1, H), bare[2] && past(top.y, bot.y, L.l, -1, W), bare[3] && past(top.y, bot.y, R.l, 1, W)];
          if (bare.filter(Boolean).length > 1) loose = bare;
        }
        const corners = [[top.y, L], [top.y, R], [bot.y, L], [bot.y, R]].filter(([y, x]) => meets(y, x.l, W) && meets(x, y.l, H)).length;
        if (corners < 3) continue;
        found.push({ fine, air, loose, cross: cross && cross.some(Boolean) ? cross : null, L, R, top: top.y, bot: bot.y, x0: L.l, x1: R.l + 1, y0: a, y1: b + 1, q: (drawn(top.y, L.l, R.l, false) + drawn(bot.y, L.l, R.l, true) + drawn(L, a, b, false) + drawn(R, a, b, true)) / 4 * (0.7 + 0.3 * line) + 0.06 * Math.min(1, air / 0.2) - 0.02 * fine - 0.03 * edges - 0.02 * (4 - corners), edges });
      }
    }

    return found;
  }

  // Se quedan los mejores. Uno que comparte lados con otro mejor es una suma de viñetas o un trozo de una.
  // Los marcos muy finos van en segunda tanda: solo entran donde los otros no han encontrado nada.
  function choose(found, thin, W, H) {
    const N = W * H, best = (a, b) => Math.round(b.q * 160) - Math.round(a.q * 160) || sizeOf(a) - sizeOf(b);
    const shared = (a, b) => (Math.abs(a.x0 - b.x0) < 0.014 * W) + (Math.abs(a.x1 - b.x1) < 0.014 * W) + (Math.abs(a.y0 - b.y0) < 0.01 * H) + (Math.abs(a.y1 - b.y1) < 0.01 * H);
    const kept = [];
    // Un lado que en realidad es una línea del dibujo solo vale si ahí empieza otra viñeta que tapa el resto.
    const meets = (r, sides, all) => !sides || sides[all ? 'every' : 'some']((c, i) => (all ? !c : false) || c && kept.some(k => k !== r && [Math.abs(k.y1 - r.y0) < 0.012 * H, Math.abs(k.y0 - r.y1) < 0.012 * H, Math.abs(k.x1 - r.x0) < 0.018 * W, Math.abs(k.x0 - r.x1) < 0.018 * W][i] && (i < 2 ? Math.min(k.x1, r.x1) - Math.max(k.x0, r.x0) > 0.6 * (r.x1 - r.x0) : Math.min(k.y1, r.y1) - Math.max(k.y0, r.y0) > 0.6 * (r.y1 - r.y0))));
    for (const r of [...found.sort(best), ...thin.filter(r => !r.cross).sort(best), ...thin.filter(r => r.cross).sort(best)]) {
      if (!meets(r, r.cross, true)) continue;
      const clear = kept.every(k => {
        const c = common(k, r), s = Math.min(sizeOf(k), sizeOf(r));
        if (c < 0.12 * s) return true;
        return !r.fine && c > 0.92 * s && shared(k, r) < 2 && s > 0.025 * N && Math.min(k.q, r.q) > 0.95; // recuadro dentro de otra viñeta
      });
      if (clear) kept.push(r);
    }
    // Un recuadro pequeño y suelto suele ser una ventana, un cartel o una cartela, no una viñeta.
    const lone = r => sizeOf(r) < 0.045 * N && !kept.some(k => k !== r && ((Math.abs(k.y0 - r.y0) < 0.012 * H && Math.abs(k.y1 - r.y1) < 0.012 * H) || (Math.abs(k.x0 - r.x0) < 0.014 * W && Math.abs(k.x1 - r.x1) < 0.014 * W)));
    const list = kept.filter(r => !lone(r) && meets(r, r.loose, false));
    const out = unglue(list, W, H);
    for (const r of out) if (!r.fine) stretch(r, out, W, H);
    return out;
  }

  // Si en la página las viñetas van separadas, dos rectángulos pegados y con los mismos lados son una sola
  // viñeta cruzada por una línea del dibujo.
  function unglue(list, W, H) {
    const pairs = [];
    list.forEach((a, i) => list.forEach((b, j) => {
      if (i === j) return;
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      const down = ox > 0.6 * Math.min(a.x1 - a.x0, b.x1 - b.x0) && b.y0 - a.y1 > -9 && b.y0 - a.y1 < 0.035 * H, side = oy > 0.6 * Math.min(a.y1 - a.y0, b.y1 - b.y0) && b.x0 - a.x1 > -9 && b.x0 - a.x1 < 0.05 * W;
      if (down) pairs.push({ a, b, gap: b.y0 - a.y1, flush: Math.abs(a.x0 - b.x0) < 6 && Math.abs(a.x1 - b.x1) < 6 });
      else if (side) pairs.push({ a, b, gap: b.x0 - a.x1, flush: Math.abs(a.y0 - b.y0) < 6 && Math.abs(a.y1 - b.y1) < 6 });
    }));
    const apart = pairs.filter(p => p.gap > 0).length;
    if (apart < 2 || apart < 0.5 * pairs.length) return list;
    const boss = new Map(list.map(r => [r, r])), top = r => { while (boss.get(r) !== r) r = boss.get(r); return r; };
    for (const p of pairs) if (p.gap <= 0 && p.flush) {
      const a = top(p.a), b = top(p.b); if (a === b) continue;
      Object.assign(a, join(a, b)); boss.set(b, a);
    }
    return list.filter(r => boss.get(r) === r);
  }

  // Si los dos lados siguen dibujados más allá de un extremo, la viñeta llega hasta donde ellos acaban
  // (pasa cuando los bocadillos tapan todo el lado de arriba o el de abajo).
  function stretch(r, all, W, H) {
    const go = (p, q, from, dir, n) => { // avanza por las dos líneas a la vez
      let k = from, miss = 0, last = from;
      while (k > 0 && k < n && miss < 4) { const on = s => s.d[k + 1] - s.d[k], hid = s => s.w[k + 1] - s.w[k]; if ((on(p) && (on(q) || hid(q))) || (on(q) && hid(p))) { last = k; miss = 0; } else miss++; k += dir; }
      return last;
    };
    const tries = [['y0', r.L, r.R, -1, H], ['y1', r.L, r.R, 1, H], ['x0', r.top, r.bot, -1, W], ['x1', r.top, r.bot, 1, W]];
    for (const [side, p, q, dir, n] of tries) {
      if (p.edge || q.edge) continue;
      const to = go(p, q, r[side], dir, n) + (dir > 0 ? 1 : 0);
      if (Math.abs(to - r[side]) < 0.012 * n) continue;
      const t = { ...r, [side]: to };
      if (all.every(o => o === r || common(o, t) <= common(o, r) + 0.002 * W * H)) r[side] = to;
    }
  }

  // Completa una partición: en cada zona separa las viñetas con marco y lo que asoma por detrás de ellas.
  function refine(zones, rects, px, W, H, paper) {
    const out = []; let changed = false;
    for (const z of zones) {
      const clean = z.solid > 0.92; // la zona ya era una viñeta limpia: un marco dudoso no basta para partirla
      const inner = rects.filter(r => common(r, z) > 0.85 * sizeOf(r) && !(clean && r.fine));
      if (!inner.length || (inner.length === 1 && sizeOf(inner[0]) > 0.72 * sizeOf(z))) { out.push(z); continue; }
      const rest = behind(z, rects, px, W, H, paper), filled = inner.reduce((s, r) => s + sizeOf(r), 0);
      const inset = inner.length === 1 && !inner[0].fine && inner[0].q >= 1 && sizeOf(inner[0]) > 0.06 * W * H && Math.max((inner[0].x1 - inner[0].x0) / (z.x1 - z.x0), (inner[0].y1 - inner[0].y0) / (z.y1 - z.y0)) > 0.75; // una viñeta de lado a lado encima de otras dos
      if (clean && !inset && (inner.length < 2 || (filled < 0.6 * sizeOf(z) && inner.some(r => r.air < 0.5)))) { out.push(z); continue; }
      if (zones.length > 1 && filled + rest.reduce((s, b) => s + b.seen, 0) < 0.6 * sizeOf(z)) { out.push(z); continue; }
      changed = true; out.push(...inner, ...rest);
    }
    if (!changed || out.length < 2) return null;
    // Nada de dibujo se queda fuera del recorrido.
    if (zones.length > 1) out.push(...behind({ x0: 0, y0: 0, x1: W, y1: H }, out, px, W, H, paper));
    return unnest(out);
  }

  // Viñetas dentro de otras: quita los dobles (marco y borde de la misma) y deja de la grande solo lo que se ve.
  function unnest(list) {
    const inside = a => list.filter(b => b !== a && sizeOf(b) < sizeOf(a) && common(a, b) > 0.92 * sizeOf(b));
    const covered = (a, kids) => { // parte de a que tapan entre todas
      const xs = [...new Set(kids.flatMap(b => [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)]))].sort((p, q) => p - q); let sum = 0;
      for (let i = 0; i + 1 < xs.length; i++) {
        let end = a.y0, len = 0;
        for (const b of kids.filter(b => b.x0 <= xs[i] && b.x1 >= xs[i + 1]).sort((p, q) => p.y0 - q.y0)) { const v = Math.min(a.y1, b.y1); len += Math.max(0, v - Math.max(b.y0, end)); end = Math.max(end, v); }
        sum += len * (xs[i + 1] - xs[i]);
      }
      return sum / sizeOf(a);
    };
    for (const a of [...list].sort((p, q) => sizeOf(p) - sizeOf(q))) if (covered(a, inside(a)) > 0.78) list = list.filter(b => b !== a);
    for (const a of list) {
      const kids = inside(a); if (!kids.length) continue;
      const free = (r, tall) => { // qué parte de esta tira de la viñeta queda sin tapar
        const [lo, hi] = tall ? ['y0', 'y1'] : ['x0', 'x1'], hit = kids.filter(b => common(r, b) > 0).map(b => [Math.max(b[lo], r[lo]), Math.min(b[hi], r[hi])]).sort((p, q) => p[0] - q[0]);
        let end = r[lo], sum = 0; for (const [u, v] of hit) { sum += Math.max(0, v - Math.max(u, end)); end = Math.max(end, v); }
        return 1 - sum / (r[hi] - r[lo]);
      };
      // Cada lado avanza hasta el otro extremo de lo que lo tapa, saltando el filo que asome por fuera.
      const w = a.x1 - a.x0, h = a.y1 - a.y0, sides = [
        [true, d => ({ ...a, x0: a.x0 + d * w, x1: a.x0 + (d + 0.01) * w }), d => { a.x0 += d * w; }], [true, d => ({ ...a, x0: a.x1 - (d + 0.01) * w, x1: a.x1 - d * w }), d => { a.x1 -= d * w; }],
        [false, d => ({ ...a, y0: a.y0 + d * h, y1: a.y0 + (d + 0.01) * h }), d => { a.y0 += d * h; }], [false, d => ({ ...a, y0: a.y1 - (d + 0.01) * h, y1: a.y1 - d * h }), d => { a.y1 -= d * h; }]];
      for (const [tall, strip, cut] of sides) {
        let last = 0;
        for (let d = 0; d < 0.8; d += 0.01) { if (free(strip(d), tall) < 0.25) last = d + 0.01; else if (d - last > 0.09) break; }
        if (last > 0.05) cut(last);
      }
    }
    return list;
  }

  // Dibujo que queda a la vista en la zona z fuera de los marcos, sin las tiras estrechas que hay entre ellos.
  function behind(z, rects, px, W, H, paper) {
    const S = 4, x0 = Math.floor(z.x0 / S), y0 = Math.floor(z.y0 / S), w = Math.floor((z.x1 - z.x0) / S), h = Math.floor((z.y1 - z.y0) / S), C = new Uint8Array(w * h), list = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ax = (x0 + x) * S, ay = (y0 + y) * S;
      if (rects.some(k => ax + S > k.x0 - 3 && ax < k.x1 + 3 && ay + S > k.y0 - 3 && ay < k.y1 + 3)) continue;
      let n = 0; for (let v = 0; v < S; v += 1) for (let u = 0; u < S; u++) { const i = ((ay + v) * W + ax + u) * 4; if (!near(px, i, paper, 30)) n++; }
      if (n >= 10) C[y * w + x] = 1;
    }
    const E = erode(pad1(C, w, h), w + 2, h + 2, 3), cw = w + 2, seen = new Uint8Array(E.length), st = [];
    for (let p = 0; p < E.length; p++) {
      if (!E[p] || seen[p]) continue;
      let area = 0, a = cw, b = 0, c = h + 2, d = 0; seen[p] = 1; st.push(p);
      while (st.length) {
        const q = st.pop(), x = q % cw, y = (q - x) / cw; area++; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y);
        for (const r of [q - 1, q + 1, q - cw, q + cw]) if (r >= 0 && r < E.length && E[r] && !seen[r]) { seen[r] = 1; st.push(r); }
      }
      const f = { x0: Math.max(z.x0, (x0 + a - 1 - 3) * S), y0: Math.max(z.y0, (y0 + c - 1 - 3) * S), x1: Math.min(z.x1, (x0 + b + 3) * S), y1: Math.min(z.y1, (y0 + d + 3) * S), seen: area * S * S };
      if (f.seen > 0.012 * W * H) list.push(f);
    }
    // Quita de cada lado lo que está tapado por otras viñetas: ahí apenas queda dibujo a la vista.
    const ink = (a, b, c, d) => { let n = 0; for (let y = Math.max(0, c); y < Math.min(h, d); y++) for (let x = Math.max(0, a); x < Math.min(w, b); x++) n += C[y * w + x]; return n; };
    const trim = f => {
      let a = Math.round(f.x0 / S) - x0, b = Math.round(f.x1 / S) - x0, c = Math.round(f.y0 / S) - y0, d = Math.round(f.y1 / S) - y0;
      for (let again = true; again && b - a > 8 && d - c > 8;) {
        again = false;
        while (b - a > 8 && ink(a, a + 1, c, d) < 0.2 * (d - c)) { a++; again = true; }
        while (b - a > 8 && ink(b - 1, b, c, d) < 0.2 * (d - c)) { b--; again = true; }
        while (d - c > 8 && ink(a, b, c, c + 1) < 0.2 * (b - a)) { c++; again = true; }
        while (d - c > 8 && ink(a, b, d - 1, d) < 0.2 * (b - a)) { d--; again = true; }
      }
      return Object.assign(f, { x0: Math.max(z.x0, (x0 + a) * S), x1: Math.min(z.x1, (x0 + b) * S), y0: Math.max(z.y0, (y0 + c) * S), y1: Math.min(z.y1, (y0 + d) * S) });
    };
    const over = b => rects.reduce((s, r) => s + common(r, b), 0);
    for (let again = true; again;) { // trozos de un mismo fondo separados por un destello blanco
      again = false;
      outer: for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const u = join(list[i], list[j]);
        if (gap(list[i], list[j]) > 0.012 * H || over(u) > over(list[i]) + over(list[j]) + 0.02 * W * H) continue;
        u.seen = list[i].seen + list[j].seen; list[i] = u; list.splice(j, 1); again = true; break outer;
      }
    }
    return list.map(trim).filter(f => f.seen > 0.026 * W * H && f.seen > 0.3 * sizeOf(f) && f.x1 - f.x0 > 0.14 * W && f.y1 - f.y0 > 0.08 * H);
  }
  // Marco de una celda llena alrededor, para que el borde de la zona no se erosione.
  function pad1(C, w, h) {
    const P = new Uint8Array((w + 2) * (h + 2));
    for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) { const u = Math.min(w - 1, Math.max(0, x - 1)), v = Math.min(h - 1, Math.max(0, y - 1)); P[y * (w + 2) + x] = C[v * w + u]; }
    return P;
  }

  // ¿Cruza la viñeta, de lado a lado, una raya negra o blanca? Pueden ser dos viñetas juntas: conviene mirarla.
  function crossed(b, base, W, H) {
    const x0 = Math.round(b.x * W) + 6, x1 = Math.round((b.x + b.w) * W) - 6, y0 = Math.round(b.y * H) + 6, y1 = Math.round((b.y + b.h) * H) - 6, w = x1 - x0, h = y1 - y0;
    if (w < 60 || h < 60) return false;
    for (const ink of [1, 2]) {
      const rows = new Float32Array(h), cols = new Float32Array(w);
      for (let y = 0; y < h; y++) for (let x = 0, p = (y0 + y) * W + x0; x < w; x++, p++) if (base[p] === ink) { rows[y] += 1 / w; cols[x] += 1 / h; }
      for (const s of [rows, cols]) for (let k = Math.ceil(s.length * 0.18); k < s.length * 0.82; k++) if (s[k] > 0.94 && Math.max(Math.min(s[k - 9], s[k - 7]), Math.min(s[k + 9], s[k + 7])) < 0.12) return true;
    }
    return false;
  }

  /* ---------- orden de lectura ---------- */

  // Primero filas completas, luego columnas; si están encajadas, manda la que está más arriba y al inicio.
  // Dos filas siguen siendo dos aunque sus viñetas se pisen un poco (medianiles escalonados).
  function order(boxes, rtl, spread) {
    const groups = (list, a, len) => {
      const s = [...list].sort((p, q) => p[a] + p[len] / 2 - q[a] - q[len] / 2), out = [[s[0]]];
      for (let i = 1; i < s.length; i++) {
        const clean = s.slice(0, i).every(p => s.slice(i).every(q => p[a] + p[len] - q[a] <= STEP * Math.min(p[len], q[len])));
        if (clean) out.push([s[i]]); else out[out.length - 1].push(s[i]);
      }
      return out;
    };
    const run = list => {
      if (list.length < 2) return list;
      const rows = groups(list, 'y', 'h');
      if (rows.length > 1) return rows.flatMap(run);
      const cols = groups(list, 'x', 'w');
      if (cols.length > 1) return (rtl ? cols.reverse() : cols).flatMap(run);
      const side = b => rtl ? 1 - b.x - b.w : b.x;
      const first = [...list].sort((p, q) => (p.y + 0.35 * side(p)) - (q.y + 0.35 * side(q)))[0];
      return [first, ...run(list.filter(b => b !== first))];
    };
    // Una viñeta incrustada se lee detrás de la que la contiene, salvo que ocupe su esquina de entrada.
    const holds = (p, c) => p !== c && c.w * c.h < 0.8 * p.w * p.h && Math.max(0, Math.min(p.x + p.w, c.x + c.w) - Math.max(p.x, c.x)) * Math.max(0, Math.min(p.y + p.h, c.y + c.h) - Math.max(p.y, c.y)) > 0.9 * c.w * c.h;
    const lay = list => run(list.filter(c => !list.some(p => holds(p, c)))).flatMap(p => {
      const kids = list.filter(c => holds(p, c)); if (!kids.length) return [p];
      const entry = kids.filter(c => c.y - p.y < 0.15 * p.h && (rtl ? p.x + p.w - c.x - c.w : c.x - p.x) < 0.15 * p.w && !kids.some(q => holds(q, c)));
      const before = kids.filter(c => entry.some(e => e === c || holds(e, c)));
      return [...(before.length ? lay(before) : []), p, ...(before.length < kids.length ? lay(kids.filter(c => !before.includes(c))) : [])];
    });
    // Doble página sin viñetas que crucen el centro: primero una hoja y luego la otra.
    if (spread && boxes.length > 1 && boxes.every(b => b.x + b.w < 0.53 || b.x > 0.47)) {
      const left = boxes.filter(b => b.x + b.w / 2 < 0.5), right = boxes.filter(b => b.x + b.w / 2 >= 0.5);
      return (rtl ? [right, left] : [left, right]).filter(l => l.length).flatMap(lay);
    }
    return boxes.length ? lay(boxes) : [];
  }

  /* ---------- entrada ---------- */

  // Reduce por promedio de área. Cada navegador reduce a su manera y en las líneas finas eso cambia el resultado.
  function shrink(px, w, h) {
    const k = ANALYSIS_SIDE / Math.max(w, h); if (k >= 1) return { px, W: w, H: h };
    const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), out = new Uint8ClampedArray(W * H * 4), sx = w / W, sy = h / H;
    const cell = new Int32Array(w), part = new Float32Array(w); // columna de destino de cada columna y qué parte de ella cae ahí (el resto, en la siguiente)
    for (let x = 0; x < w; x++) { const X = Math.min(W - 1, Math.floor(x / sx)), end = (X + 1) * sx; cell[x] = X; part[x] = X === W - 1 ? 1 : Math.min(1, end - x); }
    const row = new Float32Array((W + 1) * 3), sum = new Float32Array((W + 1) * 3), next = new Float32Array((W + 1) * 3), area = 1 / (sx * sy);
    let Y = 0;
    const flush = () => { for (let X = 0, i = Y * W * 4; X < W; X++, i += 4) { out[i] = sum[X * 3] * area; out[i + 1] = sum[X * 3 + 1] * area; out[i + 2] = sum[X * 3 + 2] * area; out[i + 3] = 255; } sum.set(next); next.fill(0); Y++; };
    for (let y = 0; y < h; y++) {
      row.fill(0);
      for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
        const c = cell[x] * 3, a = part[x], r = px[i], g = px[i + 1], b = px[i + 2];
        row[c] += r * a; row[c + 1] += g * a; row[c + 2] += b * a;
        if (a < 1) { const e = 1 - a; row[c + 3] += r * e; row[c + 4] += g * e; row[c + 5] += b * e; }
      }
      const end = (Y + 1) * sy, a = Y === H - 1 ? 1 : Math.min(1, end - y);
      for (let c = 0; c < row.length; c++) { sum[c] += row[c] * a; if (a < 1) next[c] += row[c] * (1 - a); }
      if (Y < H - 1 && y + 1 >= end - 1e-6) flush();
    }
    if (Y < H) flush();
    return { px: out, W, H };
  }

  // De la página a tamaño real a sus viñetas.
  function find(px, w, h, rtl, all) { const s = shrink(px, w, h); return detect(s.px, s.W, s.H, rtl, all); }


  // all = false: solo lo necesario para quedarse con la mejor. all = true: devuelve todas las hipótesis.
  function detect(px, W, H, rtl, all) {
    const found = []; let trim = null, paper = [255, 255, 255];
    for (const cand of candidates(px, W, H)) {
      const a = segment(px, W, H, cand);
      found.push(a);
      if (cand.share > 0.8) { trim = a.trim || null; paper = cand.c; }
      if (!all && a.score > 1 && cand.share > 0.8 && a.boxes.length > 1) break; // margen claro: no hace falta probar más
    }
    found.sort((a, b) => b.score - a.score);

    // Los marcos dibujados afinan la mejor partición. Solo se empieza de cero con ellos si no había una buena.
    const best = found[0], zones = best.zones, good = zones.length > 0 && best.score >= 1;
    const lum = best.bg[0] * 0.3 + best.bg[1] * 0.59 + best.bg[2] * 0.11; // con medianil negro, las líneas negras son el propio medianil; con blanco, las blancas
    const dark = !(good && lum < 70), light = !(good && lum > 185);
    const ink = inkMap(px, W, H, false);
    const rects = choose([...frames(ink, W, H, {}).filter(r => dark || r.air > 0.8), ...(light ? frames(inkMap(px, W, H, true), W, H, { light }) : [])], dark ? frames(ink, W, H, { fine: true }) : [], W, H);
    if (rects.length) {
      const add = (list, score) => list && found.push({
        boxes: list.map(b => { const x = Math.max(0, b.x0 / W - 0.001), y = Math.max(0, b.y0 / H - 0.001); return { x, y, w: Math.min(1, b.x1 / W + 0.001) - x, h: Math.min(1, b.y1 / H + 0.001) - y }; }),
        bg: best.bg, score, review: list.length > 12 || list.reduce((s, b) => s + (b.seen || sizeOf(b)), 0) < 0.5 * W * H || list.some(a => list.filter(b => b !== a && common(a, b) > 0.9 * sizeOf(b)).length > 1),
      });
      if (zones.length) add(refine(zones, rects, px, W, H, paper), best.score + 0.1);
      if (!good || all) {
        const sure = rects.filter(r => !r.fine || !zones.some(z => z.solid > 0.92 && common(r, z) > 0.85 * sizeOf(r) && sizeOf(r) < 0.72 * sizeOf(z)));
        const list = refine([{ x0: 0, y0: 0, x1: W, y1: H }], sure, px, W, H, paper);
        add(list, good ? 0.7 : best.score + (list && list.length >= zones.length ? 0.2 : -0.05));
      }
      found.sort((a, b) => b.score - a.score);
    }
    if (found[0].boxes.some(b => crossed(b, ink.base, W, H))) found[0].review = true;
    const spread = W > H * 1.1, seen = new Set(), out = [];
    for (const f of found) {
      f.trim = f.trim || trim;
      f.boxes = order(f.boxes, rtl, spread);
      const key = f.boxes.map(b => [b.x, b.y, b.w, b.h].map(v => Math.round(v * 40)).join()).join('|');
      if (!seen.has(key)) { seen.add(key); out.push(f); }
    }
    return out;
  }

  root.Panels = { find, shrink, detect, order };
})(typeof self !== 'undefined' ? self : globalThis);
