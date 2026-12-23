# QA: rendimiento de unión, cadencia de video y rondas (23/12/2026)

## Motor — #31

Se reutiliza la referencia firmada **inmutable** alineada a la cuadrícula.
Cada llamada sigue obteniendo un campo de trabajo independiente; padding,
crecimiento o cambio de referencia invalidan la alineación. Se evitan
asignaciones y conversiones de coordenadas por arista en el refinamiento de
una unión; el cache de raíces se valida por cantidad exacta de muestras.
No se cambia pitch, ocupación, refinamiento, orden canónico de triángulos,
proveniencia ni exportación.

Benchmark intercalado: Node 24.24.0, AMD EPYC 9V74, unión de 1.229.312 celdas,
64 pares exactos de hashes de posiciones Float64 e índices Uint32, 56
muestras medidas por variante. Cronometra campo y extracción, sin normales,
upload, raycast ni GPU.

| Ruta | p50 ms | p95 ms |
|---|---:|---:|
| Base | 50,20 | 81,51 |
| Optimizada | 42,93 | 78,76 |

Una segunda pasada experimental comparó extracción incremental por lista de
contornos: p50/p95 43,13/83,81 frente a 41,16/71,26 para la ruta optimizada
sin dicha caché. Se descartó esa variante por no aportar mejora. Todos los
hashes coincidieron. La mejora medida no alcanza todavía el presupuesto de
33,3 ms; no garantiza 30 FPS. Se conserva el motor y se evita introducir
otra estrategia sin perfil de interacción real.

Reproducir el benchmark pareado desde checkout con la base disponible:
```sh
git show df843b85354c460633a659b0eaceb89aa856b0c2:src/preserved-clay.ts > src/.bench-preserved-before.ts
git show df843b85354c460633a659b0eaceb89aa856b0c2:src/surface-reference.ts > src/.bench-reference-before.ts
sed -i "s|'./surface-reference.ts'|'./.bench-reference-before.ts'|" src/.bench-preserved-before.ts
node scripts/benchmark-union-reference.mjs
rm src/.bench-preserved-before.ts src/.bench-reference-before.ts
```

## Video — #93

El video previo de QA decodificaba pero tenía solo diez cuadros y saltos de
~1 s. La captura deja de depender de requestAnimationFrame; programa la
cadencia sobre el reloj monotónico y, si se admite, solicita cada cuadro al
track de canvas explícitamente. No intenta recuperar cuadros perdidos en
ráfagas. Mantiene 720×720, 6 s, 24 fps objetivo, créditos, cancelación y
limpieza; si se renderizan menos del 80% de cuadros o algún intervalo supera
250 ms, devuelve un error recuperable en lugar de presentar éxito.

La cadencia de render no acredita la del encoder: el script de navegador
ahora valida también el archivo completo con ffprobe/ffmpeg, mínimo 116
cuadros, span temporal ≥5,5 s, brecha máxima 300 ms, solo pista de video y
decodificación sin errores, tanto pintura como escultura en dos tamaños
de viewport. Se requiere ffmpeg/ffprobe en PATH. No se afirma haber
validado la captura real con esta versión.

## Multiplayer — #18 #19 #21

Se amplía verify-online-drafts.py a 2/3/4 contextos por modo, desconexión
simulada a nivel de red del contexto, edición local, bloqueo de entrega,
reconexión, recuperación de borrador desde servidor, revelación al último
aporte, comparación exacta de PNG o STL entre clientes, nueva ronda e
historial inmutable. El script requiere un Chromium real con WebGL y
backend configurado. La ejecución remota está desactivada por defecto; para
crear salas descartables en la preview autorizada, usar explícitamente:

```sh
SHADOWVERSE_QA_ALLOW_REMOTE=1 SCULPT_URL=https://preview-brky--shadowverse.amplify.app/ python scripts/verify-online-drafts.py
```

Para video, arrancar Vite y usar:
```sh
SCULPT_URL=http://127.0.0.1:4196/ python scripts/verify-gallery-video.py
```

Los scripts se compilaron sintácticamente; este ejecutor carece del binario
Chromium operativo. No se pasó el E2E remoto ni se reprodujo el archivo de
video nuevo en hardware. Las cinco issues se mantienen abiertas para
aceptación pendiente (ver #100). No se realizó despliegue AWS.

