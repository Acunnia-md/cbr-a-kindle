# Lo que exige Kindle (`js/book.js`)

Comprobado en diciembre de 2026 con las guías de Amazon y con epubcheck. **Sin probar en un Kindle físico**: si alguien informa de cómo se ve en el suyo, apúntalo aquí con el modelo y la fecha.

## Los tres formatos

| En la web | `mode` | Qué hace |
|---|---|---|
| EPUB viñeta a viñeta | `pages` | Cada viñeta es una pantalla. Es el recomendado: no depende de que Amazon conserve nada especial. |
| EPUB con Panel View | `zoom` | La página entera y, al tocar dos veces, sus viñetas ampliadas (`app-amzn-magnify`). Amazon puede quitarlo al convertir el libro. |
| PDF viñeta a viñeta | `pdf` | Lo mismo que el primero, para copiarlo por cable o si el EPUB da problemas. |

## Envío

- Send to Kindle por la web admite 200 MB por archivo; por correo, 50 MB. Por eso el límite por defecto es de 190 MB, y al pasarlo el libro se divide (`share` reparte las páginas para que las partes pesen parecido).
- Send to Kindle ya no acepta MOBI ni AZW.
- En Colorsoft hay informes de páginas en blanco con EPUB de cómics (https://github.com/ciromattia/kcc/issues/768). La salida es el PDF.

## Decisiones que no se ven en el código

- `page-spread-center` funciona en Kindle pero no pasa epubcheck, así que las páginas alternan `left` y `right`.
- Los metadatos siguen la guía de diseño fijo de KDP y los de Kindle Comic Converter. `region-mag` solo es `true` con Panel View.
- La biblioteca de Kindle usa como portada la imagen de cubierta en los EPUB y **la primera página** en los PDF. Por eso el número de parte («1/2») se dibuja en las dos (`makeFront`, `stamp`), abajo y en el centro: en las esquinas Kindle pone sus propias marcas.
- `esc` quita los caracteres que XML no admite: aparecen en nombres de archivo mal codificados y tiran el libro entero.

## Antes de dar por bueno un cambio

Valida un EPUB de cada modo con [epubcheck](https://github.com/w3c/epubcheck): 0 errores y 0 avisos. Los PDF, con `qpdf --check`. Crea además uno dividido en partes (baja el límite de tamaño) y mira sus portadas.
