/* Muestra dibujada con código: «El faro dormido», tres páginas para probar la herramienta sin abrir nada.
 * Página 1: medianil blanco. Página 2: medianil negro. Página 3: viñetas inclinadas. */
(function (root) {
  'use strict';

  const W = 1000, H = 1536, INK = '#131313';
  const LETTER = `font-family="'Chalkboard SE','Comic Neue','Comic Sans MS','Comic Relief',sans-serif" font-weight="700"`;
  const TITLE = `font-family="'Londrina Solid','Impact','Arial Black',sans-serif" font-weight="900"`;
  let id = 0;

  /* ---------- piezas ---------- */
  const grad = (a, b, x2 = 0, y2 = 1) => { const n = 'g' + ++id; return [n, `<linearGradient id="${n}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`]; };
  const rect = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
  const sky = (x, y, w, h, a, b) => { const [n, d] = grad(a, b); return `<defs>${d}</defs>` + rect(x, y, w, h, `url(#${n})`); };
  const rnd = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const stars = (x, y, w, h, n, s = 7) => Array.from({ length: n }, (_, i) => `<circle cx="${(x + rnd(i + s) * w).toFixed(0)}" cy="${(y + rnd(i * 3.7 + s * 5) * h).toFixed(0)}" r="${1.6 + i % 3}" fill="#fff" opacity="${0.5 + (i % 4) * 0.15}"/>`).join('');
  const moon = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r * 1.5}" fill="#fff" opacity=".08"/><circle cx="${x}" cy="${y}" r="${r * 1.22}" fill="#fff" opacity=".12"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fdf3c8"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.2}" r="${r * 0.2}" fill="#ecdc9c"/><circle cx="${x + r * 0.32}" cy="${y + r * 0.28}" r="${r * 0.28}" fill="#ecdc9c"/><circle cx="${x + r * 0.2}" cy="${y - r * 0.5}" r="${r * 0.11}" fill="#ecdc9c"/>`;
  const wave = (x, y, w, a, l, deep, f) => { let d = `M${x} ${y}`; for (let u = 0; u < w; u += l) d += `q${l / 4} ${-a} ${l / 2} 0t${l / 2} 0`; return `<path d="${d}V${y + deep}H${x}Z" fill="${f}"/>`; };
  const sea = (x, y, w, h, c = ['#1d4f9e', '#173f86', '#112f6b']) => wave(x - 40, y, w + 200, 16, 150, h, c[0]) + wave(x - 100, y + h * 0.3, w + 260, 20, 190, h, c[1]) + wave(x - 20, y + h * 0.62, w + 260, 24, 230, h, c[2]);
  const foam = (x, y, s) => `<path d="M${x} ${y}q${14 * s} ${-9 * s} ${28 * s} 0t${28 * s} 0" fill="none" stroke="#bfe6fb" stroke-width="${5 * s}" stroke-linecap="round"/>`;

  function lighthouse(x, base, h, lit) {
    const w = h * 0.2, t = w * 0.62, top = base - h, room = h * 0.14, y = k => base - h * k, hw = k => w / 2 + (t / 2 - w / 2) * k;
    const band = (a, b, f) => `<path d="M${x - hw(a)} ${y(a)}L${x - hw(b)} ${y(b)}H${x + hw(b)}L${x + hw(a)} ${y(a)}Z" fill="${f}"/>`;
    const body = [0, 1, 2, 3, 4].map(i => band(i / 5, (i + 1) / 5, i % 2 ? '#fff' : '#e3173e')).join('');
    return `<g>${body}<path d="M${x + w * 0.12} ${base}L${x + t * 0.12} ${top}H${x + t / 2}L${x + w / 2} ${base}Z" fill="#0b1f4a" opacity=".28"/>
      <rect x="${x - w * 0.1}" y="${base - h * 0.14}" width="${w * 0.2}" height="${h * 0.14}" rx="${w * 0.1}" fill="${INK}"/><rect x="${x - w * 0.07}" y="${y(0.52)}" width="${w * 0.14}" height="${h * 0.07}" fill="${lit ? '#ffd31a' : '#1b2a4d'}" stroke="${INK}" stroke-width="3"/>
      <rect x="${x - t * 0.78}" y="${top - h * 0.02}" width="${t * 1.56}" height="${h * 0.035}" fill="${INK}"/>
      <rect x="${x - t * 0.42}" y="${top - room}" width="${t * 0.84}" height="${room * 0.88}" fill="${lit ? '#fff3a6' : '#33507f'}" stroke="${INK}" stroke-width="${h * 0.012}"/><path d="M${x} ${top - room}v${room * 0.88}" stroke="${INK}" stroke-width="${h * 0.01}"/>
      <path d="M${x - t * 0.6} ${top - room}Q${x} ${top - room * 2.1} ${x + t * 0.6} ${top - room}Z" fill="#e3173e" stroke="${INK}" stroke-width="${h * 0.012}"/><circle cx="${x}" cy="${top - room * 1.66}" r="${h * 0.016}" fill="${INK}"/></g>`;
  }
  const rock = (x, y, w, h) => `<path d="M${x} ${y + h}L${x + w * 0.1} ${y + h * 0.4}L${x + w * 0.26} ${y + h * 0.12}L${x + w * 0.44} ${y}H${x + w * 0.66}L${x + w * 0.82} ${y + h * 0.26}L${x + w} ${y + h}Z" fill="#22304f"/><path d="M${x + w * 0.5} ${y}H${x + w * 0.66}L${x + w * 0.82} ${y + h * 0.26}L${x + w} ${y + h}H${x + w * 0.62}Z" fill="#17223c"/>`;
  const boat = (x, y, s, sail = '#fff') => `<g transform="translate(${x} ${y}) scale(${s}) rotate(-5)"><path d="M0 -118V0" stroke="${INK}" stroke-width="7"/><path d="M6 -112L74 -22H6Z" fill="${sail}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M-6 -92L-52 -22H-6Z" fill="#ffd31a" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M-88 -10H92L62 44H-58Z" fill="#e3173e" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M-79 6H83" stroke="#fff" stroke-width="6"/></g>`;

  // Gata farera: cabeza con sueste amarillo. eyes: 'shut' | 'open' | 'wide' | 'happy'
  function cat(x, y, s, eyes) {
    const eye = { shut: '<path d="M-46 4q16 14 32 0M14 4q16 14 32 0" fill="none" stroke="#ffd31a" stroke-width="7" stroke-linecap="round"/>', happy: '<path d="M-46 8q16 -18 32 0M14 8q16 -18 32 0" fill="none" stroke="#ffd31a" stroke-width="7" stroke-linecap="round"/>', open: '<ellipse cx="-30" cy="2" rx="17" ry="19" fill="#ffd31a"/><ellipse cx="30" cy="2" rx="17" ry="19" fill="#ffd31a"/><ellipse cx="-28" cy="3" rx="6" ry="14" fill="#131313"/><ellipse cx="32" cy="3" rx="6" ry="14" fill="#131313"/>', wide: '<circle cx="-32" cy="0" r="27" fill="#ffd31a"/><circle cx="32" cy="0" r="27" fill="#ffd31a"/><circle cx="-30" cy="0" r="7" fill="#131313"/><circle cx="34" cy="0" r="7" fill="#131313"/>' }[eyes];
    return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-74 -10L-82 -84L-28 -56ZM74 -10L82 -84L28 -56Z" fill="#262a3a"/><path d="M-70 -28L-73 -66L-44 -52ZM70 -28L73 -66L44 -52Z" fill="#e8899a"/><ellipse cx="0" cy="6" rx="84" ry="70" fill="#262a3a"/><path d="M22 -61A84 70 0 0 1 36 69Q80 50 84 6Q84 -40 22 -61Z" fill="#171a27"/>${eye}<ellipse cx="0" cy="42" rx="31" ry="22" fill="#fff"/><path d="M-8 28H8L0 38Z" fill="#e3173e"/><path d="M0 38v8m0 0q-8 9 -17 3m17 -3q8 9 17 3" fill="none" stroke="#131313" stroke-width="4" stroke-linecap="round"/><path d="M-42 38l-52 -8m52 18l-52 6M42 38l52 -8m-52 18l52 6" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M-102 -44Q0 -84 102 -44Q64 -52 58 -66Q46 -122 0 -122Q-46 -122 -58 -66Q-64 -52 -102 -44Z" fill="#ffd31a" stroke="#131313" stroke-width="6" stroke-linejoin="round"/><path d="M14 -120Q46 -112 57 -66Q30 -74 8 -75Z" fill="#f0b400"/></g>`;
  }

  const balloon = (x, y, lines, tx, ty, size = 34) => {
    const w = Math.max(...lines.map(l => l.length)) * size * 0.31 + 34, h = lines.length * size * 0.62 + 26, a = Math.atan2(ty - y, tx - x), px = x + Math.cos(a) * w * 0.72, py = y + Math.sin(a) * h * 0.72, nx = -Math.sin(a) * 17, ny = Math.cos(a) * 17;
    return `<path d="M${px + nx} ${py + ny}L${tx} ${ty}L${px - nx} ${py - ny}Z" fill="#fff" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="#fff" stroke="${INK}" stroke-width="5"/><path d="M${px + nx * 0.8} ${py + ny * 0.8}L${px + Math.cos(a) * 16} ${py + Math.sin(a) * 16}L${px - nx * 0.8} ${py - ny * 0.8}Z" fill="#fff"/>` + lines.map((l, i) => `<text x="${x}" y="${y + (i - (lines.length - 1) / 2) * size * 1.12 + size * 0.34}" text-anchor="middle" ${LETTER} font-size="${size}" fill="${INK}">${l}</text>`).join('');
  };
  const sfx = (x, y, t, size, f, r = -8) => `<text transform="translate(${x} ${y}) rotate(${r})" text-anchor="middle" ${TITLE} font-size="${size}" fill="${f}" stroke="${INK}" stroke-width="${size * 0.13}" stroke-linejoin="round" paint-order="stroke" letter-spacing="2">${t}</text>`;
  const beam = (x, y, x1, y1, x2, y2, o = 0.85) => `<path d="M${x} ${y}L${x1} ${y1}L${x2} ${y2}Z" fill="#ffe55c" opacity="${o}"/>`;

  // Viñeta: polígono con marco y dibujo recortado.
  const panel = (pts, art, line = INK) => { const n = 'c' + ++id, p = pts.map(q => q.join(',')).join(' '); return `<clipPath id="${n}"><polygon points="${p}"/></clipPath><g clip-path="url(#${n})">${art}</g><polygon points="${p}" fill="none" stroke="${line}" stroke-width="5"/>`; };
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  /* ---------- páginas ---------- */
  function pages() {
    const night = ['#0b1c4d', '#2a62b8'];
    const one = rect(0, 0, W, H, '#fff')
      + panel(box(44, 44, 912, 560), sky(44, 44, 912, 560, ...night) + stars(44, 44, 912, 300, 34) + moon(250, 356, 74) + sea(44, 470, 912, 140) + rock(560, 440, 380, 180) + lighthouse(752, 446, 270, false) + foam(140, 540, 1.2) + foam(380, 566, 1) + foam(520, 520, 0.8)
        + `<text x="84" y="164" ${TITLE} font-size="112" fill="#ffd31a" stroke="${INK}" stroke-width="16" stroke-linejoin="round" paint-order="stroke">EL FARO</text><text x="84" y="258" ${TITLE} font-size="92" fill="#fff" stroke="${INK}" stroke-width="15" stroke-linejoin="round" paint-order="stroke">DORMIDO</text>`)
      + panel(box(44, 624, 410, 408), sky(44, 624, 410, 408, '#8a3b2f', '#c9603a') + rect(44, 930, 410, 110, '#5f2620') + `<rect x="300" y="660" width="116" height="140" rx="58" fill="#12306f" stroke="${INK}" stroke-width="7"/>` + stars(310, 676, 96, 100, 7) + `<ellipse cx="226" cy="946" rx="166" ry="50" fill="#e3173e" stroke="${INK}" stroke-width="6"/><ellipse cx="214" cy="926" rx="122" ry="54" fill="#262a3a"/><path d="M318 930q56 -4 50 -52" fill="none" stroke="#262a3a" stroke-width="26" stroke-linecap="round"/>` + cat(190, 876, 0.92, 'shut') + `<text x="306" y="744" ${LETTER} font-size="40" fill="#fff">z</text><text x="330" y="712" ${LETTER} font-size="54" fill="#fff">Z</text>`)
      + panel(box(474, 624, 482, 408), sky(474, 624, 482, 408, '#10234f', '#274a86') + [0, 1, 2, 3].map(i => `<ellipse cx="715" cy="840" rx="${168 - i * 40}" ry="${168 - i * 40}" fill="${i % 2 ? '#6c8fc4' : '#4a6ea8'}" stroke="${INK}" stroke-width="6"/>`).join('') + `<path d="M620 740q34 -52 88 -58" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".8"/><rect x="676" y="1000" width="78" height="40" fill="${INK}"/>` + sfx(716, 736, '¡CLIC!', 84, '#fff'))
      + panel(box(44, 1052, 912, 440), sky(44, 1052, 912, 440, '#081538', '#153a7d') + stars(44, 1052, 912, 160, 18, 5) + sea(44, 1290, 912, 210, ['#163f87', '#113170', '#0c2457']) + boat(300, 1330, 1.12) + wave(20, 1370, 980, 20, 190, 160, '#113170') + foam(200, 1392, 1.2) + foam(560, 1420, 1.4) + foam(780, 1360, 1) + balloon(640, 1170, ['¿Y la luz?', 'No veo la costa…'], 378, 1262, 38));
    const two = rect(0, 0, W, H, '#050505')
      + panel(box(36, 36, 384, 900), sky(36, 36, 384, 900, '#27407c', '#101f49') + Array.from({ length: 9 }, (_, i) => { const y = 906 - i * 106, r = i % 2; return `<path d="M${r ? 60 : 396} ${y}L${r ? 396 : 60} ${y - 106}" stroke="#8fb4e8" stroke-width="24"/><path d="M${r ? 60 : 396} ${y + 14}L${r ? 396 : 60} ${y - 92}" stroke="#14264f" stroke-width="10"/>`; }).join('') + rect(216, 36, 26, 900, '#5e83bd') + `<path d="M250 560q-70 -20 -96 40q-10 40 26 60h96q40 -36 4 -84Z" fill="#262a3a"/><path d="M160 640q-60 0 -70 50" fill="none" stroke="#262a3a" stroke-width="22" stroke-linecap="round"/>` + cat(252, 512, 0.86, 'open') + sfx(150, 250, '¡TAP', 72, '#ffd31a', -14) + sfx(276, 336, 'TAP!', 72, '#ffd31a', 10), '#050505')
      + panel(box(440, 36, 524, 420), sky(440, 36, 524, 420, '#e3173e', '#a80f2c') + Array.from({ length: 18 }, (_, i) => `<path d="M702 250L${702 + Math.cos(i * 0.349) * 560} ${250 + Math.sin(i * 0.349) * 560}L${702 + Math.cos(i * 0.349 + 0.12) * 560} ${250 + Math.sin(i * 0.349 + 0.12) * 560}Z" fill="#ff5a4d" opacity=".55"/>`).join('') + cat(702, 292, 1.75, 'wide'), '#050505')
      + panel(box(440, 476, 524, 460), sky(440, 476, 524, 460, '#f2a51d', '#e07b12') + `<rect x="600" y="820" width="210" height="130" fill="#3a4766" stroke="${INK}" stroke-width="8"/><path d="M704 826L800 610" stroke="${INK}" stroke-width="30" stroke-linecap="round"/><path d="M704 826L800 610" stroke="#c7d3ea" stroke-width="16" stroke-linecap="round"/><circle cx="804" cy="602" r="36" fill="#e3173e" stroke="${INK}" stroke-width="8"/><path d="M1000 470Q900 500 846 566Q800 588 806 628Q836 664 880 628Q960 590 1010 590Z" fill="#262a3a"/><path d="M812 604q-22 4 -22 22M836 640q-20 6 -18 24M868 634q-10 12 0 26" stroke="#262a3a" stroke-width="22" stroke-linecap="round" fill="none"/>` + sfx(622, 716, '¡CLAC!', 88, '#fff', -10), '#050505')
      + panel(box(36, 956, 928, 544), sky(36, 956, 928, 544, '#0b1c4d', '#2a62b8') + stars(36, 956, 928, 260, 26, 9) + beam(716, 1122, 0, 880, 0, 1290) + beam(716, 1122, 1020, 930, 1020, 1250) + sea(36, 1360, 928, 150) + rock(520, 1330, 390, 190) + lighthouse(716, 1336, 230, true) + `<circle cx="716" cy="1122" r="62" fill="#fff8c9" opacity=".75"/>` + foam(130, 1420, 1.2) + foam(360, 1450, 1.4) + sfx(312, 1326, '¡FLUUUS!', 104, '#ffd31a', -6), '#050505');
    const day = ['#123a86', '#58b7ea'];
    const three = rect(0, 0, W, H, '#fff')
      + panel(box(44, 44, 912, 470), sky(44, 44, 912, 470, '#0f2a66', '#2f6fc4') + stars(44, 44, 912, 150, 16, 11) + beam(1000, 60, 0, 262, 0, 496, 0.8) + sea(44, 360, 912, 160) + boat(330, 400, 1.15) + wave(20, 440, 980, 18, 180, 120, '#173f86') + foam(170, 470, 1.2) + foam(620, 430, 1.2) + balloon(664, 150, ['¡Ahí está!', '¡Todo a babor!'], 420, 300, 38))
      + panel([[44, 534], [540, 534], [440, 986], [44, 986]], sky(44, 534, 500, 460, ...day) + `<path d="M60 1000q30 -190 180 -196q150 6 180 196Z" fill="#e3173e"/><path d="M240 804q120 10 160 196H300Z" fill="#a80f2c"/>` + cat(230, 760, 1.12, 'happy') + balloon(330, 596, ['¡Gracias, faro!'], 270, 640, 32))
      + panel([[562, 534], [956, 534], [956, 986], [462, 986]], sky(460, 534, 500, 460, '#ffd31a', '#f59a1b') + `<rect x="560" y="900" width="420" height="100" fill="#8a3b2f"/>` + cat(740, 836, 1.24, 'open') + balloon(770, 606, ['De nada.', '¡Miau!'], 760, 690, 38))
      + panel(box(44, 1006, 912, 486), sky(44, 1006, 912, 486, '#ff8f5a', '#ffd98a') + `<circle cx="300" cy="1290" r="96" fill="#fff1b8"/>` + sea(44, 1330, 912, 170, ['#3b8fd0', '#2a73b8', '#1d5a9c']) + rock(560, 1290, 380, 210) + lighthouse(752, 1296, 230, false) + boat(210, 1370, 0.62) + foam(400, 1400, 1.2) + foam(120, 1450, 1.3) + sfx(500, 1160, 'FIN', 120, '#fff', -4));
    return [one, two, three];
  }

  async function load() {
    try { await document.fonts.load("900 80px 'Londrina Solid'"); } catch (_) { /* da igual: hay letra de reserva */ }
    const out = [];
    for (const [i, art] of pages().entries()) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${art}</svg>`;
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      cv.getContext('2d').drawImage(img, 0, 0, W, H); URL.revokeObjectURL(url);
      out.push({ name: `muestra-${i + 1}.jpg`, blob: await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.93)) });
    }
    return out;
  }

  root.Sample = { load, title: 'El faro dormido' };
})(self);
