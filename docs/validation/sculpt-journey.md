# Validación del taller de escultura: recorrido artístico y precisión

## Reproducción

Con Node ≥24, las dependencias del proyecto y Python con `playwright` y
`pillow`, sirva la compilación (terminal 1):

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4196
```

En la terminal 2, ejecutar:

```sh
python -m playwright install chromium
SCULPT_TEST_ARTIFACTS=/tmp/sculpt-qa python scripts/verify-sculpt-precision.py
SCULPT_TEST_ARTIFACTS=/tmp/sculpt-qa python scripts/verify-sculpt-journey.py
SCULPT_TEST_ARTIFACTS=/tmp/sculpt-qa python scripts/verify-sculpt-journey.py --free-clay-only
```

`SCULPT_URL` permite cambiar la URL y `SCULPT_BROWSER` usar un ejecutable
Chromium externo. `--viewport desktop|mobile` permite aislar un recorrido.
Los tests inician un contexto vacío, interactúan con los controles visibles
sin escribir en el almacenamiento del navegador y consultan la persistencia
para contrastar las operaciones. Las capturas quedan fuera del repositorio.

## Precisión — ejecución del 22 de diciembre de 2026

Chromium headless 143 con WebGL por SwiftShader, servidor Vite de desarrollo;
pasó tanto en 1440×980 (visor 1156×720 px) como en 390×844 emulado (visor
366×380 px), sin desbordamiento horizontal ni excepciones JS.

- Proyección ortográfica/frontal, lateral y superior; zoom que modifica el
  área proyectada; navegación sin modificar el borrador.
- Arrastre del gizmo X con ajuste a incrementos de 0,25; los campos numéricos
  conservan valores libres (2,13 de traslación, 30° de rotación, escala
  no uniforme 1,4 × 1 × 0,65).
- Guía visual de simetría; pincel sobre pieza transformada en ortográfica;
  historial restaura exactamente la instantánea y conserva la pose.
- Vista previa de colocación sin mutar el borrador, cancelación vía Escape;
  preferencias de proyección independientes A/B y persistentes al recargar.
- La navegación móvil usa eventos táctiles emulados; el gizmo y algunos
  gestos de precisión usan ratón incluso en ese viewport. No equivale a
  probar hardware móvil ni una pantalla táctil física.

## Recorrido artístico

El test forma un jarrón a partir de cilindro, pellizco, talla, estiramiento y
pulido; usa un cilindro como cortador para obtener una cavidad y comprueba
ocupación de fondo y paredes, vacío interior, y STL binario cerrado, con
orientación de caras consistente. Crea tres copias independientes y verifica
que no alteran el original; comprueba el corte oblicuo, la conservación del
número de celdas, y prueba agrupación, desagrupación y unión de un asa. El
recorrido independiente de arcilla libre prueba colocar sobre el plano y
crear material con tres pinceles, sin editar la contribución B.

La prueba controla integridad de geometría, estado e historial, no calidad
estética subjetiva ni exactitud dimensional de una pieza física. La validez
manifold por arista de un STL no sustituye el laminado, detección de
intersecciones o la prueba de impresión. No certifica rendimiento de GPU
real ni multiplayer.

### Resultados observados (22 de diciembre de 2026)

Compilación de producción de Vite servida estáticamente (sin HMR), Chromium
143 con SwiftShader. Arcilla libre: **OK** en escritorio (ratón) y móvil
emulado (eventos táctiles enviados por CDP), con colocación confirmada, añadir,
aplanar, estirar, deshacer/rehacer de cada trazo y recarga.

Cuerpo y cavidad del jarrón: **OK** en ambos viewports. Exportación de
72.448 triángulos (ratón) y 72.504 (toque); diferencia esperable entre
gestos discretos del ratón y del toque. Ambos STL superan las comprobaciones
de finitud, no degeneración, aristas compartidas por dos caras y orientación.

**Pendiente — exportación del corte oblicuo:** el corte XY al 50% de una
copia del jarrón hueco, rotada 15° en Z y escalada 1,1 × 0,9 × 1, pasa
previsualización/cancelación, confirmación, conservación exacta del número
de celdas, pose de los fragmentos, deshacer/rehacer y conservación del
original. En ambos viewports, al exportar un fragmento seleccionado, no
se descarga el STL y aparece «Acerca las esculturas hasta que se toquen y
formen un solo cuerpo». La investigación del código apunta al remuestreo:
`splitPiece` genera cada fragmento a partir de una búsqueda por vecindad
facial, pero elimina `baseSize` / `surfaceReference`; `selectionSurface`
solo conserva el campo local cuando `preservedClayData` está presente y
para las otras piezas usa `assemble`, que vuelve a muestrear la pieza
transformada y puede separar celdas. El test incluye conteo independiente
por conectividad local y continúa hacia la variante con asa, pero mantiene
un resultado fallido si alguna exportación del corte falla. No se ha
certificado el recorrido integral.

**Corrección posterior:** la exportación de una única pieza de arcilla editada
usa su malla local y su matriz de pose en vez de remuestrear en el mundo.
Mantiene la comprobación de conectividad y el preflight de impresión.
La nueva regresión `transformed thin cut fragments export the same local mesh
without world-grid resampling` comprueba ambos fragmentos del cilindro hueco
rotado y escalado, igualdad de índices respecto a la malla local, superficie
cerrada y STL no vacío. 9/9 pruebas de operaciones aprobadas. El recorrido de
navegador completo se está repitiendo; no se da por aprobado todavía.
