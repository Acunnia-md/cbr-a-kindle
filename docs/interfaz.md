# Interfaz (`index.html`, `css/app.css`, textos de `js/app.js`)

Es una herramienta, no un escaparate: quien la abre tiene un cómic a medias y un dedo. Cada pieza está porque ayuda a revisar la página o a crear el libro.

## La idea

**El color es del cómic.** Lo demás se aparta:

- **Mesa gris neutro** (`--desk`), el de la tinta electrónica. La página blanca destaca y sus colores se ven como son.
- **Rojo = lápiz de corregir.** Marca viñetas, su orden y las páginas dudosas. Los botones, los enlaces y las barras de progreso van en tinta (`--ink`).
- **Una letra**, Libre Franklin; la jerarquía sale del tamaño y del grosor. Londrina Solid queda para la muestra y el número de parte de las portadas.
- **Las flechas del orden** son el único gesto propio. Cruzan solo el paso de una viñeta a la siguiente, para que se lean los diálogos.

## Cómo se decide

- **Un botón negro por momento**, el del paso siguiente: con la muestra, «Abrir cómics»; con un cómic abierto, «Crear EPUB»; con el libro hecho, «Guardar», o «Guardar todos» si son varios archivos.
- **Herramientas según lo elegido**: las de la página o, al tocar una viñeta, las de esa viñeta. Una herramienta nueva entra en `OF_PAGE` o en `OF_PANEL`, con nombre corto para el móvil y completo para el ordenador.
- **Con un solo cómic no se ve nada de colecciones**, salvo «Añadir cómics». La lista, el selector de cómic y el reparto aparecen con el segundo.
- **Lo que no se pudo abrir queda escrito** junto a la lista (`note`): un aviso que se va solo no basta cuando se eligen diez archivos.
- **Los grupos se separan con espacio y títulos.** El borde se reserva para lo que se toca o se rellena, y la línea fina para filas de una misma lista.
- **Los números de paso son para pasos.** Alternativas y consejos van en frases.
- **La indicación sale en un solo sitio** (`tell`): junto a las herramientas en el ordenador y en la barra de abajo en el móvil.
- **Textos**: el verbo de lo que pasa, frases enteras y comas entre datos («3 páginas, 12 viñetas»).
- Textura, sombra, degradado, icono o animación nuevos necesitan un motivo que se pueda decir en una frase sobre el cómic o el Kindle.

## Antes de darlo por bueno

Además de los dos anchos y los dos temas de AGENTS.md, mira el móvil tumbado (844 × 390) y estos estados: buscando viñetas, viñeta elegida, ordenando, página dudosa, creando, archivo listo, y una colección con un archivo que no se abre y varias partes para guardar, con un título de tres líneas. Está listo cuando ninguno se desborda y en cada uno se ve de un vistazo qué toca hacer.

## De dónde sale

Repaso de diciembre de 2026 con las guías [frontend-design](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/frontend-design), [impeccable](https://github.com/pbakaus/impeccable) y [anti-slop](https://github.com/miqdadbadjuber/anti-slop). La versión anterior tenía fondo cian con trama de puntos, letra de tebeo, todo en cajas negras de 2 px y rojo en cada botón: decía «cómic» y competía con el cómic.
