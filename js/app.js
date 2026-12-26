/* Interfaz: abrir, revisar viñetas, probar el recorrido y crear el archivo. */
{
  const $ = id => document.getElementById(id);
  const icon = n => `<svg class="i"><use href="#i-${n}"/></svg>`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const plural = (n, one, many) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
  const mb = b => (b / 1e6 < 10 ? (b / 1e6).toFixed(1).replace('.', ',') : Math.round(b / 1e6).toLocaleString('es')) + ' MB';

  /* ---------- lo que se recuerda en este navegador ---------- */
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* sin sitio o sin permiso */ } },
  };
  const OPTS = 'cbr-kindle.ajustes', EDITS = 'cbr-kindle.correcciones';
  const O = { device: 'KCS', mode: 'pages', overview: true, trim: true, wide: 'split', ground: 'auto', limit: '190', pack: 'join', quality: '0.85', ...store.get(OPTS, {}) };

  const S = { book: null, cur: 0, sel: -1, view: 'edit', tool: '', picks: [], undo: [], redo: [], step: 0, job: null, files: [] };
  const page = () => S.book && S.book.pages[S.cur];

  // Opciones completas para dibujar o exportar. scale < 1 solo para la vista previa.
  function options(scale = 1) {
    const d = Render.DEVICES.find(x => x.id === O.device) || Render.DEVICES[0];
    return { W: Math.round(d.W * scale), H: Math.round(d.H * scale), scale, gray: !!d.gray, mode: O.mode, overview: O.overview, trim: O.trim, wide: O.wide, ground: O.ground, rtl: S.book.rtl, limit: +O.limit, each: O.pack === 'each' && S.book.comics.length > 1, quality: +O.quality, from: S.book.from, to: S.book.to };
  }

  /* ---------- trabajadores ---------- */
  function makeWorker() { try { return new Worker('js/worker.js'); } catch (_) { return null; } }
  const finders = []; let ticket = 0; const waiting = new Map();
  function finder() {
    if (finders.length < 2) {
      const w = makeWorker(); if (!w) return null;
      w.jobs = 0;
      w.onmessage = ({ data }) => { const f = waiting.get(data.id); waiting.delete(data.id); w.jobs--; if (f) f.ok(data.found); };
      w.onerror = e => { e.preventDefault(); w.dead = true; for (const [id, f] of waiting) if (f.w === w) { waiting.delete(id); f.no(new Error('worker')); } };
      finders.push(w); return w;
    }
    const alive = finders.filter(w => !w.dead);
    return alive.sort((a, b) => a.jobs - b.jobs)[0] || null;
  }
  function ask(px, w, h, rtl, all) { // en un trabajador; si no hay o se cae, falla y se hace aquí
    const wk = finder(); if (!wk) return Promise.reject(new Error('worker'));
    return new Promise((ok, no) => { const id = ++ticket; waiting.set(id, { ok, no, w: wk }); wk.jobs++; wk.postMessage({ find: { id, px: px.buffer, w, h, rtl, all } }, [px.buffer]); });
  }

  /* ---------- abrir ---------- */
  // Un libro son uno o varios cómics seguidos. Cada cómic tiene sus páginas y sus correcciones; book.pages las junta todas (gather).
  const blank = o => ({ title: '', author: '', lang: 'es', rtl: false, from: 1, to: 0, comics: [], pages: [], asked: 0, notes: [], ...o });
  const comicOf = file => ({ file, key: file.name + '|' + file.size, name: cleanTitle(file.name), long: tidy(file.name), title: '', pages: [], state: 'wait' });
  const forget = pages => { for (const p of pages) for (const u of [p.url, p.thumb]) if (u) URL.revokeObjectURL(u); };

  function newBook(b) {
    if (S.job) S.job.abort();
    if (S.book) forget(S.book.pages);
    S.book = b; Object.assign(S, { cur: 0, sel: -1, tool: '', picks: [], undo: [], redo: [], step: 0 }); dropCache(); clearFiles();
  }
  const clearFiles = () => { S.files = []; $('files').replaceChildren(); $('msg').hidden = true; };

  function setPages(c, names) {
    const dir = n => n.split(/[\\/]/).slice(0, -1).pop() || '', many = new Set(names.map(dir)).size > 1, saved = c.key && store.get(EDITS, {})[c.key];
    c.saved = saved ? saved.p || {} : {};
    c.pages = names.map((n, no) => ({ name: n, comic: c, no, folder: many ? dir(n) : '', chapter: '', blob: null, state: 'wait', w: 0, h: 0, panels: [], bg: null, trim: null, review: false, thumb: '', url: '' }));
  }

  // Vuelve a juntar las páginas cuando se abre un cómic o cambia la colección, sin moverse de la que se está mirando.
  // reset: ha cambiado el orden, así que el intervalo de páginas elegido ya no vale.
  function gather(reset) {
    const b = S.book, at = page(), n = b.pages.length, many = b.comics.length > 1;
    entitle(b.comics); b.pages = b.comics.flatMap(c => c.pages);
    for (const p of b.pages) p.chapter = many ? p.comic.title : p.folder;
    if (!b.titled) b.title = many ? Book.common(b.comics.map(c => c.title)) : b.comics[0].title;
    if (!b.signed) b.author = [...new Set(b.comics.flatMap(c => (c.author || '').split(/\s*,\s*/)))].filter(Boolean).join(', ');
    if (reset) b.from = 1;
    if (reset || b.to === n) b.to = b.pages.length;
    for (const k of ['undo', 'redo']) S[k] = S[k].filter(m => b.pages.includes(m[0]));
    const i = b.pages.indexOf(at); if (i < 0) Object.assign(S, { sel: -1, tool: '', picks: [], step: 0 });
    S.cur = i < 0 ? clamp(S.cur, 0, Math.max(0, b.pages.length - 1)) : i;
    dropCache(); clearFiles(); fillForm(); drawStrip(); drawShelf();
    if (b.pages.length) show(S.cur); else { $('pic').removeAttribute('src'); $('where').textContent = ''; boxes(); }
    facts();
  }

  // Dos cómics con el mismo título se distinguen por el nombre entero del archivo y, si tampoco basta, con un número.
  function entitle(list) {
    for (const c of list) c.title = list.some(d => d !== c && d.name === c.name) ? c.long : c.name;
    list.forEach((c, i) => { const twins = list.slice(0, i).filter(d => d.title === c.title).length; if (twins) c.title += ` (${twins + 1})`; });
  }

  const tidy = file => file.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  function cleanTitle(file) {
    const t = tidy(file), cut = t.replace(/\s*[([].*$/, '').trim();
    return cut.length > 2 ? cut : t;
  }

  function readInfo(xml) {
    if (!xml) return {};
    const d = new DOMParser().parseFromString(xml, 'text/xml'), g = t => (d.getElementsByTagName(t)[0]?.textContent || '').trim();
    if (d.getElementsByTagName('parsererror').length) return {};
    const name = [g('Series'), g('Number') && '#' + g('Number')].filter(Boolean).join(' '), out = {};
    const title = name && g('Title') ? `${name}: ${g('Title')}` : name || g('Title');
    if (title) out.name = title;
    if (g('Writer') || g('Penciller')) out.author = [g('Writer'), g('Penciller')].filter(Boolean).join(', ');
    if (/^[a-z]{2}(-\w+)?$/i.test(g('LanguageISO'))) out.lang = g('LanguageISO');
    if (/righttoleft/i.test(g('Manga'))) out.rtl = true;
    return out;
  }

  // Los archivos se leen de uno en uno, para no tener varios a la vez en memoria. line: los que esperan; opening: el que se está leyendo.
  let line = [], opening = null, opener = null;

  // Con into, los cómics se añaden a ese libro. Sin él empieza uno nuevo, que sustituye al que hay en cuanto se abre el primer cómic.
  function openFiles(files, into) {
    const b = into || blank(), known = new Set(b.comics.map(c => c.key));
    const list = [...files].sort((p, q) => Archive.byPath(p.name, q.name)).map(comicOf).filter(c => !known.has(c.key) && known.add(c.key));
    if (!list.length) { if (files.length) toast(files.length > 1 ? 'Esos cómics ya están en la colección.' : 'Ese cómic ya está en la colección.'); return; }
    if (!into) { const left = [opening, ...line]; line = []; opening = null; opener?.terminate?.(); for (const c of left) if (c) close(c); }
    for (const c of list) c.book = b;
    b.comics.push(...list); b.asked += list.length; line.push(...list);
    if (into) gather();
    if (!opening) next();
  }

  // Cierra un cómic que se ha dejado de leer: lo que no llegó no se puede usar.
  function close(c) {
    c.state = 'done'; c.file = null; for (const p of c.pages) if (!p.blob) p.state = 'bad';
    if (!c.pages.some(p => p.blob)) c.book.comics = c.book.comics.filter(d => d !== c);
  }

  function next() {
    const c = opening = line.shift() || null; opener = null;
    $('openText').textContent = c ? 'Abriendo…' : S.book.sample ? 'Abrir cómics' : 'Abrir otro';
    if (!c && !S.book.comics.length) { start(); return; } // no queda ninguno: vuelve la muestra
    if (!c) { drawShelf(); facts(); return; }
    if (c.book === S.book) { drawShelf(); facts(); } else busy(0.02);
    const on = m => { if (opening === c) receive(c, m); }, w = makeWorker();
    if (!w) { Archive.open(c.file, on); return; }
    let spoke = false; opener = w;
    w.onmessage = ({ data }) => { spoke = true; on(data); };
    w.onerror = e => { e.preventDefault(); w.terminate(); if (opening !== c) return; opener = null; if (!spoke) Archive.open(c.file, on); else on({ type: 'error', message: 'El navegador se quedó sin memoria al abrir el cómic. Prueba en un ordenador.' }); };
    w.postMessage({ open: c.file });
  }

  function receive(c, m) {
    const b = c.book;
    if (m.type === 'index') {
      Object.assign(c, readInfo(m.info)); setPages(c, m.names);
      if (S.book !== b) { b.lang = c.lang || 'es'; b.rtl = !!c.rtl; newBook(b); if (S.view === 'read') setView('edit'); scrollTo({ top: 0 }); }
      gather();
    }
    if (m.type === 'page') { const p = c.pages[m.i]; p.blob = m.blob; p.state = 'ready'; if (p === page()) show(S.cur); pump(); }
    if (m.type === 'end' || m.type === 'error') {
      const got = c.pages.some(p => p.blob); close(c); opener?.terminate?.();
      if (m.type === 'error') note(c, m.message, 9000);
      else if (m.cut) note(c, 'El archivo está a medias: puede que falten las últimas páginas.', 8000);
      else if (m.bad.length) note(c, `${plural(m.bad.length, 'página está dañada', 'páginas están dañadas')} y no se ${m.bad.length === 1 ? 'incluirá' : 'incluirán'}.`, 8000);
      if (b === S.book && !got && b.comics.length) gather(); else c.pages.forEach(p => { if (p.state === 'bad') mark(b.pages.indexOf(p)); });
      next(); pump();
    }
  }
  // Con varios archivos, un aviso que desaparece no basta: queda escrito junto a la lista de cómics.
  function note(c, text, ms) {
    const b = c.book; if (b.asked < 2) { toast(text, ms); return; }
    b.notes.push({ c, text: `${c.title || c.name}: ${text}` }); toast(b.notes.map(n => n.text).join(' '), ms);
  }

  /* ---------- la colección ---------- */
  function drawShelf() {
    const b = S.book, many = b.comics.length > 1;
    $('shelf').hidden = !!b.sample; $('packing').hidden = $('comics').hidden = $('which').hidden = !many;
    $('shelfText').textContent = many ? 'Van en este orden, y el índice del libro lleva a cada cómic.' : 'Añade más cómics para juntarlos en el mismo libro, uno detrás de otro.';
    $('notes').hidden = !b.notes.length; $('notes').replaceChildren(...b.notes.map(n => { const el = document.createElement('li'); el.textContent = n.text; return el; }));
    const act = (a, ic, t, off) => `<button type="button" class="bare" data-a="${a}" aria-label="${esc(t)}" title="${esc(t)}"${off ? ' disabled' : ''}>${icon(ic)}</button>`;
    $('comics').innerHTML = many ? b.comics.map((c, i) => `<li data-i="${i}"><b>${esc(c.title)}</b><span>${c.pages.length ? plural(c.pages.length, 'página', 'páginas') : c === opening ? 'Abriendo…' : 'En espera'}</span>${act('up', 'up', 'Subir ' + c.title, !i)}${act('down', 'down', 'Bajar ' + c.title, i === b.comics.length - 1)}${act('out', 'del', 'Quitar ' + c.title)}</li>`).join('') : '';
    $('which').innerHTML = many ? b.comics.map((c, i) => `<option value="${i}"${c.pages.length ? '' : ' disabled'}>${esc(c.title)}</option>`).join('') : '';
    if (many && page()) $('which').value = b.comics.indexOf(page().comic);
  }
  $('comics').addEventListener('click', e => {
    const el = e.target.closest('button'); if (!el) return;
    const b = S.book, i = +el.closest('li').dataset.i, c = b.comics[i], a = el.dataset.a;
    if (a === 'out') {
      b.comics.splice(i, 1); b.notes = b.notes.filter(n => n.c !== c); line = line.filter(d => d !== c); forget(c.pages);
      if (opening === c) { opener?.terminate?.(); next(); }
      gather(true); $('comics').children[Math.min(i, b.comics.length - 1)]?.querySelector('[data-a=out]').focus(); return;
    }
    const to = i + (a === 'up' ? -1 : 1); b.comics.splice(i, 1); b.comics.splice(to, 0, c); gather(true);
    const row = $('comics').children[to]; (row.querySelector(`[data-a=${a}]:not(:disabled)`) || row.querySelector('[data-a]:not(:disabled)')).focus(); // el foco sigue al cómic que se mueve
  });
  $('which').addEventListener('change', e => show(S.book.pages.indexOf(S.book.comics[+e.target.value].pages[0])));

  /* ---------- análisis de páginas ---------- */
  let running = 0;
  function pump() {
    const b = S.book;
    while (b && running < 2) {
      let best = -1, dist = Infinity;
      b.pages.forEach((p, i) => { const d = i >= S.cur ? i - S.cur : (S.cur - i) * 2; if (p.state === 'ready' && d < dist) { dist = d; best = i; } });
      if (best < 0) break;
      const p = b.pages[best]; running++; p.state = 'busy';
      analyse(b, p).catch(() => { p.state = 'bad'; }).finally(() => { running--; if (S.book === b) { mark(b.pages.indexOf(p)); if (p === page()) show(S.cur); facts(); } pump(); }); // al acabar puede tener otro número
    }
    facts();
  }

  // Lienzo con la imagen a escala k.
  function paint(img, w, h, k) {
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  }

  async function analyse(b, p, all) {
    const img = await Render.decode(p.blob), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    p.w = w; p.h = h;
    const cv = paint(img, w, h, Math.min(1, Math.sqrt(12e6 / (w * h)))); Render.release(img);
    if (!p.thumb) { const t = paint(cv, w, h, Math.min(1, 190 / Math.max(w, h))); p.thumb = URL.createObjectURL(await new Promise(r => t.toBlob(r, 'image/jpeg', 0.75))); }
    const read = () => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let found;
    try { found = await ask(read(), cv.width, cv.height, b.rtl, all); } catch (_) { found = Panels.find(read(), cv.width, cv.height, b.rtl, all); }
    cv.width = cv.height = 1;
    if (all) return found;
    const best = found[0], kept = p.comic.saved[p.no];
    p.bg = best.bg; p.trim = best.trim; p.panels = best.boxes; p.review = best.review; p.state = 'done';
    if (kept) { p.panels = kept.map(([x, y, w, h]) => ({ x, y, w, h })); p.edited = true; p.review = false; }
  }

  /* ---------- pintar ---------- */
  function busy(k) { $('bar').hidden = k >= 1; $('bar').firstElementChild.style.width = k * 100 + '%'; }

  function facts() {
    const b = S.book; if (!b) return;
    const total = b.pages.length, done = b.pages.filter(p => p.state === 'done' || p.state === 'bad').length, o = options(), all = b.comics.length, open = b.comics.filter(c => c.state === 'done').length;
    const range = b.pages.slice(o.from - 1, o.to).filter(p => p.state === 'done');
    const panels = range.reduce((s, p) => s + p.panels.length, 0), screens = range.reduce((s, p) => s + Render.screens(p, o).length, 0), doubt = b.pages.filter(p => p.review).length;
    document.body.classList.toggle('sample', !!b.sample); // con la muestra, lo que toca es abrir un cómic; después, crear el libro
    $('name').textContent = (b.sample ? 'Muestra: ' : '') + b.title;
    const text = open < all && all > 1 ? `Abriendo el cómic ${open + 1} de ${all}` : done < total ? `Buscando viñetas: página ${done} de ${total}` : `${all > 1 ? all + ' cómics, ' : ''}${plural(range.length, 'página', 'páginas')}, ${plural(panels, 'viñeta', 'viñetas')}, ${plural(screens, 'pantalla', 'pantallas')}`;
    $('sum').textContent = text; busy(open < all || done < total ? Math.min(0.99, (total ? done / total : 0) * Math.min(all, open + 1) / all) : 1);
    $('doubt').hidden = !doubt; $('doubt').textContent = doubt === 1 ? 'Revisar la página dudosa' : `Revisar ${doubt} páginas dudosas`;
    const label = S.job ? 'Creando…' : O.mode === 'pdf' ? 'Crear PDF' : 'Crear EPUB';
    for (const el of [$('run'), $('dockGo'), $('sideGo')]) { el.textContent = label; el.disabled = !!S.job; }
    $('shelf').disabled = !!S.job;
  }

  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // mientras no hay miniatura
  function drawStrip() {
    $('strip').innerHTML = S.book.pages.map((p, i) => `<li${!p.no && i ? ' class="first"' : ''}><button data-i="${i}" aria-label="Página ${i + 1}"><img src="${BLANK}" alt="" loading="lazy" decoding="async"><span>${i + 1}</span><em></em></button></li>`).join('');
    S.book.pages.forEach((_, i) => mark(i));
  }
  function mark(i) {
    const el = $('strip').children[i]?.firstElementChild, p = S.book.pages[i]; if (!el) return;
    const im = el.firstElementChild; if (p.thumb && im.src !== p.thumb) im.src = p.thumb;
    el.classList.toggle('warn', p.review || p.state === 'bad'); el.lastElementChild.textContent = p.state === 'bad' ? '×' : p.state === 'done' ? p.panels.length || '–' : '…';
    if (i === S.cur) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    el.setAttribute('aria-label', `Página ${i + 1}${p.state === 'done' ? `, ${plural(p.panels.length, 'viñeta', 'viñetas')}` : ''}${p.review ? ', por revisar' : ''}`);
  }

  function show(i) {
    const b = S.book, old = S.cur; if (!b || !b.pages.length) return;
    i = clamp(i, 0, b.pages.length - 1);
    if (i !== old) { S.sel = -1; S.tool = ''; S.picks = []; S.step = 0; }
    S.cur = i; mark(old); mark(i);
    const st = $('strip'), li = st.children[i];
    if (li) { st.scrollLeft = li.offsetLeft - st.offsetLeft - (st.clientWidth - li.clientWidth) / 2; st.scrollTop = li.offsetTop - st.offsetTop - (st.clientHeight - li.clientHeight) / 2; } // tumbada en el móvil, de pie en el ordenador
    b.pages.forEach((p, k) => { if (p.url && Math.abs(k - i) > 2) { URL.revokeObjectURL(p.url); p.url = ''; } });
    const p = b.pages[i];
    if (p.blob && !p.url) p.url = URL.createObjectURL(p.blob);
    if (p.url) { if ($('pic').src !== p.url) $('pic').src = p.url; } else $('pic').removeAttribute('src');
    $('pic').alt = `Página ${i + 1}`;
    $('board').style.setProperty('--ar', p.w ? (p.w / p.h).toFixed(4) : '.65');
    if (b.comics.length > 1) $('which').value = b.comics.indexOf(p.comic);
    $('prev').disabled = i === 0; $('next').disabled = i === b.pages.length - 1;
    if (S.view === 'read') read(); else $('where').textContent = `Página ${i + 1} de ${b.pages.length}`;
    boxes(); pump();
  }

  const place = (el, b) => { el.style.left = b.x * 100 + '%'; el.style.top = b.y * 100 + '%'; el.style.width = b.w * 100 + '%'; el.style.height = b.h * 100 + '%'; };
  const HANDLES = [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1], ['n', 0.5, 0], ['s', 0.5, 1], ['w', 0, 0.5], ['e', 1, 0.5]];

  function boxes() {
    const p = page(), list = p ? p.panels : [];
    $('boxes').replaceChildren(...list.map((b, i) => {
      const el = document.createElement('div'), k = S.picks.indexOf(i);
      el.className = 'box' + (i === S.sel ? ' on' : '') + (S.tool === 'order' ? (k >= 0 ? ' done' : ' todo') : '');
      el.dataset.i = i; el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', `Viñeta ${i + 1}`); el.setAttribute('aria-pressed', i === S.sel);
      el.innerHTML = `<b>${S.tool === 'order' ? k + 1 : i + 1}</b>` + (i === S.sel ? HANDLES.map(([h, x, y]) => `<u data-h="${h}" class="${h.length < 2 ? 's' + (h === 'w' || h === 'e' ? ' v' : '') : ''}" style="left:${x * 100}%;top:${y * 100}%"></u>`).join('') : '');
      place(el, b); return el;
    }));
    route(); tools(); hint();
  }

  // Flechas del orden de lectura. Cada una cruza solo el paso de una viñeta a la siguiente, para no tapar dibujos ni diálogos.
  function route() {
    const p = page(), svg = $('route'), w = $('board').clientWidth, h = $('board').clientHeight;
    if (!p || p.panels.length < 2 || S.tool === 'order' || !w) { svg.innerHTML = ''; return; }
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = p.panels.slice(1).map((to, i) => {
      const from = p.panels[i], x0 = (from.x + from.w / 2) * w, y0 = (from.y + from.h / 2) * h, x1 = (to.x + to.w / 2) * w, y1 = (to.y + to.h / 2) * h, dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
      const edge = b => Math.min(b.w * w / 2 / Math.abs(dx || 1e-9), b.h * h / 2 / Math.abs(dy || 1e-9)) * d; // del centro al borde, en la dirección de la flecha
      const tail = 14, a = Math.max(17, Math.min(edge(from), d - edge(to)) - tail), z = Math.min(d - 17, Math.max(edge(from), d - edge(to)) + tail), len = z - a;
      if (len < 12) return '';
      const arrow = `M0 0H${len.toFixed(1)}M${(len - 7).toFixed(1)} -6L${len.toFixed(1)} 0L${(len - 7).toFixed(1)} 6`;
      return `<g transform="translate(${(x0 + dx / d * a).toFixed(1)} ${(y0 + dy / d * a).toFixed(1)}) rotate(${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(1)})"><path d="${arrow}" stroke="#fff" stroke-width="6"/><path d="${arrow}" stroke="#e3173e" stroke-width="2.5"/></g>`;
    }).join('');
  }

  // [id, icono, nombre en el móvil, nombre en el ordenador]. Se ven las de la página o, con una viñeta elegida, las de la viñeta.
  const OF_PAGE = [['add', 'add', 'Añadir', 'Añadir una viñeta'], ['order', 'order', 'Ordenar', 'Cambiar el orden'], ['find', 'find', 'Detectar', 'Detectar de otra forma'], ['whole', 'page', 'Sin viñetas', 'Quitar las viñetas']];
  const OF_PANEL = [['cols', 'cols', 'Columnas', 'Partir en dos columnas'], ['rows', 'rows', 'Filas', 'Partir en dos filas'], ['join', 'join', 'Unir', 'Unir con la siguiente'], ['del', 'del', 'Borrar', 'Borrar la viñeta']];
  const PAST = [['undo', 'undo', 'Deshacer'], ['redo', 'redo', 'Rehacer']];
  const TOOL = {};
  $('tools').innerHTML = [...OF_PAGE, ...OF_PANEL].map(([id, ic, t, long]) => `<button type="button" data-t="${id}">${icon(ic)}<span class="short">${t}</span><span class="long">${long}</span></button>`).join('');
  $('past').innerHTML = PAST.map(([id, ic, t]) => `<button type="button" class="bare" data-t="${id}" aria-label="${t}" title="${t}">${icon(ic)}</button>`).join('');
  for (const el of document.querySelectorAll('[data-t]')) TOOL[el.dataset.t] = el;

  function tools() {
    const p = page(), n = p ? p.panels.length : 0, read_ = S.view === 'read', busy_ = !p || p.state !== 'done';
    for (const [id] of OF_PAGE) TOOL[id].hidden = S.sel >= 0;
    for (const [id] of OF_PANEL) TOOL[id].hidden = S.sel < 0;
    for (const id in TOOL) TOOL[id].disabled = busy_ || (id === 'join' && S.sel === n - 1) || (id === 'order' && n < 2) || (id === 'whole' && !n) || (id === 'undo' && !S.undo.length) || (id === 'redo' && !S.redo.length);
    for (const id of ['add', 'order']) TOOL[id].setAttribute('aria-pressed', S.tool === id);
    $('tools').hidden = $('past').hidden = read_; $('board').classList.toggle('draw', S.tool === 'add');
  }

  function hint() {
    const p = page(); let t = 'Toca una viñeta para moverla, partirla o borrarla.';
    if (S.view === 'read') t = O.mode === 'zoom' ? 'En el Kindle, entras con doble toque y pasas de viñeta deslizando.' : 'Toca a la derecha para avanzar y a la izquierda para volver.';
    else if (!p || p.state === 'wait' || p.state === 'ready' || p.state === 'busy') t = 'Buscando las viñetas de esta página…';
    else if (p.state === 'bad') t = 'Esta página no se puede leer y no se incluirá.';
    else if (S.tool === 'add') t = 'Arrastra sobre la página para dibujar la viñeta.';
    else if (S.tool === 'order') t = `Toca las viñetas en el orden en que se leen: faltan ${p.panels.length - S.picks.length}.`;
    else if (S.sel >= 0) t = `Viñeta ${S.sel + 1}: muévela o estírala. Tócala otra vez para soltarla.`;
    else if (p.review) t = 'Revisa esta página: la detección no es segura.';
    else if (!p.panels.length) t = 'Se mostrará entera. Añade viñetas si quieres guiarla.';
    tell(t);
  }
  // La misma indicación, junto a las herramientas en el ordenador y en la barra de abajo en el móvil.
  function tell(t) { $('hint').textContent = $('dockText').textContent = t; }

  /* ---------- correcciones ---------- */
  // Se guardan por cómic y por su número de página en él: valen igual si se abre solo o dentro de una colección.
  function setPanels(p, list) {
    const { key, saved } = p.comic; p.panels = list; p.edited = true; p.review = false;
    if (key) {
      saved[p.no] = list.map(b => [b.x, b.y, b.w, b.h].map(v => +v.toFixed(4)));
      const all = store.get(EDITS, {}); all[key] = { t: Date.now(), p: saved };
      for (const k of Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(60)) delete all[k];
      store.set(EDITS, all);
    }
  }
  function commit(list, sel = -1) {
    const p = page(); S.undo.push([p, p.panels, list]); S.redo = [];
    setPanels(p, list); S.sel = sel; S.step = 0; dropCache(); mark(S.cur); boxes(); facts();
  }
  function travel(from, to, back) {
    const m = from.pop(); if (!m) return; to.push(m);
    if (m[0] !== page()) show(S.book.pages.indexOf(m[0]));
    setPanels(m[0], back ? m[1] : m[2]); S.sel = -1; S.step = 0; dropCache(); mark(S.cur); boxes(); facts();
  }
  const isSpread = p => p.w > p.h * 1.1;

  const ACTS = {
    add() { S.tool = S.tool === 'add' ? '' : 'add'; S.sel = -1; boxes(); },
    del() { commit(page().panels.filter((_, i) => i !== S.sel)); },
    cols() { cut(b => [{ ...b, w: b.w / 2 }, { ...b, x: b.x + b.w / 2, w: b.w / 2 }], S.book.rtl); },
    rows() { cut(b => [{ ...b, h: b.h / 2 }, { ...b, y: b.y + b.h / 2, h: b.h / 2 }]); },
    join() { const l = [...page().panels], a = l[S.sel], b = l[S.sel + 1], x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); l.splice(S.sel, 2, { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }); commit(l, S.sel); },
    order() { S.tool = S.tool === 'order' ? '' : 'order'; S.picks = []; S.sel = -1; boxes(); },
    whole() { commit([]); },
    undo() { travel(S.undo, S.redo, true); },
    redo() { travel(S.redo, S.undo, false); },
    async find() {
      const p = page();
      if (!p.variants) { tell('Probando otras formas de detectar…'); p.variants = (await analyse(S.book, p, true)).map(v => v.boxes); p.variant = 0; }
      if (p !== page()) return;
      p.variant = (p.variant + 1) % p.variants.length;
      if (p.variants.length < 2) { commit(p.variants[0]); toast('No hay otra detección para esta página. Ajústala a mano.'); return; }
      commit(p.variants[p.variant]); toast(`Detección ${p.variant + 1} de ${p.variants.length}`);
    },
  };
  function cut(f, flip) { const l = [...page().panels], parts = f(l[S.sel]); l.splice(S.sel, 1, ...(flip ? parts.reverse() : parts)); commit(l, S.sel); }
  for (const bar of [$('tools'), $('past')]) bar.addEventListener('click', e => { const t = e.target.closest('button')?.dataset.t; if (t) ACTS[t](); });

  // Una viñeta nueva entra detrás de la que la precede en el orden natural.
  function insert(b) {
    const p = page(), list = [...p.panels], auto = Panels.order([...list, b], S.book.rtl, isSpread(p)), k = auto.indexOf(b), before = k > 0 ? list.indexOf(auto[k - 1]) + 1 : 0;
    list.splice(before, 0, b); S.tool = ''; commit(list, before);
  }

  /* ---------- arrastrar sobre la página ---------- */
  let drag = null;
  const spot = e => { const r = $('board').getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  function snap(v, axis, skip) {
    let best = v, d = 0.012;
    const lines = [0, 1]; page().panels.forEach((b, i) => { if (i !== skip) lines.push(axis ? b.y : b.x, axis ? b.y + b.h : b.x + b.w); });
    for (const l of lines) if (Math.abs(l - v) < d) { d = Math.abs(l - v); best = l; }
    return clamp(best, 0, 1);
  }
  $('board').addEventListener('pointerdown', e => {
    const p = page(); if (!p || p.state !== 'done' || e.button > 0) return;
    const [x, y] = spot(e), h = e.target.closest('[data-h]'), el = e.target.closest('.box');
    if (S.tool === 'add') { drag = { kind: 'new', x, y, b: { x, y, w: 0, h: 0 } }; $('board').setPointerCapture(e.pointerId); e.preventDefault(); return; }
    if (!el || el === $('draft')) { if (S.sel >= 0) { S.sel = -1; boxes(); } return; }
    const i = +el.dataset.i;
    if (S.tool === 'order') { pick(i); return; }
    if (i !== S.sel) { S.sel = i; boxes(); return; }
    drag = { kind: h ? h.dataset.h : 'move', x, y, o: { ...p.panels[i] }, b: { ...p.panels[i] }, el, i };
    $('board').setPointerCapture(e.pointerId); e.preventDefault();
  });
  $('board').addEventListener('pointermove', e => {
    if (!drag) return;
    const [x, y] = spot(e), { o, b, kind, i } = drag, min = 0.03;
    if (kind === 'new') { const u = snap(clamp(x, 0, 1), 0), v = snap(clamp(y, 0, 1), 1), a = snap(drag.x, 0), c = snap(drag.y, 1); Object.assign(b, { x: Math.min(a, u), y: Math.min(c, v), w: Math.abs(u - a), h: Math.abs(v - c) }); $('draft').hidden = false; place($('draft'), b); return; }
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx * $('board').clientWidth, dy * $('board').clientHeight) < 4) return; // el temblor del dedo no es arrastrar
    let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
    if (kind === 'move') { x0 = clamp(o.x + dx, 0, 1 - o.w); y0 = clamp(o.y + dy, 0, 1 - o.h); x1 = x0 + o.w; y1 = y0 + o.h; }
    else {
      if (kind.includes('w')) x0 = Math.min(x1 - min, snap(x0 + dx, 0, i));
      if (kind.includes('e')) x1 = Math.max(x0 + min, snap(x1 + dx, 0, i));
      if (kind.includes('n')) y0 = Math.min(y1 - min, snap(y0 + dy, 1, i));
      if (kind.includes('s')) y1 = Math.max(y0 + min, snap(y1 + dy, 1, i));
    }
    Object.assign(b, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); drag.moved = true; place(drag.el, b); $('route').innerHTML = '';
  });
  const drop = cancel => {
    const d = drag; drag = null; $('draft').hidden = true; if (!d) return;
    if (cancel) { boxes(); return; }
    if (d.kind === 'new') { insert(d.b.w > 0.04 && d.b.h > 0.03 ? d.b : { x: clamp(d.x - 0.2, 0, 0.6), y: clamp(d.y - 0.12, 0, 0.76), w: 0.4, h: 0.24 }); return; }
    if (d.moved) { const l = [...page().panels]; l[d.i] = d.b; commit(l, d.i); } else if (d.kind === 'move') { S.sel = -1; boxes(); }
  };
  $('board').addEventListener('pointerup', () => drop());
  $('board').addEventListener('pointercancel', () => drop(true));

  function pick(i) {
    const p = page(), k = S.picks.indexOf(i);
    if (k >= 0) S.picks.splice(k, 1); else S.picks.push(i);
    if (S.picks.length === p.panels.length) { const l = S.picks.map(n => p.panels[n]); S.tool = ''; S.picks = []; commit(l); toast('Orden guardado'); } else boxes();
  }
  $('boxes').addEventListener('keydown', e => {
    const el = e.target.closest('.box'); if (!el) return;
    const i = +el.dataset.i, refocus = () => $('boxes').children[S.sel]?.focus();
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (S.tool === 'order') pick(i); else { S.sel = S.sel === i ? -1 : i; boxes(); refocus(); } return; }
    if (i !== S.sel) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); ACTS.del(); return; }
    const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!m) return;
    e.preventDefault(); e.stopPropagation();
    const l = [...page().panels], b = { ...l[i] }, s = 0.006;
    if (e.shiftKey) { b.w = clamp(b.w + m[0] * s, 0.03, 1 - b.x); b.h = clamp(b.h + m[1] * s, 0.03, 1 - b.y); } else { b.x = clamp(b.x + m[0] * s, 0, 1 - b.w); b.y = clamp(b.y + m[1] * s, 0, 1 - b.h); }
    l[i] = b; commit(l, i); refocus();
  });

  /* ---------- probar la lectura ---------- */
  let cache = [], token = 0;
  function dropCache() { cache.forEach(c => c.then(v => Render.release(v && v.img)).catch(() => {})); cache = []; }
  function views(i) { // página descodificada y sus pantallas, con las dos últimas a mano
    const p = S.book.pages[i]; if (!p || p.state !== 'done') return null;
    let c = cache.find(q => q.i === i);
    if (!c) {
      c = Render.decode(p.blob).then(img => ({ img, list: Render.settle(img, p, Render.screens(p, options())) }));
      c.i = i; cache.push(c);
      while (cache.length > 3) { const k = cache.findIndex(q => q.i !== S.cur && q !== c); cache.splice(k, 1)[0].then(v => Render.release(v.img)).catch(() => {}); }
    }
    return c;
  }
  async function read() {
    const t = ++token, p = page(), b = S.book, o = options(0.5), cv = $('screen');
    if (cv.width !== o.W || cv.height !== o.H) { cv.width = o.W; cv.height = o.H; cv.style.aspectRatio = o.W + '/' + o.H; }
    $('back').disabled = S.cur === 0 && S.step === 0;
    if (p.state !== 'done') { $('where').textContent = `Página ${S.cur + 1} de ${b.pages.length}`; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, o.W, o.H); return; }
    let v; try { v = await views(S.cur); } catch (_) { return; }
    if (t !== token || S.view !== 'read') return;
    if (S.step < 0) S.step = v.list.length - 1;
    S.step = clamp(S.step, 0, v.list.length - 1);
    const s = v.list[S.step]; Render.draw(cv.getContext('2d'), v.img, p, s, o);
    $('back').disabled = S.cur === 0 && S.step === 0; $('fwd').disabled = S.cur === b.pages.length - 1 && S.step === v.list.length - 1;
    $('where').textContent = `Página ${S.cur + 1}, ${s.kind === 'page' ? 'entera' : `viñeta ${s.n} de ${p.panels.length}${s.of ? `, parte ${s.part}` : ''}`}`;
    if (S.cur + 1 < b.pages.length) views(S.cur + 1);
  }
  async function turn(d) {
    const v = await views(S.cur), n = v ? v.list.length : 1;
    if (S.step + d >= 0 && S.step + d < n) { S.step += d; read(); return; }
    if (S.cur + d < 0 || S.cur + d >= S.book.pages.length) return;
    show(S.cur + d); if (d < 0) { S.step = -1; read(); }
  }
  $('screen').addEventListener('click', e => { const r = $('screen').getBoundingClientRect(), left = (e.clientX - r.left) / r.width < 0.3; turn((left ? -1 : 1) * (S.book.rtl ? -1 : 1)); });
  $('back').onclick = () => turn(-1); $('fwd').onclick = () => turn(1);

  function setView(v) {
    S.view = v; S.tool = ''; S.sel = -1;
    $('tabEdit').setAttribute('aria-selected', v === 'edit'); $('tabRead').setAttribute('aria-selected', v === 'read');
    $('board').hidden = v !== 'edit'; $('reader').hidden = v !== 'read'; S.step = 0; show(S.cur);
  }
  $('tabEdit').onclick = () => setView('edit'); $('tabRead').onclick = () => setView('read');
  $('doubt').onclick = () => { // salta a la siguiente página dudosa y, al llegar al final, vuelve a la primera
    const n = S.book.pages.length; let i = 1; while (i < n && !S.book.pages[(S.cur + i) % n].review) i++;
    if (S.view === 'read') setView('edit'); show((S.cur + i) % n);
  };
  $('prev').onclick = () => show(S.cur - 1); $('next').onclick = () => show(S.cur + 1);
  $('strip').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { if (S.cur !== +b.dataset.i) S.step = 0; show(+b.dataset.i); } });
  document.addEventListener('keydown', e => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); ACTS[e.shiftKey ? 'redo' : 'undo'](); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && (S.tool || S.sel >= 0)) { S.tool = ''; S.picks = []; S.sel = -1; boxes(); }
    if (e.key === 'ArrowRight') { if (S.view === 'read') turn(1); else show(S.cur + 1); }
    if (e.key === 'ArrowLeft') { if (S.view === 'read') turn(-1); else show(S.cur - 1); }
  });
  new ResizeObserver(() => route()).observe($('board'));

  /* ---------- ajustes ---------- */
  $('device').innerHTML = Render.DEVICES.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
  const KEPT = ['device', 'wide', 'limit', 'pack', 'quality', 'ground'], TICKS = ['overview', 'trim'];
  function fillForm() {
    for (const k of KEPT) { $(k).value = O[k]; if ($(k).selectedIndex < 0) { $(k).selectedIndex = 0; O[k] = $(k).value; } }
    for (const k of TICKS) $(k).checked = O[k];
    for (const r of $('modes').querySelectorAll('input')) r.checked = r.value === O.mode;
    const b = S.book; $('title').value = b.title; $('author').value = b.author; $('rtl').value = b.rtl ? '1' : '0';
    $('from').max = $('to').max = b.pages.length; $('from').value = b.from; $('to').value = b.to;
  }
  $('form').addEventListener('input', e => {
    const el = e.target, b = S.book; if (!b) return;
    if (KEPT.includes(el.id)) O[el.id] = el.value;
    if (TICKS.includes(el.id)) O[el.id] = el.checked;
    if (el.name === 'mode') O.mode = el.value;
    if (el.id === 'title') { b.title = el.value; b.titled = true; } if (el.id === 'author') { b.author = el.value; b.signed = true; }
    if (el.id === 'rtl') { b.rtl = el.value === '1'; for (const p of b.pages) if (!p.edited) p.panels = Panels.order(p.panels, b.rtl, isSpread(p)); }
    store.set(OPTS, O); dropCache(); S.step = 0;
    if (S.view === 'read') read(); boxes(); facts();
  });
  for (const id of ['from', 'to']) $(id).addEventListener('change', () => {
    const b = S.book, n = b.pages.length; let f = clamp(Math.round(+$('from').value) || 1, 1, n), t = clamp(Math.round(+$('to').value) || n, 1, n);
    if (f > t) [f, t] = [t, f];
    b.from = f; b.to = t; $('from').value = f; $('to').value = t; facts();
  });

  /* ---------- crear y guardar ---------- */
  const settled = b => new Promise((ok, no) => { const go = () => { if (S.book !== b) return no(new DOMException('', 'AbortError')); if (b.comics.every(c => c.state === 'done') && b.pages.slice(b.from - 1, b.to).every(p => p.state === 'done' || p.state === 'bad')) return ok(); setTimeout(go, 150); }; go(); });
  async function create() {
    const b = S.book; if (!b || S.job) return;
    const job = S.job = new AbortController(), bar = $('work').querySelector('.bar i');
    $('work').hidden = false; $('msg').hidden = true; $('files').replaceChildren(); S.files = []; bar.style.width = '0'; facts();
    $('work').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    try {
      $('workText').textContent = 'Terminando de buscar viñetas…';
      await settled(b); if (job.signal.aborted) throw new DOMException('', 'AbortError');
      if (!b.title.trim()) { b.title = 'Cómic'; $('title').value = b.title; }
      const out = await Book.build(b, options(), t => { bar.style.width = t.done / t.total * 100 + '%'; $('workText').textContent = t.done < t.total ? `Página ${t.done} de ${t.total} (${mb(t.bytes)})` : 'Cerrando el archivo…'; }, job.signal);
      S.files = out.files; $('work').hidden = true; listFiles(); // antes de listar: al ocultarse movería la lista fuera de la vista
      if (out.skipped.length) say(`No se pudieron leer estas páginas y no van en el archivo: ${out.skipped.join(', ')}.`);
    } catch (e) {
      if (e.name !== 'AbortError') say('No se pudo crear el archivo: ' + (e.message || e) + '. Prueba con menos páginas o con menos calidad.');
    } finally { S.job = null; $('work').hidden = true; facts(); }
  }
  const say = t => { $('msg').textContent = t; $('msg').hidden = false; };
  const inside = f => (S.book.comics.length < 2 ? '' : f.comics.length > 3 ? `${f.comics.length} cómics, de ${f.comics[0].title} a ${f.comics.at(-1).title}. ` : new Intl.ListFormat('es').format(f.comics.map(c => c.title)) + '. ');
  function listFiles() {
    const all = S.files, many = all.length > 1, row = (name, text, label, list, main) => {
      const d = document.createElement('div'), n = document.createElement('b'), s = document.createElement('span'), g = document.createElement('button');
      n.textContent = name; s.textContent = text; g.type = 'button'; g.textContent = label; if (main) g.className = 'main'; g.onclick = () => save(list, g);
      d.append(n, s, g); return d;
    };
    const rows = all.map(f => row(f.name, `${inside(f)}${plural(f.screens, 'pantalla', 'pantallas')} (${mb(f.blob.size)})`, 'Guardar', [f], !many));
    if (many) rows.unshift(row(`${all.length} archivos`, `${mb(all.reduce((s, f) => s + f.blob.size, 0))} en total`, 'Guardar todos', all, true));
    $('files').replaceChildren(...rows); $('files').scrollIntoView({ block: many ? 'start' : 'center' });
  }

  // En el móvil, el menú de compartir lleva los archivos directos a la app Kindle o a Archivos; en el ordenador, descarga normal.
  const touch = matchMedia('(pointer: coarse)').matches;
  async function save(list, btn) {
    const files = list.map(f => new File([f.blob], f.name, { type: f.blob.type })), again = () => { btn.textContent = 'Guardar otra vez'; };
    if (touch && navigator.canShare?.({ files })) {
      try { await navigator.share({ files }); again(); return; } catch (e) {
        if (e.name === 'AbortError') return; // cerró el menú sin elegir nada
      }
    }
    btn.disabled = true;
    for (const [i, f] of files.entries()) {
      if (i) await new Promise(r => setTimeout(r, 700)); // seguidas pero no a la vez: Safari se queda solo con la última
      const a = document.createElement('a'), u = URL.createObjectURL(f);
      a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    }
    btn.disabled = false; again();
  }
  $('form').addEventListener('submit', e => { e.preventDefault(); create(); });
  $('dockGo').onclick = $('sideGo').onclick = create; $('stop').onclick = () => S.job?.abort();

  /* ---------- avisos, soltar archivos y arranque ---------- */
  let toastId = 0;
  function toast(t, ms = 3500) { clearTimeout(toastId); $('toast').textContent = t; $('toast').hidden = false; toastId = setTimeout(() => { $('toast').hidden = true; }, ms); }
  // La lista se copia antes de vaciar el campo: vaciarlo permite volver a elegir el mismo archivo.
  $('file').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; openFiles(l); });
  $('more').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; openFiles(l, S.book); });
  let depth = 0;
  const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', e => { if (hasFile(e)) { e.preventDefault(); depth++; $('drop').hidden = false; } });
  addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
  addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) $('drop').hidden = true; });
  addEventListener('drop', e => { if (!hasFile(e)) return; e.preventDefault(); depth = 0; $('drop').hidden = true; openFiles(e.dataTransfer.files); });

  async function start() {
    const c = { key: '', name: Sample.title, long: Sample.title, title: Sample.title, pages: [], state: 'done' }, b = blank({ title: Sample.title, sample: true, comics: [c] });
    newBook(b); fillForm(); $('openText').textContent = 'Abrir cómics';
    const pages = await Sample.load();
    if (S.book !== b) return; // ya se abrió otro
    setPages(c, pages.map(p => p.name)); pages.forEach((p, i) => { c.pages[i].blob = p.blob; c.pages[i].state = 'ready'; }); gather();
  }
  start();

  // Copia para usarla sin conexión (sw.js). Sin ella la página funciona igual.
  navigator.serviceWorker?.register('sw.js').catch(() => {});
}
