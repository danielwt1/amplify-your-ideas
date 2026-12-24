# Respuesta del taller a ratón y coste de escena (#31, #35, #66, #100)

Feedback de usuario: añadir arcilla y modificar piezas produce lag; los gestos de
Manos requieren demasiado recorrido cuando se utiliza ratón.

## Cambios

- La geometría asentada de cada pieza visible se retiene al reconstruir la
  escena si forma, dimensiones, rejilla, ocupación y referencia son iguales.
  La identidad de los buffers es válida porque el modelador sustituye los
  buffers al editar; pose, selección, material y nombre no afectan la
  extracción. Se libera la geometría de piezas que desaparecen o cambian.
  Una malla interactiva no se identifica como asentada; la siguiente
  actualización completa recupera la representación de calidad.
- Radio, intensidad, suavidad, profundidad, simetría, modo de manos y
  sensibilidad actualizan opciones en el visor sin recalcular la fusión ni
  las mallas. No alteran geometría ni historial.
- Cursor de precisión y colocación se actualiza con el último evento por cuadro,
  sin eliminar muestras de los trazos. El gesto de manos conserva su propia
  cola; el cursor cambia entre agarrar y arrastrar.
- Worker de manos entrega posiciones en unidades locales definitivas. La
  transformación uniforme y las normales se calculan fuera del hilo UI;
  conserva valores de posición Float32 de escala seguida de traslación.
- Respuesta del ratón 0,5×–2,5×, valor inicial 1,5×. Amplifica desplazamiento
  local del gesto, no fuerza ni resolución. Pen/tacto mantienen su
  comportamiento; volver al punto inicial no altera la geometría. Se añade
  recordatorio de cámara con botón derecho y rueda.

## QA

```sh
node --test tests/sculpt-interaction.test.mjs tests/hand-deformation.test.mjs
npm test
npm run build
python scripts/verify-sculpt-interaction.py
```

El último script requiere servir preview en localhost:4196 y Chromium con
WebGL. Activa benchmark=1 y comprueba que variar sensibilidad/radio/modo
no crea entradas de extracción, añadir una segunda primitiva solo crea una
malla nueva y cambiar de herramienta no reconstruye las anteriores.
No se ejecutó en hardware real en este entorno: falta binario Chromium usable.

En equipo físico repetir el jarrón y dos conos con cilindro,
comparar respuesta 1× y 1,5× (y 2,5× si hace falta), añadir/tallar durante
10 s, orbitar, deshacer y recargar. Confirmar escritorio y móvil, y
ejecutar `scripts/benchmark-sculpt-browser.py` según la
[guía de aceptación](sculpture-real-device.md). Registrar hardware, FPS
(callbacks), actualizaciones/s, p50/p95, memoria y observaciones.
No afirmar que el lag está resuelto: los pinceles de precisión todavía
aplican el campo y extraen la malla en el hilo principal; la finalización
de Manos puede requerir cálculo síncrono si el worker aún no ha terminado.
El siguiente paso, condicionado por medición real, es remallado de precisión
en worker con colas coalescidas y versiones, respetando raycast, cancelación,
historial y exportación exacta. No se redujo resolución ni se cambió el STL.
