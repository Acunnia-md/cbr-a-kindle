# Detector de viñetas (`js/panels.js`)

Sin red neuronal: geometría sobre la página reducida a 1200 px de lado mayor. Tardaba unos 350 ms por página en la máquina donde se desarrolló.

`Panels.find(px, w, h, manga, todas)` reduce la página y llama a `detect`, que devuelve hipótesis ordenadas, la mejor primero: `{ boxes, bg, trim, score, review }`. `review` marca las páginas que conviene mirar; el botón «Detectar» de la web recorre las demás hipótesis.

## Los pasos de `detect`

1. **Color del medianil** (`borderColour`, `stripColours`, `candidates`): el del borde de la página y el de las tiras rectas de color plano.
2. **Cortes** (`gutterMap`, `segment`): inunda el medianil desde fuera y parte la página una y otra vez por los huecos. Donde un bocadillo o un personaje tapa el hueco, `bridgedCut` busca un corte recto en el que el medianil aparece y desaparece de golpe.
3. **Marcos dibujados** (`inkMap`, `frames`): rectángulos de línea recta, en tres clases: gruesos, claros sobre fondo oscuro y muy finos (`fine`). A los finos se les piden más pruebas, entre ellas dar al papel por algún lado.
4. **Reparto** (`choose`): entran primero los marcos claros; los finos, solo donde queda sitio.
5. **Mezcla** (`refine`, `behind`, `unnest`): los marcos completan los cortes, se añade lo que asoma por detrás y se quitan los dobles.
6. **Orden** (`order`): filas y luego columnas, aunque se pisen un poco (`STEP`). Una viñeta incrustada va detrás de la que la contiene, salvo que ocupe su esquina de entrada. En una doble página, primero una hoja y luego la otra.
7. **Aviso** (`crossed`): una raya de lado a lado dentro de una viñeta puede ser una separación, así que marca `review`.

## Cómo afinarlo

1. Abre `/tools/hoja.html` con `npm start` y carga un cómic: enseña todas las páginas con sus viñetas numeradas. `?desde=20&hasta=60&ancho=340` acerca un tramo y `?manga=1` cambia el sentido.
2. Guarda el resultado de antes: en la consola, `copy(JSON.stringify(HOJA))`.
3. Haz el cambio, repite y compara **todas** las páginas, también las que no querías tocar. Está listo cuando has mirado cada página que cambia y ninguna empeora.
4. Dibuja el caso en `tests/panels.test.js` con `drawPage`, para que no se pierda.

Compara siempre con cómics de estilos distintos: márgenes blancos, negros, viñetas sangradas y manga.

## Lo que ya se probó

- **La reducción es propia** (`shrink`, promedio de área) porque cada navegador reduce a su manera y eso cambiaba el resultado en 18 de 133 páginas.
- **Aflojar las condiciones de los marcos finos** arregla alguna página clara y estropea las oscuras, llenas de líneas que no son marcos.
- **Volver a unir viñetas partidas** en un paso final arregló una página y estropeó 14.
- **Una zona que ya era una viñeta limpia no se parte por un marco fino.** La excepción es la viñeta que cruza de lado a lado encima de otras dos (`inset`).

## Lo que todavía falla

Con un tomo real de 111 páginas de historia, 103 salieron bien. Las otras 8 eran de estos tipos:

- Viñeta alta que se parte en dos.
- Dos viñetas apiladas separadas por una sola línea negra, sin hueco.
- Marcos finos algo girados y del color del fondo.
- Figura de cuerpo entero junto a una columna de viñetas.
- Trípticos: un dibujo continuo cortado en tiras.

La web solo avisó (`review`) de 3 de esas 8, y de otras 2 que estaban bien: que no haya aviso no garantiza nada.
