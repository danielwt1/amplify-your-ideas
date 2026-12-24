# Aceptación de escultura en equipo real

Issues #31, #35, #66, #100; colaboración #18–21, museo #43, video #93 e impresión #5.
Registrar commit exacto, navegador/versión, SO, CPU/GPU/RAM, dispositivo de entrada y URL.
No confundir emulación táctil con teléfono físico, render por software con GPU,
ni una malla cerrada digital con una pieza realmente impresa.

## 1. Preparación (Windows PowerShell)

Desde un checkout local actualizado, usar Node 24 o superior y Python 3 con pip.
```powershell
git switch main
git pull --ff-only
git rev-parse --short HEAD
npm ci
npm test
npm run build
python -m pip install playwright pillow
python -m playwright install chromium
npm run preview -- --host 127.0.0.1 --port 4196 --strictPort
```
Dejar el servidor activo. Segunda terminal en el mismo directorio:
```powershell
$env:SCULPT_URL = "http://127.0.0.1:4196/"
$env:SCULPT_TEST_ARTIFACTS = "$PWD/qa-artifacts"
New-Item -ItemType Directory -Force $env:SCULPT_TEST_ARTIFACTS
python scripts/verify-sculpt-workshop.py --suite recognizable
python scripts/verify-sculpt-workshop.py --suite all
python scripts/verify-sculpt-journey.py
python scripts/verify-sculpt-precision.py
python scripts/verify-hands.py
python scripts/verify-sculpt-interaction.py
python scripts/verify-sculpt-delete.py
python scripts/verify-brush-preview.py
python scripts/verify-hands-multitouch.py
python scripts/benchmark-sculpt-browser.py | Tee-Object -FilePath qa-artifacts/benchmark.jsonl
```
Cada script debe terminar con código 0; anotar el primer fallo, no seguir
considerándolo aprobado. Las regresiones funcionales existentes fuerzan
SwiftShader en varios scripts. El benchmark abre Chromium visible, sin forzar
software, y registra renderer WebGL2; si detecta software, falla. No minimizar
la ventana. Se puede seleccionar Chrome instalado mediante
`$env:SCULPT_BROWSER = "C:\Program Files\Google\Chrome\Application\chrome.exe"`
(si esa ruta existe). Activar aceleración gráfica y revisar `chrome://gpu`.
`--software` es solo diagnóstico. FPS mide callbacks de animación, no frames
presentados por GPU; comparar también actualizaciones de malla/s, p50/p95,
latencia de pincel, tiempo de estampado e instalación de malla en el hilo principal y memoria JS aproximada. El benchmark ejecuta Añadir y Tallar sobre cilindro y unión; `--tool add` o `--tool carve` permite aislarlos. Meta: feedback de 30 FPS en
edición ligera; registrar desviaciones y no extrapolar al resto de equipos.

## 2. Recorrido manual en la preview con WebGL activo

| Caso | Pasos | Aceptación |
|---|---|---|
| Cámara | Escultura local, añadir cilindro; orbitar, zoom, pan, vistas frontal/lateral/superior, centrar | Cámara suave; ningún cambio de geometría ni entrada de historial |
| Manos | Agarrar, aplastar, estirar, doblar, comprimir, retorcer | Deformación localizada continua; clic inmóvil no edita; undo/redo exactos |
| Fluidez Añadir/Tallar | Mantener clic izquierdo y arrastrar 10 s (movimientos rápidos, lentos, giros y trazos sucesivos) en cilindro y unión, soltar, deshacer y repetir | Cursor/cámara responsivos, superficie actualizada al terminar, sin saltos de historial ni mallas obsoletas |
| Jarrón | Cilindro, ensanchar cuerpo, estrechar cuello, vaciar interior, alisar; asa independiente, colocar y unir | Cavidad visible y superficie lisa, asa acoplada, no geometría accidental |
| Montaje | Selección múltiple, grupo, mover, duplicar, desagrupar, modificar copia, cortar y guardar | Transformación coherente; copia independiente; fragmentos reutilizables |
| Eliminar | Seleccionar una de dos piezas, Eliminar o Supr, deshacer/rehacer y repetir en B | Solo desaparece la selección, la otra pieza y el otro escultor no cambian; el historial restaura el original |
| Unión A/B | A: cilindro bajo. B: dos conos. Fusionar, verificar frontal/lateral, cambiar material y Ver aportes | Conos reconocibles, cilindro preservado, sin escalones ni montaña artificial; aportes identificables |
| Edición de unión | Exportar STL; entrar Moldear unión y Finalizar sin trazo; exportar nuevamente. Después editar, deshacer y Restablecer unión | Sin edición, STL idéntico byte por byte y mapa A/B presente; reset recupera el original |
| Recuperación | Recargar, abrir esculturas y volver a la unión; comprobar tamaños y exportar | No pérdida ni modificación accidental, no visor vacío |
| Dispositivos | Repetir cámara/manos/selección con trackpad y teléfono físico, vertical/horizontal | Sin scroll horizontal, gestos de cámara no tallan, controles accesibles |

En Windows comparar STL: `Get-FileHash .\antes.stl, .\despues.stl -Algorithm SHA256`.
Guardar imágenes de A, B, unión con material y unión con aportes, más captura
de la cavidad del jarrón. Para la fluidez filmar un gesto de 10 segundos
y adjuntar el benchmark. No incluir credenciales ni datos de otros usuarios.

## 3. Escultura online y museo

En la preview desplegada: crear salas privadas de 2, 3 y 4 plazas;
cada participante en perfil/navegador independiente. Crear aportes distintos;
recargar un miembro, desconectar red temporalmente antes de entregar,
editar localmente, reconectar, esperar confirmación y entregar todos.
Verificar que la revelación no ocurra antes de la última entrega, que las
exportaciones STL coincidan entre participantes, y que nueva ronda e historial
conserven el resultado anterior. Probar publicación consensuada de una obra de
QA, abrir el enlace desde incógnito, visualizar/rotar en móvil, exportar video,
retirar y verificar que el enlace ya no funciona. No usar obras reales de usuarios.

Automatización opcional contra preview (crea salas privadas descartables):
```powershell
$env:SCULPT_URL = "https://preview-brky--shadowverse.amplify.app/"
$env:SHADOWVERSE_QA_ALLOW_REMOTE = "1"
python scripts/verify-online-drafts.py
Remove-Item Env:SHADOWVERSE_QA_ALLOW_REMOTE
```
Para video local volver a definir SCULPT_URL a localhost y tener ffmpeg/ffprobe
en PATH: `python scripts/verify-gallery-video.py`. Los scripts no sustituyen
prueba cruzada de dos equipos físicos y render real.

## 4. Impresión

Exportar STL de la composición actual y abrir en un laminador. Verificar
escala y unidades, zonas finas, intersecciones, soporte, estabilidad y
vista por capas antes de imprimir. Registrar material, parámetros del
laminador, dimensiones, fotos de la pieza con y sin soportes, y unión física.
No cerrar #5 hasta la fabricación y documentación.

## Registro

Por cada caso: PASS/FAIL/BLOCKED, versión, equipo, tiempo de prueba, pasos,
observado vs esperado, enlace a captura/archivo/benchmark. Marcar solamente
criterios realmente comprobados. La suite automatizada de esta guía no acredita
por sí misma FPS, GPU, teléfono físico, autenticación real ni impresión.

### Medición CPU del worker de pinceles (24 diciembre 2026)

`node scripts/benchmark-brush-preview.mjs` — AMD EPYC 9V74, Node 24.24.0, 25 muestras por tamaño. p95 en ms: normal (77.616 celdas), extracción síncrona 46,32; envío al worker 1,26; ida y vuelta 45,51; estampado 1,22. Grande (554.496 celdas), extracción 97,55; envío 0,49; ida y vuelta 82,50; estampado 0,30. El worker mantiene la misma resolución y raíces de superficie; el hilo de UI aún calcula contactos y aplica estampas, hace upload/render y registra el historial. No equivale a FPS ni latencia visual de navegador. Repetir benchmark WebGL en GPU real; regresión de cancelación/undo con worker demorado todavía pendiente de ejecución visual.

### Arrastre continuo: contactos y render

El procesamiento de entrada de las herramientas de precisión se limita a seis contactos por frame; conserva extremos y cambios de dirección y el motor sigue interpolando muestras en coordenadas locales. Mientras una malla está pendiente, la intersección usa la ocupación interpolada del material vigente, no una reconstrucción síncrona ni la malla atrasada. La aproximación temporal de contacto puede diferir ligeramente de la superficie refinada; la malla de vista y exportación no se simplifica. Se agrupan también las solicitudes de render de cursor y malla, y se utiliza el worker para todos los pinceles de precisión (Manos mantiene su propio worker).

Benchmark reproducible: `node scripts/benchmark-brush-input.mjs` compara ráfagas sintéticas de 16 raycasts Three.js con el lote de seis contactos sobre el volumen vigente (80 muestras por tamaño, CPU; no incluye estampado, remallado, WebGL ni latencia total). Repetir `python scripts/benchmark-sculpt-browser.py --tool both` en GPU real y ejecutar `python scripts/verify-brush-preview.py` para probar el arrastre con 96 pasos, historial y cancelación bajo retraso artificial.

Medición CPU final en AMD EPYC 9V74, Node 24.24.0: cilindro normal (28.400 triángulos), p95 de contactos 40,371 → 1,391 ms; grande (176.036 triángulos), 193,398 → 0,802 ms. Simulación de 16 entradas por frame; no representa una medición de FPS, ni incluye el cálculo de estampas o el GPU. 220 pruebas automatizadas y build correctos; la regresión visual sigue pendiente de Chromium/WebGL operativo.
