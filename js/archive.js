/* Abre CBR (RAR) y CBZ (ZIP) y entrega las páginas.
 *
 * Archive.open(file, send) avisa con:
 *   { type: 'index', names, info }      nombres de las páginas en orden y ComicInfo.xml si lo hay
 *   { type: 'page', i, blob }           una página lista (pueden llegar desordenadas)
 *   { type: 'end', bad, cut }           fin: nombres de las páginas dañadas y si el archivo estaba a medias
 *   { type: 'error', message }          no se pudo abrir
 *
 * El RAR se lee a trozos desde el propio archivo: un cómic de 300 MB no ocupa 300 MB de memoria.
 */
(function (root) {
  'use strict';

  const IMAGE = /\.(jpe?g|jpe|jfif|png|webp|gif|bmp|avif|jxl)$/i;
  const MIME = { png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', jxl: 'image/jxl' };
  const mime = name => MIME[name.split('.').pop().toLowerCase()] || 'image/jpeg';
  const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

  function isPage(name) {
    const parts = name.split(/[\\/]/);
    return IMAGE.test(name) && !parts.some(p => p === '__MACOSX' || p.startsWith('.'));
  }

  // Orden natural por carpetas y nombre: 2.jpg antes que 10.jpg.
  function byPath(a, b) {
    const p = a.split(/[\\/]/), q = b.split(/[\\/]/);
    for (let i = 0; i < Math.min(p.length, q.length); i++) {
      const last = (i === p.length - 1) - (i === q.length - 1);
      if (last) return -last; // primero lo que está suelto en la carpeta
      const c = collator.compare(p[i], q[i]);
      if (c) return c;
    }
    return 0;
  }

  class Oops extends Error {}

  async function open(file, send) {
    try {
      const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const starts = (...b) => b.every((v, i) => head[i] === v);
      if (starts(0x52, 0x61, 0x72, 0x21)) await openRar(file, send);
      else if (starts(0x50, 0x4b)) await openZip(file, send); // muchos .cbr son en realidad ZIP
      else if (starts(0x37, 0x7a, 0xbc, 0xaf)) throw new Oops('Es un CB7 (7-Zip). Conviértelo a CBZ o CBR y vuelve a probar.');
      else if (starts(0x25, 0x50, 0x44, 0x46)) throw new Oops('Es un PDF, no un CBR. Puedes enviarlo al Kindle tal cual.');
      else throw new Oops('No parece un CBR ni un CBZ. Puede estar dañado o a medio descargar.');
    } catch (e) {
      send({ type: 'error', message: e instanceof Oops ? e.message : explain(e) });
    }
  }

  function explain(e) {
    switch (e && e.reason) {
      case 'ERAR_MISSING_PASSWORD': case 'ERAR_BAD_PASSWORD': return 'El archivo tiene contraseña. Quítasela con tu programa de compresión y vuelve a abrirlo.';
      case 'ERAR_BAD_DATA': case 'ERAR_BAD_ARCHIVE': case 'ERAR_UNKNOWN_FORMAT': case 'ERAR_EREAD': return 'El archivo está dañado o incompleto. Prueba a descargarlo otra vez.';
      case 'ERAR_NO_MEMORY': return 'No hay memoria suficiente para abrirlo aquí. Prueba en un ordenador.';
    }
    return 'No se pudo abrir el archivo (' + (e && e.message || e) + ').';
  }

  function announce(names, info, send) {
    const pages = names.filter(isPage).sort(byPath);
    if (!pages.length) throw new Oops('El archivo se abre, pero no contiene imágenes.');
    send({ type: 'index', names: pages, info });
    return new Map(pages.map((n, i) => [n, i]));
  }

  /* ---------- RAR ---------- */

  let library = null;
  function loadUnrar() {
    if (!library) library = (async () => {
      if (!root.UnrarLib) {
        if (typeof importScripts === 'function') importScripts('vendor-unrar.js');
        else await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/vendor-unrar.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
      }
      const unrar = await root.UnrarLib.load();
      return { unrar, Extractor: root.UnrarLib.Extractor };
    })();
    return library;
  }

  // Sistema de archivos mínimo para UnRAR: lee del File por bloques y guarda en memoria solo lo que se está extrayendo.
  function makeReader({ unrar, Extractor }, file, readSync) {
    const BLOCK = 4 << 20, IN = 1;
    let pos = 0, at = 0, buf = new Uint8Array(0), out = null, next = IN;
    class Reader extends Extractor {
      constructor() { super(unrar); this._filePath = 'comic.rar'; }
      open(name) { return name === 'comic.rar' ? IN : 0; }
      create() { out = { fd: ++next, chunks: [] }; return out.fd; }
      closeFile(fd) { if (fd === IN) pos = 0; }
      read(fd, ptr, size) {
        if (fd !== IN) return -1;
        const n = Math.max(0, Math.min(size, file.size - pos));
        for (let done = 0; done < n;) {
          if (pos < at || pos >= at + buf.length) { at = pos; buf = readSync(pos, Math.min(file.size, pos + Math.max(BLOCK, 0))); }
          const k = Math.min(n - done, at + buf.length - pos);
          unrar.HEAPU8.set(buf.subarray(pos - at, pos - at + k), ptr + done);
          pos += k; done += k;
        }
        return n;
      }
      write(fd, ptr, size) {
        if (!out || fd !== out.fd) return false;
        out.chunks.push(unrar.HEAPU8.slice(ptr, ptr + size));
        return true;
      }
      tell(fd) { return fd === IN ? pos : -1; }
      seek(fd, p, method) {
        if (fd !== IN) return false;
        const to = method === 'SET' ? p : method === 'CUR' ? pos + p : file.size - p;
        if (to < 0 || to > file.size) return false;
        pos = to; return true;
      }
      take() { const c = out ? out.chunks : []; out = null; return c; }
    }
    const reader = new Reader();
    unrar.extractor = reader;
    return reader;
  }

  async function openRar(file, send) {
    const lib = await loadUnrar();
    let readSync;
    if (typeof FileReaderSync === 'function') { const r = new FileReaderSync(); readSync = (a, b) => new Uint8Array(r.readAsArrayBuffer(file.slice(a, b))); }
    else { const all = new Uint8Array(await file.arrayBuffer()); readSync = (a, b) => all.subarray(a, b); }
    const rar = makeReader(lib, file, readSync);

    const list = rar.getFileList(), names = [];
    if (list.arcHeader.flags.volume) throw new Oops('El CBR está partido en varios volúmenes. Únelos en uno solo antes de abrirlo.');
    let xml = null, locked = false, cut = false;
    try {
      for (const h of list.fileHeaders) {
        if (h.flags.directory) continue;
        if (h.flags.encrypted) locked = true;
        names.push(h.name);
        if (/(^|[\\/])comicinfo\.xml$/i.test(h.name)) xml = h.name;
      }
    } catch (e) { // descarga a medias: se aprovecha lo que haya llegado
      if (!names.some(isPage)) throw e;
      cut = true;
    }
    if (locked) throw { reason: 'ERAR_MISSING_PASSWORD' };
    let info = null;
    if (xml) try { for (const f of rar.extract({ files: h => h.name === xml }).files) if (f) info = await new Blob(rar.take()).text(); } catch (e) { info = null; }

    const index = announce(names, info, send), pending = new Set(index.keys()), bad = [];
    while (pending.size) {
      try {
        for (const f of rar.extract({ files: h => !h.flags.directory && pending.has(h.name) }).files) {
          const name = f.fileHeader.name;
          send({ type: 'page', i: index.get(name), blob: new Blob(rar.take(), { type: mime(name) }) });
          pending.delete(name);
        }
        break;
      } catch (e) { // una página dañada no impide leer las demás
        rar.take();
        if (!e || !pending.has(e.file)) { bad.push(...pending); break; }
        bad.push(e.file); pending.delete(e.file);
      }
    }
    if (bad.length === index.size) throw { reason: 'ERAR_BAD_DATA' };
    send({ type: 'end', bad, cut });
  }

  /* ---------- ZIP ---------- */

  async function openZip(file, send) {
    const bytes = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
    const from = Math.max(0, file.size - 65557), tail = await bytes(from, file.size);
    let e = tail.byteLength - 22;
    while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Oops('El CBZ está incompleto. Prueba a descargarlo otra vez.');
    const size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
    if (start === 0xffffffff) throw new Oops('El CBZ ocupa más de 4 GB. Pártelo en tomos.');
    const dir = await bytes(start, start + size), entries = new Map();
    const utf8 = new TextDecoder('utf-8', { fatal: true }), latin = new TextDecoder('windows-1252');
    for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
      const n = dir.getUint16(p + 28, true), raw = new Uint8Array(dir.buffer, p + 46, n);
      let name; try { name = utf8.decode(raw); } catch (_) { name = latin.decode(raw); }
      entries.set(name, { flags: dir.getUint16(p + 8, true), method: dir.getUint16(p + 10, true), packed: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) });
      p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    }
    const read = async (name, type) => {
      const z = entries.get(name);
      if (z.flags & 1) throw { reason: 'ERAR_MISSING_PASSWORD' };
      const h = await bytes(z.at, z.at + 30), a = z.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const body = file.slice(a, a + z.packed, type);
      if (z.method === 0) return body;
      if (z.method !== 8) throw new Oops('El CBZ usa un método de compresión que el navegador no sabe leer.');
      const out = await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      return out.slice(0, out.size, type);
    };
    const xml = [...entries.keys()].find(n => /(^|[\\/])comicinfo\.xml$/i.test(n));
    let info = null;
    if (xml) try { info = await (await read(xml, 'text/xml')).text(); } catch (_) { info = null; }
    const index = announce([...entries.keys()], info, send), bad = [];
    for (const [name, i] of index) {
      try { send({ type: 'page', i, blob: await read(name, mime(name)) }); }
      catch (err) { if (err instanceof Oops || err.reason) throw err; bad.push(name); }
    }
    send({ type: 'end', bad, cut: false });
  }

  root.Archive = { open, isPage, byPath };
})(typeof self !== 'undefined' ? self : globalThis);
