# Auditoría y corrección de malla — 2 enero 2027

Base de auditoría: main `4f24d82de46f3fd5a127b9d0ad0d7aff5fb3b3d0`. Issues #145 (cobertura), #143 (plan), #146 (UX), #144 (rendimiento). La retopología persistente #141 sigue fuera de alcance.

## Reproducciones de geometría

| Cubo (u) | Antes (columnas) | Después | Correcto |
| --- | ---: | ---: | ---: |
| 1 | 247 | 400 | 400 |
| 1.4 | 429 | 784 | 784 |
| 2 | 857 | 1600 | 1600 |
| 3 | límite | 3600 | 3600 |
| 4 | límite | 6400 | 6400 |

Pruebas automatizadas comprueban determinismo al invertir y duplicar triángulos, no rellenar columnas vacías, no alcanzar una superficie remota, cambios de volumen y conectividad. Validación de extensión antes de confirmar (límite de 128 celdas), candidato de worker independiente del original y rechazo de primitivas vacías. El nuevo límite de 8.192 columnas y presupuesto de 120.000 celdas proyectadas se justifica por cubrir un cubo de 4 u completo y por el modo local para trabajar áreas mayores; la operación se calcula en worker. No garantiza deformación sin riesgo en todo tipo de topología o espesor imprimible; el motor sigue siendo volumétrico.

## Pruebas

- `npm run build` — correcto.
- `npm test` — 304 pruebas aprobadas.
- `node --test tests/region-raster.test.mjs tests/region-resources.test.mjs tests/region-anchor-audit.test.mjs tests/triangle-selection.test.mjs tests/sculpt-regions.test.mjs` — 27 aprobadas.
- `node scripts/benchmark-region-mesh.mjs` — benchmark sintético, no representa FPS de navegador. Una ejecución de 97.792 triángulos: p95 raycast Three.js 5,525 ms → BVH 0,130 ms. Construcción 405 ms fuera del hilo principal cuando se integra el worker; 1.046.488 bytes de buffers BVH. Otra ejecución: p95 6,667 ms → 0,017 ms; construcción BVH 565 ms, topología 898 ms, buffers de topología 5.088.020 bytes. Los tiempos dependen de equipo y carga.
- El ejecutable Chromium anunciado por el wrapper local está ausente (`/usr/lib/chromium/chromium`). No se obtuvo una captura WebGL. Validación visual y móvil pendientes; script `scripts/verify-region-tools.py` actualizado para esperar el cálculo y la persistencia asíncrona.

## Validación humana pendiente

En PC y móvil, probar cubo predeterminado, cubo de 4 u, esfera tallada, objeto rotado/escalado y dos objetos solapados. Comprobar selección por cara y Área local, anclaje reposicionado, indicador inmediato de cálculo/errores, resultado al arrastrar y cancelar, selección en bordes, undo/redo, navegación de dos dedos y controles junto al visor. Medir long tasks, FPS, memoria y uso GPU en dispositivos reales antes de cerrar las issues UX/rendimiento. Los incidentes de arista/vértice se filtran por orientación y se verifica la oclusión del candidato asistido; todavía no hay una prueba de visibilidad por píxel para cada cara de una región oculta detrás de otras piezas. Las piezas no seleccionadas mantienen raycast estándar.
