# Extracción de malla con dos planos de aristas (#31)

Se sustituye el mapa de todas las aristas de la extracción completa por dos
planos de índices tipados. El recorrido es monótono en Y; una arista no se
reutiliza después de salir de sus dos planos vecinos. La extracción por bloques
mantiene su mapa anterior, y la identidad de arista y el orden de inserción
de vértices y caras no cambian. No se cambia resolución, material, suavizado,
raíces de campo firmado ni exportación.

Comparación intercalada de ambas implementaciones en Node 24, Linux x64,
con 8 muestras de calentamiento y 56 medidas por ruta. Se compara
SHA-256 de posiciones e índices exactos en cada una de 64 parejas por caso.
Se muta el cilindro con añadir/tallar; para la unión se mide extracción de
la misma geometría híbrida de 1.229.312 celdas (no gesto interactivo).

| Caso | p50 anterior/nuevo (ms) | p95 anterior/nuevo (ms) |
| --- | --- | --- |
| Cilindro | 10,67 / 8,51 | 22,72 / 17,52 |
| Unión | 51,72 / 41,78 | 81,06 / 68,16 |

Reproducción desde un checkout Git con la revisión anterior disponible:

```sh
git show 35ac70a5e27bbfbffb762602db01eff74495b8ac:src/clay-surface.ts > src/.bench-before.ts
node scripts/benchmark-edge-planes.mjs
rm src/.bench-before.ts
node --test tests/clay-surface.test.mjs tests/clay-cache.test.mjs tests/clay-patches.test.mjs
```

12/12 regresiones enfocadas aprobadas; las 128 comparaciones exactas coinciden.
La medición incluye extracción CPU, no subida a GPU, raycast, campo,
normales ni FPS. El ejecutable Chromium de este entorno no está disponible
(el wrapper remite a un binario ausente); queda la medición de FPS real.
