# CBR a Kindle guiado

Página web que convierte cómics CBR y CBZ en EPUB o PDF para Kindle, con lectura viñeta a viñeta. Todo ocurre en el dispositivo de quien la usa. No hay compilación: lo que está en `main` es lo que se publica en https://acunnia-md.github.io/cbr-a-kindle/.

## Cómo viaja un cómic

`js/archive.js` abre el RAR o el ZIP → `js/panels.js` encuentra las viñetas y su orden → `js/app.js` deja corregirlas → `js/render.js` decide qué se ve en cada pantalla → `js/book.js` escribe el libro.

- El simulador y el libro dibujan los dos con `render.js`: lo que se prueba en pantalla es lo que se exporta. Un cambio en lo que se ve va ahí, y vale para ambos.
- Los scripts se cargan con `<script>` y cada uno publica un objeto global (`Panels`, `Archive`, `Render`, `Book`, `Sample`). `worker.js` ejecuta `archive.js` y `panels.js` fuera del hilo principal.
- Un libro son uno o varios cómics (`book.comics`), cada uno con sus páginas; `book.pages` las junta. Las correcciones se guardan por cómic, así que valen igual suelto que en una colección.
- Las cajas de las viñetas van de 0 a 1, en proporción de la página original.

## Reglas

- **Los cómics se quedan fuera del repositorio**, y también sus páginas sueltas, capturas y nombres. Para probar usa la muestra propia (`js/sample.js`) o las páginas que dibuja `tests/helpers.js`. Los problemas con un cómic real se describen por la forma de la página («dos viñetas separadas por una sola línea negra»).
- **Todo se sirve desde aquí**: letras, iconos y lector RAR están copiados en el repositorio. La prueba de navegador falla si la página pide algo a otro dominio.
- **iPhone primero**: Safari, un dedo y poca memoria. Un tomo de 200 MB tiene que caber: páginas descodificadas de una en una y soltadas con `Render.release`.
- Un archivo nuevo de la web se añade también a `FILES` en `sw.js`, que es lo que la hace funcionar sin conexión.
- `cbr-kindle.ajustes` y `cbr-kindle.correcciones` (localStorage) guardan trabajo del usuario. Si cambias su forma, sigue leyendo la anterior.
- `js/vendor-unrar.js` se genera con `npm run build:unrar`. Su licencia obliga a conservar el párrafo de la cabecera.
- Interfaz, comentarios y commits, en español.

## Cuándo está listo un cambio

1. `npm test` y `npm run test:e2e` pasan. La primera no necesita instalar nada; la segunda pide una vez `npm ci && npx playwright install chromium`. Donde no se pueda descargar Chromium, como en una sesión en la nube, usa el navegador que haya: `CHROME=$(command -v google-chrome chromium | head -1) npm run test:e2e`.
2. Si toca la interfaz, la has mirado a 390 px y a 1280 px de ancho, en claro y en oscuro (`npm start`).
3. Si toca la interfaz, el detector o el libro, has cumplido además lo que pide su documento.

## Lee antes de tocar

- [docs/detector.md](docs/detector.md): antes de cambiar `js/panels.js`, o si una página sale con viñetas mal partidas o en mal orden.
- [docs/interfaz.md](docs/interfaz.md): antes de cambiar `index.html`, `css/app.css`, el icono o cualquier texto o botón que se vea.
- [docs/kindle.md](docs/kindle.md): antes de cambiar `js/book.js` o los dispositivos de `js/render.js`, o si algo falla en un Kindle (portada, tamaño, páginas en blanco, Panel View).
