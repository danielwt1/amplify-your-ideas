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
