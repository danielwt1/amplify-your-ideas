# Cierre verificable del motor de arcilla (#31) y límites de #66

Este incremento añade evidencia del motor local sobre el estado de `main` posterior a #79; no modifica el código de geometría ni el formato de archivo. Se complementa con [el historial del motor](clay-engine.md), [el protocolo de impresión](print-sample.md) y las regresiones ya disponibles de conservación de fuentes, costuras y materiales.

## Casos reproducibles

```sh
node --test tests/engine-acceptance.test.mjs
node --expose-gc scripts/benchmark-engine-acceptance.mjs
```

Node 24 o superior, con dependencias instaladas mediante `npm ci`. El segundo comando escribe JSONL, una fila de entorno, cuatro de geometría estática y dos de gesto sostenido. Duración predeterminada de **10 s por gesto** después de calentamiento; `CLAY_BENCHMARK_MS` puede fijar una duración de diagnóstico (las pruebas cortas no acreditan los 10 s).

| Fixture | Evidencia automatizada |
| --- | --- |
| Esfera de 1,5 unidades, trasladada, escalada y rotada | Un gesto sin contacto no activa cambios. Talla localizada y referencia híbrida mantienen material de la mitad opuesta; error radial medio del centroide de caras en esa región mejora más de 10× respecto a la extracción binaria de la misma ocupación. Mantiene pose y copia editable independiente; STL de 65 mm idéntico al recargar. |
| Jarrón desde cilindro de 1,4 × 1,8 × 1,4 | Talla circular de 32 muestras en cuello estrecho, cavidad superior sin atravesar base, grabado localizado y alisado posterior. Se verifica el material lejano, un solo componente, malla cerrada, roundtrip editable y preflight STL. |
| Unión booleana de cilindro y esfera no uniformemente escalada y rotada | Conserva las fuentes, admite añadir material más allá de la rejilla inicial (expansión efectiva), material opuesto igual tras cambio de origen y fallo recuperable al superar los límites. Malla cerrada, exportación y recarga deterministas. |
| Archivo v1 de esfera (sin rejilla explícita) | Se lee el formato anterior, actualiza a paso 0,05 al moldear y mantiene pose. Se rechazan versiones incompatibles, IDs duplicados, dimensiones fuera de límite y archivos demasiado grandes. |

**Resultado:** 4/4 pruebas de dominio aprobadas. El recorrido de jarrón de este archivo es determinista, no pretende sustituir el flujo artístico manual, prueba en navegador ni la impresión física. Los tests de `preserved-clay`, `tessellation`, `fusion-reference` y `clay-engine` cubren casos adicionales y métricas anteriores.

## Medición y alcance

Benchmark local en proceso Node (software, no WebGL). Se crea la misma representación CPU que acompaña al remallado interactivo: campo firmado y raíces donde aplican, extracción, posición/índices de `BufferGeometry`, conversión de unidades y normales. No incluye eventos, raycast, subida de buffers, render, historial, serialización por gesto ni espera de worker. Para medir un recorrido sostenido acotado se alterna tallar y añadir sobre contactos reales; se reinicia la pieza a su semilla cada 20 muestras y se registran solo ediciones que cambian material. Las actualizaciones/s se calculan sobre tiempo total del recorrido, incluido reinicio. La memoria es la del proceso, no de una figura: RSS incluye heap y otros buffers; el pico muestreado después de cada operación puede omitir picos transitorios. El mismo proceso ejecuta escenarios sucesivos y retiene algunas cachés; las cifras no son una comparación aislada de memoria por algoritmo ni memoria GPU.

La estimación radial de esfera se limita a los centroides de caras de la región opuesta al trazo (`x < -0,25`), contra superficie analítica de radio 0,75. El caso grueso sin editar se usa solo como referencia histórica de esa región; la esfera fina con talla local sí comparte **exactamente la misma ocupación** entre sus tres variantes. La teselación de calidad es de asentamiento/exportación, no el remallado interactivo de cada muestra.


### Resultados — 22 de diciembre de 2026

Node v24.24.0, Linux x64, AMD EPYC 9V74, 9 CPU lógicas visibles, GC explícito. Ejecución con otras pruebas de navegador concurrentes; no es una máquina de referencia aislada.

| Representación | Celdas | Bytes serializados | Triángulos | Error radial medio (unidades) | CPU p50/p95 (ms) | RSS pico (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Binaria histórica, paso 0,10 | 21.952 | 22.106 | 6.216 | 0,013542 | 4,29 / 15,93 | 100,28 |
| Binaria fina, paso 0,05 | 97.336 | 16.520 | 25.692 | 0,006170 | 17,46 / 42,02 | 181,31 |
| Híbrida fina | 97.336 | 16.520 | 25.692 | 0,000245 | 17,78 / 21,90 | 184,79 |
| Híbrida teselada | 97.336 | 16.520 | 258.004 | 0,000021 | 330,59 / 444,81 | 466,67 |

| Gesto | Duración (s) | Actualizaciones CPU/s | p50/p95 total (ms) | Celdas | RSS pico (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cilindro | 10,03 | 41,46 | 21,00 / 44,12 | 77.616 | 457,62 |
| Unión artística | 10,09 | 6,94 | 126,82 / 216,35 | 1.229.312 | 535,20 |

| Etapa | Cilindro p50/p95 (ms) | Unión p50/p95 (ms) |
| --- | ---: | ---: |
| Mutación | 0,09 / 0,23 | 0,50 / 3,56 |
| Campo | 0,84 / 1,29 | 10,81 / 17,83 |
| Extracción de malla | 14,45 / 37,72 | 100,50 / 166,94 |
| BufferGeometry y normales | 4,50 / 10,81 | 13,23 / 24,79 |

Se mantiene el campo híbrido para preservar detalle lejos del contacto y se reserva el refinamiento de calidad para asentamiento/exportación. El cuello de botella medido en la unión es la extracción, no la mutación. El siguiente incremento debe medir render y latencia de entrada y evaluar remallado regional con continuidad en las costuras. El error radial de esta región disminuye aproximadamente 99,66 % tras teselación frente a la binaria fina, **no** implica conservar el 99 % del volumen ni toda superficie. Las actualizaciones CPU/s no son FPS: no acreditan la meta de #31. #31 y #66 continúan abiertas; tampoco acreditan impresión física (#5).

### Optimización de extracción — claves de arista compactas

La extracción tetraédrica conserva la geometría original: las siete direcciones positivas de las aristas válidas se codifican con tres bits y el índice del extremo canónico; los triángulos de una celda reutilizan un pequeño caché de aristas. Las celdas totalmente interiores o exteriores se descartan antes de poblar los buffers temporales. No cambia la resolución, el campo firmado, las costuras, la relajación, la teselación ni el formato de proyecto. El caché de bloques sigue soldando por identidad de arista.

Prueba de regresión: 30 volúmenes pseudoaleatorios reproducibles, con extracción de densidad binaria y campo firmado (60 superficies), mantienen la huella de vértices e índices anterior a esta modificación; en una comparación directa local también resultaron iguales sin redondeo. Las 19 pruebas enfocadas de malla, caché, parches y referencias pasan.

Mediciones comparativas de 10 s en el mismo entorno Node/Linux descrito arriba, con otras tareas de desarrollo concurrentes, sin GPU:

| Gesto | p50 total anterior → nuevo (ms) | p95 total anterior → nuevo (ms) | p50 malla anterior → nuevo (ms) | Actualizaciones CPU/s anterior → nuevo |
| --- | ---: | ---: | ---: | ---: |
| Cilindro | 15,32 → 12,57 | 24,50 → 19,09 | 10,48 → 8,20 | 58,94 → 72,18 |
| Unión artística | 89,37 → 72,78 | 143,91 → 122,99 | 67,58 → 52,11 | 10,68 → 12,93 |

RSS pico del proceso: cilindro 423,71 → 422,19 MiB; unión 508,71 → 509,12 MiB. No se acredita una reducción de memoria. La diferencia puntual del número final de triángulos es esperable porque el bucle de tiempo fijo realiza más operaciones; el fixture estático de geometría fina y la huella de regresión mantienen la misma triangulación y error de superficie. El tiempo de la extracción de unión sigue siendo el cuello de botella, no alcanza una actualización completa a 30 Hz y la métrica no mide cuadros renderizados. #31 sigue abierta para trabajo regional adicional y validación en un navegador de referencia.
