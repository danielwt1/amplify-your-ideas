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

## 19 de diciembre — Remallado por regiones

Continuación de #47 y #31. El caché conserva bloques de 16³ celdas, y cada
bloque se extrae con tres celdas de halo para las dos pasadas de relajación.
Un cambio de ocupación invalida los bloques dentro del halo más una celda por
la densidad vecina. Se retienen los triángulos centrales y se sueldan los
bordes por identidad de arista de la rejilla, sin tolerancia posicional para
decidir qué vértices conectar. Si una relajación se rechaza, una costura
discrepa o la superficie es muy pequeña, se vuelve a la extracción completa.
El orden de los índices puede cambiar; no se promete identidad binaria del
STL de la previsualización. La exportación sigue por su ruta canónica
anterior. Las pruebas comparan triángulos orientados con precisión de 1e-8
celdas y verifican mallas cerradas y la conservación de una región distante.

### Medición CPU

```sh
node scripts/benchmark-clay-patches.mjs
node --test tests/clay-patches.test.mjs
```

AMD EPYC 9V74, Node 24.24.0; 72 gestos repetidos por escenario, omitiendo
ocho de calentamiento y los que no modifican ocupación. No mide WebGL,
subida de buffers, raycasting ni eventos. La extracción completa y la
incremental por bloques reciben el mismo volumen.

| Cilindro | Ediciones medidas | Bloques frío / promedio | Completa p50 / p95 ms | Bloques p50 / p95 ms | Inicio frío ms | Fallbacks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,28 × 1,4 × 1,28 | 64 | 27 / 5 | 15,93 / 31,99 | 17,13 / 25,50 | 96,67 | 0 |
| 3 × 4 × 3 | 24 | 132 / 6,67 | 105,36 / 157,49 | 52,94 / 69,51 | 252,82 | 0 |

En la pieza grande p95 de CPU cae aproximadamente 56%; el inicio frío
es más costoso que la extracción completa. La reconstrucción de bloques
es local, pero ensamblar la malla y cargarla en el visor siguen siendo
operaciones globales. No se afirma 60 FPS. El visor utiliza esta ruta
solamente durante el pincel en figuras individuales con base paramétrica
y al menos 400.000 celdas (umbral provisional según estas dos muestras).
Conserva un caché por pieza activa y lo libera al abandonar la pieza, la
herramienta o el modo. Las piezas pequeñas, miniaturas y la unión
permanecen en la ruta previa. El formato v1 no cambia.

36 pruebas puras pasan (la selección anterior de 32 más cuatro nuevas
pruebas por regiones). Pendiente build TypeScript/Vite y prueba visual
real: npm ci offline sigue sin disponer de Vite. Revisar el primer trazo,
fluidez sostenida, deshacer/rehacer y memoria en móvil, así como umbral
y tiempo de carga del GPU. No actualizar demo hasta validarlo. #31 sigue
abierta. Este cambio conserva la superficie de arcilla existente, no
corrige todavía la pérdida de la superficie analítica al primer trazo
sobre una primitiva lisa (#26/#27).

## 19 de diciembre — Preservación de primitivas después de moldear

Refs #26, #27 y #31. Se conserva la ocupación editable v1 y se deriva un
campo de superficie híbrido: distancia analítica de la primitiva original
fuera de la región modificada; distancia local del material actual dentro
de la región; transición acotada a tres pasos Manhattan de la rejilla.
Cada muestra conserva el signo de la ocupación guardada. El origen de la
referencia sigue la rejilla paramétrica original, incluso al ampliar el
volumen. Los fragmentos recortados y las piezas sin base paramétrica
conservan la ruta de arcilla normal. Dos plantillas de referencia como
máximo se conservan en memoria.

El visor usa el nuevo campo después del primer cambio de ocupación, también
en las miniaturas. El remallador de bloques admite campos con signo sin
relajación global. La fuente de distancia de la unión artística usa el
mismo campo interpolado; la unión manual y las operaciones booleanas
continúan en su ruta volumétrica. Para exportar una única pieza
paramétrica se usa la superficie derivada en sus coordenadas del mundo,
sin volver a voxelizarla; se mantiene la comprobación de cuerpo conectado.
No cambia el formato persistido. No se garantiza una superficie analítica
exacta: se interpola en la resolución de arcilla vigente.

### Precisión y rendimiento medidos

Prueba de un cono y un cilindro de 1,6 × 2 × 1,6 tras tallar un lado.
Error radial medio absoluto en el lado opuesto (unidades del modelo):

| Figura | Volumétrica anterior | Campo híbrido | Reducción |
| --- | ---: | ---: | ---: |
| Cono | 0,006220565 | 0,000218608 | 96,49% |
| Cilindro | 0,007579216 | 0,000126423 | 98,33% |

Las pruebas verifican los signos en todas las celdas, malla cerrada,
STL finito y determinista tras recarga, tipos paramétricos, rejilla
ampliada y coincidencia de triángulos del remallado por bloques.

```sh
node --test tests/preserved-clay.test.mjs
node scripts/benchmark-preserved-clay.mjs
```

AMD EPYC 9V74, Node 24.24.0, mismo conjunto de gestos de la medición
anterior. Tiempos CPU incluyen derivación del campo, no GPU.

| Cilindro | Gestos efectivos | Ruta previa p50/p95 ms | Híbrida completa p50/p95 ms | Híbrida bloques p50/p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Corto | 64 | 13,68 / 35,75 | 9,84 / 16,87 | 8,24 / 16,78 |
| Grande | 24 | 50,00 / 86,42 | 68,29 / 99,80 | 50,61 / 92,23 |

Inicio frío híbrido por bloques 63,49 / 177,41 ms; sin fallbacks en la
medición. En pieza grande se conserva el beneficio de remallado por
bloques frente a extraer el campo híbrido completo, pero p95 empeora
un 6,7% frente al motor binario acelerado: compromiso de precisión,
no una mejora de FPS. La ruta de piezas pequeñas permanece completa.
El ejemplo permite reproducir estas cifras, no generalizarlas a todas
las esculturas. Faltan pruebas de WebGL, tiempo de raycast, memoria,
acabado visual en torno al trazo y prueba física de STL.
40 pruebas puras pasan; se añade también una integración de exportación
y fuente artística que requiere Three.js, no ejecutada aquí. El build
y navegador continúan bloqueados por dependencias npm no disponibles
offline. No se cierra ninguna issue ni se actualiza la demo todavía.

## 19 de diciembre — Raíces analíticas en aristas y perforación

Continuación de #49. El objetivo del 99% distingue tres métricas:
ocupación no editada, error de los vértices frente a la primitiva y error
de los interiores de los triángulos. No se interpreta una reducción del
error radial como porcentaje de volumen conservado. El campo mantiene
el signo de cada muestra guardada; una prueba además compara todas las
celdas fuera de la esfera de un tallado y confirma que no cambian.

En aristas cuyos dos valores coinciden con la referencia original se
resuelve la intersección analítica: cuadrática estable en esfera,
cilindro y cono, secante acotada en toroide. Se respeta la interpolación
previa en cubos, cerca de extremos agudos y en las transiciones del
pincel. El vértice permanece en su arista, evitando proyectar una malla
terminada y cambiar sus conectividades. El orden canónico de extremos
mantiene las costuras de los bloques; dos plantillas con hasta 150.000
raíces memoizadas cada una limitan la caché. La superficie individual
y el STL de selección individual comparten el refinamiento. El campo
para fusión artística sigue siendo el híbrido interpolado anterior:
la unión no tiene aún esta precisión de aristas.

| Error radial medio en lado opuesto al tallado | Volumétrico previo | Refinado | Reducción |
| --- | ---: | ---: | ---: |
| Cono, vértices | 0,006220565 | 6,39e-17 | >99% |
| Cilindro, vértices | 0,007579216 | 5,47e-17 | >99% |
| Cono, centroides de triángulos | 0,005388252 | 0,000225527 | 95,81% |
| Cilindro, centroides de triángulos | 0,006854151 | 0,000096010 | 98,60% |

El error de vértices del ejemplo se acerca a la precisión numérica de
doble precisión; las facetas planas conservan error entre vértices. No
se afirma conservación geométrica global del 99%. Para reducir el error
de facetas sin penalizar la manipulación interactiva, evaluar
teselación adaptativa por curvatura para presentación/exportación de
alta calidad.

### Perforar (atajo 7)

Nuevo pincel de perforación recta en la dirección de la normal local,
desde el punto escogido hasta atravesar el cuerpo seleccionado. El
diámetro sigue el radio, intensidad y suavidad. No añade material ni
amplía la rejilla; admite simetría. Se ejecuta una vez por gesto de
puntero para no perforar accidentalmente toda una trayectoria. Taller y
menú rápido reutilizan los mismos comandos y estado de selección;
la barra de herramientas existente sigue desplazándose horizontalmente
en móvil. Botones SVG propios. El tallado ordinario conserva su ajuste de
profundidad para cavidades sin atravesar la pieza. No se altera el
historial ni el formato v1. Las pruebas verifican un agujero de lado a
lado y dos perforaciones simétricas, signos de ocupación y malla cerrada.

### Rendimiento y validación

```sh
node scripts/benchmark-refined-clay.mjs
node --test tests/preserved-clay.test.mjs tests/clay-engine.test.mjs
```

AMD EPYC 9V74, Node 24.24.0; 64 cambios efectivos en cilindro corto y
24 en grande. Tiempo CPU incluyendo campo híbrido; no WebGL.

| Cilindro | Híbrido anterior p50 / p95 ms | Refinado p50 / p95 ms |
| --- | ---: | ---: |
| Corto (completo) | 9,04 / 13,02 | 11,07 / 16,06 |
| Grande (bloques) | 34,28 / 70,14 | 35,27 / 81,02 |

El refinamiento tiene coste, especialmente p95, y se debe evaluar
visualmente antes de integrar. Cero fallback en esa medición. 45 pruebas
puras superadas, con comprobaciones de formas asimétricas, STL finito,
ocupación fuera del trazo, remallado, perforación y persistencia. La
prueba de Three.js, build y revisión visual en desktop/móvil siguen
pendientes por falta de dependencias npm offline. No se ha actualizado
la demo ni se cierran las issues. Sin multiplayer.

## Iteración: teselación, referencia de unión y preflight STL

- La teselación conformante subdivide aristas compartidas y proyecta el
  nuevo punto medio sobre la primitiva analítica solo fuera de la zona
  del trazo y de aristas agudas. Rechaza subdivisiones que inviertan o
  degeneren una cara. Hasta dos pasadas y 300.000 triángulos de
  presupuesto para subdivisiones; no subdivide durante el gesto ni en
  miniaturas. La exportación individual comparte la malla de calidad.
- La unión automática conserva el campo firmado de referencia en una
  banda de ±2 celdas, cuantizada a 1/4096 de celda y comprimida por
  bloques. El formato v1 añade opcionalmente esta referencia y un mapa
  de ocupación de tres bits por muestra. La edición solo altera el
  campo alrededor del cambio material; conserva la superficie remota
  al tallar, recargar o ampliar la rejilla. Entrar/salir sin editar
  mantiene el STL original. La unión manual anterior continúa disponible.
- El mapa de la unión automática identifica material original que
  permanece; el añadido se marca amarillo, no como autoría A/B.
- «Comprobar STL» verifica geometría en mm (eje Z de fabricación,
  coordenadas float32), cierre y orientación, caras degeneradas,
  volumen positivo y advertencias de cuerpos y voladizos. La descarga
  rechaza errores; no certifica espesores, autointersecciones,
  estabilidad ni soportes. Hace falta laminador e impresión real.

| Error radial medio lejos del tallado | Binario | Teselado | Reducción |
| --- | ---: | ---: | ---: |
| Cono, centroides | 0,005388252 | 0,0000215324 | 99,60% |
| Cilindro, centroides | 0,006854151 | 0,0000107373 | 99,84% |

Facetas: cono 25.860 → 129.240, cilindro 47.764 → 190.954.
Este dato mide error radial de las facetas en regiones no editadas de
dos modelos, no una garantía del porcentaje de volumen ni de todas las
esculturas. La fusión conserva su campo continuo interpolado, no
implementa aún raíces analíticas exactas en cada costura.
El coste de teselar y serializar es mayor; no se ha establecido un
presupuesto de latencia universal para móviles.

Validación reproducible: `npm ci`, `npm run build`, `npm test`;
`tests/tessellation.test.mjs`, `tests/fusion-reference.test.mjs`,
`tests/continuous-fusion.test.mjs` y `tests/print-check.test.mjs`.
El caso de cilindro aplanado y dos conos valida una unión cerrada,
tres primitivas analíticas, cero muestras eliminadas tras el remuestreo,
mapa de aportes persistente y preflight STL. Un caso sintético comprueba
triángulos remotos idénticos después de tallar y ampliar. Se verificó en
Chromium headless (SwiftShader) el flujo de fusión reconocible en
1440×980 y 390×844: colores, STL idéntico al navegar/finalizar sin
editar y tras recarga, y sin desbordamiento horizontal. Área de
visualización en las capturas: aproximadamente 892×805 px en escritorio,
340×432 px en móvil. El detalle de la costura y los bordes de las bases
todavía muestra discretización; no es geometría CAD exacta.
La demo pública no se modifica en este PR, ni se incorpora multiplayer.

### Refinamiento de la unión continua y preparación física

Se evalúa el campo original de cada aporte colocado, incluyendo su
mínimo suave, en las aristas que cruzan cero. Una bisección de 14 pasos
refina la raíz y se guarda una fracción de 16 bits por arista canónica.
Se omiten puentes artificiales y cruces incompatibles con la ocupación;
se separan las raíces del campo de referencia existente y se reutilizan
lejos de trazos, al recargar y al ampliar la rejilla. Si la malla no
supera la validación, se conserva el campo interpolado. No se modifica
la conectividad de la rejilla. Los extremos se acotan a 0,005–0,995 para
evitar colapsar triángulos.

En el caso cilindro y dos conos: 44.367 aristas refinadas, residuo
absoluto medio de campo de 0,000194966 a 0,000000794 (99,59% de reducción
en las aristas elegibles). El caso de prueba vérifica que una talla
local conserva los vértices remotos y que la recarga reconstruye
exactamente la malla. Esto mide distancia al cero del campo, no volumen
exacto ni error de toda la superficie. La costura de los puentes sigue
interpolada; las facetas pueden conservar error.

El visor informa A/B de las muestras preservadas respecto a cada
aporte ya remuestreado. La muestra de impresión de cilindro y cono
alcanza 100% de muestras A y B, 47.157 raíces refinadas y preflight
positivo. Consulte [prueba física](print-sample.md) para reproducir
el STL, laminado y evidencia de impresión. No se ha impreso aún.
