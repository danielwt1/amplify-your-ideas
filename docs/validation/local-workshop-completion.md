# Cierre de funcionalidades locales del taller

- #29: selección raster rectangular y transformaciones no destructivas hasta confirmar, copia y pega por autor; historial persistente por autor y capas. Borradores v1 compatibles. Ver [pintura expresiva](expressive-paint.md).
- #25: en modo de unión manual, ajustes de separación y de posición X/Y/Z independientes de A y B. Los originales nunca se alteran. Si no hay una unión válida, se mantienen los aportes visibles e identificados, se explica el error y se deshabilita STL. Los ajustes sobreviven a la recarga; se pueden restablecer.
- #16: las herramientas de selección se presentan solo cuando se utilizan, con estado activo y accesos por teclado, sobre la identidad del taller existente. Ver [validación de diseño](studio-design.md).
- #32 (avance): toroide real con hueco, dimensiones configurables, geometría analítica mientras conserva la forma y conversión a arcilla editable. Aún faltan previsualización de colocación y recorrido completo de jarrón y arcilla depositada libremente; no se cierra la historia.

## Pruebas
```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4196
# en otra terminal:
python scripts/verify-paint-selection.py
python scripts/verify-paint-brushes.py
python scripts/verify-paint-layers.py
python scripts/verify-sculpt-workshop.py --suite baseline
python scripts/verify-sculpt-workshop.py --suite ring
```

La regresión de montaje prueba estado válido/inválido/válido, recarga con ajuste independiente de B y restablecimiento a un STL idéntico byte a byte, en escritorio y móvil. La prueba del toroide cubre dimensiones, tallado, historial y recarga. No hay validación de impresión física ni de colaboración remota en esta iteración. El motor de arcilla sigue usando celdas editables; no equivale a un modelador de precisión con remallado localizado continuo.
