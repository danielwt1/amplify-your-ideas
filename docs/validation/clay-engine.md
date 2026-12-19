# Motor de arcilla: decisión y medición

Se conserva el volumen binario editable (no es un campo SDF). El modelo, historial y operaciones están separados de Three.js. El paso nominal baja de 0,1 a 0,05 unidades; malla por tetraedros, campos con expansión acotada a 128 celdas por eje y almacenamiento compacto en bits. Los cuerpos grandes y las operaciones booleanas adaptan el paso para mantenerse dentro del presupuesto de celdas. Los archivos v1 se leen sin regenerar el material editado. La cuantización y el remuestreo de transformaciones implican pérdida de detalle subvoxel; la suavidad óptica no equivale a precisión de fabricación.

## Medición reproducible

`node scripts/benchmark-clay.mjs`, Node 24.24.0, AMD EPYC 9V74, entorno compartido. 20 calentamientos y 50 remallados por modelo, sin WebGL. Se usa un cilindro de 1,28 × 1,4 × 1,28 y una unión cilindro/esfera. Cada actualización del segundo ensayo alterna añadir y tallar durante 10 segundos, incluyendo la extracción completa de superficie.

| Modelo | Celdas | Triángulos | Archivo (bytes) | Remallado p50/p95 (ms) |
|---|---:|---:|---:|---:|
| Cilindro anterior | 21.952 | 6.624 | 22.108 | 1,38 / 1,95 |
| Cilindro detalle | 77.616 | 27.960 | 13.165 | 9,16 / 15,08 |
| Unión | 253.028 | 34.236 | 42.491 | 13,77 / 27,60 |

| Pincel + remallado, 10 s | Actualizaciones | p50/p95 (ms) | Actualizaciones/s | RSS inicio/fin (MiB) |
|---|---:|---:|---:|---:|
| Cilindro | 1.051 | 9,36 / 12,92 | 105,0 | 215 / 258 |
| Unión | 622 | 15,23 / 22,20 | 62,2 | 258 / 319 |

La memoria RSS mide el proceso completo y no un pico ni memoria GPU. Las actualizaciones/s **no son FPS**: falta medir render, raycasting y gestos con hardware real. El mayor detalle tiene un costo evidente; no se justifica aún migrar a SDF, octree o workers sin medir escenas representativas. El remallado completo sigue siendo una limitación. La cuantización puede crear pequeñas islas al deformar: el corte conserva todos los componentes en vez de descartarlos sin permiso. Falta validar el flujo artístico completo del jarrón, medir error de superficie con una referencia continua, FPS y uso de memoria en navegador, y probar el laminado/impresión real de una pieza de este taller.

## Iteración: profundidad del pincel y extracción incremental (18-dic-2026)

El pincel añadir/tallar usa ahora una huella elipsoidal cuando existe normal de contacto: la profundidad (20–200% del radio nominal) modifica el eje normal sin alterar el radio tangencial. Intensidad sigue regulando la penetración efectiva y caída conserva el comportamiento existente. El valor 100% conserva el algoritmo anterior. La opción aparece en Ajustes del pincel solo para añadir/tallar, también en el editor de unión. Los otros cuatro pinceles no cambian. No se promete detalle por debajo de un voxel.

La prueba de recipiente crea un cilindro de 1,4 unidades de diámetro y altura, perfora desde arriba con profundidad 180% sin atravesar la base, talla un detalle lateral al 35%, conserva el resto del material comprobado y verifica malla cerrada y STL idéntico tras guardar/recargar. Es una prueba de dominio, no un jarrón terminado manualmente con asa ni una impresión física.

### Extracción incremental experimental

`ClaySurfaceCache` mantiene una copia de la ocupación, densidad acolchada y celdas de cruce. Una modificación actualiza siete muestras y hasta ocho celdas candidatas de topología por voxel. La salida se suelda y relaja en el mismo orden que la referencia. Se prueban crecimiento, restauración, cambios in situ, simetría/múltiples pinceles y volúmenes aleatorios; la malla y el STL son exactamente iguales a la extracción completa.

```sh
node scripts/benchmark-clay-cache.mjs
```

Node 24.24.0, AMD EPYC 9V74, 64 actualizaciones medidas por caso, después de ocho de calentamiento, extracción CPU sin WebGL. Los mismos estados de ocupación se pasan a ambas funciones.

| Modelo | Celdas del volumen | Celdas de topología comprobadas inicial / promedio tras retoque | p50 completa / incremental (ms) | p95 completa / incremental (ms) |
|---|---:|---:|---:|---:|
| Cilindro 1,28 × 1,4 × 1,28 | 77.616 | 21.141 / 153 | 15,73 / 14,63 | 28,99 / 28,26 |
| Cilindro 3 × 4 × 3 | 554.496 | 301.401 / 40 | 127,78 / 103,68 | 163,86 / 190,58 |

La comparación revela que identificar cruces localmente no basta: la reconstrucción global, unión de aristas y relajación dominan todavía el costo de mallas grandes. Los recuentos de topología no incluyen la comparación lineal de buffers ni el recorrido de la frontera. La estrategia incremental **no se activa en el visor** porque p95 empeoró en la pieza grande y no hay validación de navegador. Queda como referencia medida para un remallado realmente por parches.

Se activa únicamente una caché acotada a cuatro plantillas paramétricas de referencia para no regenerar el volumen base al comprobar si una figura es prístina. En 50 comprobaciones de un cilindro editado de 554.496 celdas, comparando con el código anterior después de cinco calentamientos, p50 pasó de 6,479 a 2,250 ms y p95 de 18,250 a 3,184 ms. No comparte material mutable entre piezas; el volumen se sigue comparando íntegramente. El costo evitado no es el tiempo total de render.

### Reproducción y límites

```sh
node --test tests/clay-engine.test.mjs tests/clay-surface.test.mjs tests/clay-cache.test.mjs
node --test tests/geometry.test.mjs tests/mesh.test.mjs tests/painting-draft.test.mjs tests/paint-layers.test.mjs tests/paint-region.test.mjs tests/paint-fill.test.mjs
```

18 pruebas del motor/superficie y 14 regresiones independientes (32 en total). No se ejecutó el build, la suite completa ni el navegador: el checkout anterior y dependencias fueron eliminados por mantenimiento, y npm ci offline no pudo recuperar Vite. La opción visual se debe probar en desktop, móvil, modo de unión, cambio de herramienta y ajuste con teclado antes de fusionar. Tampoco se midieron FPS/GPU ni se cambió el formato v1. #26, #27 y #31 permanecen abiertas.
