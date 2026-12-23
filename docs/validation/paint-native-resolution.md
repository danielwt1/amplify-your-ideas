# Edición raster nativa de pintura (#63)

En Proyecto → Resolución de edición se puede elegir 512 o 1024 px antes de
dibujar (también después de Nueva obra local, con confirmación). Ambos aportes
y los retoques usan la misma resolución física. No se altera una obra que
tenga historial; el borrador v1 mantiene exactamente 512 px y el v2 declara
su resolución. No se reinterpreta silenciosamente el pigmento de dibujos
antiguos. Las salas online conservan su contrato de 512 px y restauran el
taller local al salir.

Coordenadas de herramientas y malla lógica: 512 unidades. El contexto
Canvas2D aplica escala 2 en 1024; las lecturas/escrituras de píxel usan
coordenadas físicas: relleno, difuminado, clonación, máscara de lazo,
transformación/warp, pegado, fusión de capas y retoques. Los bloques de
portapapeles conservan hasta 1024² píxeles; sellos propios siguen limitados
a 128². La exportación a 1024 reutiliza el raster nativo; 2048 sigue siendo
exportación, no edición nativa. La composición local se calcula a la misma
resolución de los dos lienzos.

Presupuesto: una superficie RGBA pasa de 1 MiB a 4 MiB. Máximo 12 capas
(48 MiB de raster por lienzo, sin contar canvas de composición, cachés y
temporales). Caché de historial 10+5 superficies a 512 y 2+1 a 1024: 15 y
12 MiB nominales respectivamente por lienzo. No son mediciones de heap/GPU.
Los bloques comprimidos usan buffers acotados, no listas JS por píxel.
Los borradores pequeños mantienen localStorage; si se excede su cuota,
IndexedDB conserva el documento y el historial en una transacción y solo
después se actualiza la referencia local. La última escritura aún en curso
puede perderse si se cierra la pestaña inmediatamente.

Pruebas:
```sh
node --test tests/paint-resolution.test.mjs tests/paint-region.test.mjs tests/paint-warp-stamps.test.mjs tests/painting-draft.test.mjs
npm run build
npm run dev -- --port 4196
SCULPT_BROWSER=/usr/bin/chromium python scripts/verify-paint-native.py
```

14 comprobaciones de dominio: bloques de densidad 2, identidad de warp,
compatibilidad de borrador, límites online, píxeles físicos en relleno y
difuminado. El script de navegador comprueba escritorio/móvil, Canvas2D
real, undo/redo, recarga, almacenamiento de >6 MiB y composición 1024.
No se pudo ejecutar aquí: Chromium no tiene binario en el entorno.
Pendiente comprobar fluidez del difuminado/warp con pincel grande en móvil
y el funcionamiento visual completo antes de cerrar #63. 
