# Pintura inmersiva · validación

- 105/105 pruebas unitarias, compilación TypeScript/Vite aprobada; aviso de chunk Three.js preexistente.
- Chromium con SwiftShader: `scripts/verify-paint-atelier.py` prueba escritorio 1440×900, móvil 390×844 y compacto 320×568. Ancho del papel a 100% → 50%: 690→345, 366→183 y 296→148 px. Zoom 150% amplía el raster en la vista, 50% muestra el papel entero. Dibujar al 75% conserva coordenadas; al restablecer, los píxeles son idénticos. A/B independientes; sin overflow horizontal ni errores de página.
- `scripts/verify-game-shell.py`: navegación vía menú entre modalidades, borradores A/B conservados y ajustes tras recarga; aprobado.
- La luz ambiental y el fondo WebP original (178 KiB) viven fuera del canvas. No son exportables; movimiento reducido y alto contraste se respetan. No hay cámara 3D libre ni animación del lienzo durante un trazo.
- Se adaptaron pruebas de Escultura a sus rutas directas (`#taller/escultura`); no todas sus regresiones se reejecutaron. El motor no cambió.

- `scripts/verify-paint-brushes.py`: pinceles, alfa, historial, pan, zoom, A/B, mezcla y recarga aprobados en escritorio y móvil. La prueba espera el guardado diferido antes de comparar borradores.
