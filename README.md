# Stock

Tu colección en un solo sitio: **LEGO**, **figuras de Dragon Ball** y **cromos**. Lo que tienes, lo que quieres y lo que te falta.

- **Web:** https://avillar25.github.io/stock (se puede instalar como app desde Chrome o Edge).
- **Android:** descarga el APK de la última versión en **Releases**.
- Entras con tu cuenta de Stock (proyecto de Firebase propio, separado de Puntúa) y ves lo mismo en cualquier PC o móvil. Tus datos no están en este repositorio: viven en tu cuenta.

## Qué hace

- **LEGO** y **Figuras Dragon Ball**: «Los que tengo» (precio, tienda, fecha, nº de pedido, foto) y «Los que quiero» (lista de deseos), con totales.
- **Cromos**: colecciones con carátula; dentro marcas las cartas que tienes, filtras las que te faltan y llevas las repetidas.

## Estructura

- `src/app.html`: la app (HTML, CSS y JavaScript).
- `src/store.js`: guarda los datos en el dispositivo y los sincroniza con tu cuenta de Firebase (proyecto `stock-41a76`).
- `src/icons/`: iconos de las pestañas (se pueden cambiar por fotos).
- `catalog/colecciones.json` y `catalog/cromos/`: colecciones de cromos y sus listados (`número|nombre|equipo|tipo`).
- `scripts/build-web.py`: genera `www/` a partir de `src/` y `catalog/`.
- `android/`: proyecto Android generado con Capacitor.

## Licencia

© 2026 avillar25. **Todos los derechos reservados.** El código está a la vista, pero no se permite copiarlo, redistribuirlo, publicarlo en tiendas ni venderlo sin permiso. Ver [LICENSE](LICENSE).

LEGO, Dragon Ball, Panini, Adrenalyn XL y Pokémon son marcas de sus respectivos titulares. Las fotos de los sets de LEGO se muestran desde Brickset.
