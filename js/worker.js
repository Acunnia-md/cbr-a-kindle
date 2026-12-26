/* Trabajo pesado fuera del hilo de la interfaz: abrir el archivo y buscar viñetas. */
importScripts('panels.js', 'archive.js');

self.onmessage = async ({ data }) => {
  if (data.open) await Archive.open(data.open, m => postMessage(m));
  if (data.find) {
    const { id, px, w, h, rtl, all } = data.find;
    postMessage({ id, found: Panels.find(new Uint8ClampedArray(px), w, h, rtl, all) });
  }
};
