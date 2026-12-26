/* Copia de la página para usarla sin conexión. Con conexión manda siempre la red, así que nunca se queda en una versión vieja.
 * Si añades un archivo a la web, añádelo también aquí (tests/site.test.js lo comprueba). */
const CACHE = 'cbr-a-kindle';
const FILES = [
  './', 'css/app.css', 'manifest.webmanifest',
  'js/panels.js', 'js/archive.js', 'js/render.js', 'js/book.js', 'js/sample.js', 'js/app.js', 'js/worker.js', 'js/vendor-unrar.js',
  'fonts/figtree-latin-400-normal.woff2', 'fonts/figtree-latin-600-normal.woff2', 'fonts/figtree-latin-800-normal.woff2', 'fonts/londrina-solid-latin-900-normal.woff2',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const fresh = await fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (fresh.ok) { const copy = fresh.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(request.url, copy))); }
      return fresh;
    } catch (_) {
      return (await caches.match(request.url, { ignoreSearch: true })) || (request.mode === 'navigate' && await caches.match('./')) || Response.error();
    }
  })());
});
