# CBR a Kindle guiado

Convierte un cómic CBR o CBZ en un libro para Kindle que se lee viñeta a viñeta.

**Úsalo aquí: https://acunnia-md.github.io/cbr-a-kindle/**

![La página abierta con el cómic de muestra: las viñetas numeradas en su orden de lectura](docs/captura.jpg)

## Cómo funciona

1. Abre tu cómic, o varios a la vez para juntarlos en una colección. La página encuentra las viñetas y su orden de lectura, occidental o manga.
2. Revísalas: se pueden mover, añadir, borrar, unir, partir y reordenar. Las correcciones se recuerdan en ese navegador.
3. Prueba la lectura con la pantalla de tu modelo de Kindle.
4. Crea el libro y envíalo con [Send to Kindle](https://www.amazon.com/sendtokindle).

Hay tres formatos: EPUB viñeta a viñeta, EPUB con Panel View y PDF. Si el libro no cabe en un archivo se divide en partes, con su número («1/2») en la portada, y se guardan todas de una vez. Una colección se corta entre cómic y cómic, o va en un archivo por cómic si lo prefieres.

**El cómic no sale de tu dispositivo.** No hay servidor: todo ocurre en el navegador, y después de la primera visita funciona sin conexión. En el móvil puedes añadirla a la pantalla de inicio.

## Lo que conviene saber

- La detección acierta en la mayoría de las páginas, no en todas. Dale un repaso antes de crear el libro.
- Los archivos pasan los validadores de EPUB y PDF, pero no se han probado en todos los modelos de Kindle.
- Es para cómics tuyos y sin protección.

## Trabajar en el código

Necesitas Node 22 o posterior. No hay nada que compilar.

```sh
npm start          # la abre en http://127.0.0.1:8000
npm test           # pruebas rápidas

npm ci && npx playwright install chromium   # una sola vez
npm run test:e2e   # la web entera en un navegador
```

[AGENTS.md](AGENTS.md) explica cómo está hecha y qué cuidar al cambiarla. Lo que llega a `main` se publica solo.

## Créditos

El lector RAR es [UnRAR](https://www.rarlab.com), de Alexander Roshal, a través de [node-unrar-js](https://github.com/YuJianrong/node-unrar.js). Las letras son Libre Franklin y Londrina Solid. Sus licencias están en [LICENCIAS.md](LICENCIAS.md).

Proyecto personal, sin relación con Amazon.
