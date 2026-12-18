# Regresión de navegador del taller de escultura

## Ejecución reproducible

Verificar primero las pruebas de dominio y generar la compilación de producción:

```bash
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4196 --strictPort
```

En otra terminal, disponer de Python 3, Playwright, Pillow y una instalación de Chromium. El script usa el Chromium de Playwright por defecto; si existe otra instalación, seleccionarla mediante `SCULPT_BROWSER`.

```bash
python -m pip install playwright Pillow
python -m playwright install chromium
python scripts/verify-sculpt-workshop.py
```

Variables opcionales:

- `SCULPT_URL`: URL del servidor local (por defecto `http://127.0.0.1:4196/`).
- `SCULPT_BROWSER`: ruta al ejecutable de Chromium.
- `SCULPT_TEST_ARTIFACTS`: carpeta de capturas de la prueba y, si se produce un fallo, del estado en que ocurrió.

El argumento `--suite baseline|advanced|mobile|all` permite ejecutar casos concretos. Cada caso abre un contexto de navegador independiente, sin reutilizar datos de partidas anteriores.

## Cobertura

| Caso | Evidencia automatizada |
|---|---|
| Pintura y relieve | Se comparan los píxeles de los aportes y sus vistas previas; se abre el visor del relieve. |
| Unión A/B (#25) | Con una separación inválida se comprueba que siguen visibles píxeles de arcilla en el visor, los aportes conservan sus datos y el STL está deshabilitado; al restablecer un encaje válido se descarga un STL binario con cantidad y longitud coherentes de triángulos. |
| Pinceles y cámara | Se comparan borradores de localStorage antes y después de los gestos de edición, de cámara, simetría y deshacer/rehacer. |
| Copia y grupos | Se verifican identificadores distintos, geometría conservada, modificación independiente, agrupación y restauración del historial. |
| Corte y unión local | Vista previa y cancelación conservan las piezas, la confirmación produce nuevas piezas y se verifica el historial y la recarga. |
| Móvil | Se controla el desbordamiento horizontal a 390 px, la revelación A/B, la edición táctil, zoom y vista superior sin cambios accidentales del modelo. |

La regresión de la unión inválida se ejecutó también contra la compilación anterior al cambio (PR #23) y detectó correctamente la desaparición del modelo con **0 píxeles de arcilla** en escritorio y móvil.
## Resultado de la iteración

- 30 pruebas de dominio aprobadas; TypeScript y Vite compilaron correctamente (advertencia no bloqueante: chunk del visor de 618 kB).
- Chromium escritorio y táctil a 390 px: la unión inválida mantiene 13.027 y 2.437 píxeles de arcilla respectivamente; la unión válida descarga un STL binario de 10.064 triángulos. Pintura y relieve conservan su flujo.
- Taller avanzado: seis pinceles, navegación, simetría, historial, copia independiente, grupos, corte, cancelación, montaje, exportación de selección, diferencia con conservación del cortador y recarga aprobados. Un corte de arcilla deformada produjo nueve fragmentos conectados; se verificó conservación exacta de ocupación y de la pieza original.
- Taller táctil: gesto de pincel, cámara, zoom y vista superior sin alteración accidental ni desbordamiento horizontal.

La prueba valida el flujo automatizado, no una sesión artística humana, FPS ni una impresión física. El corte opera por ejes locales; quedan pendientes cortes arbitrarios y tratamiento de microfragmentos. Véase [medición del motor](clay-engine.md).

## Interacción rápida del taller

- Clic derecho breve abre la paleta junto al puntero; arrastrar con el botón derecho conserva la órbita de cámara. La rueda controla zoom y el botón central desplazamiento.
- Q abre/cierra la paleta. 1–6 seleccionan los seis pinceles; G/R/S seleccionan mover/girar/escalar, N navegación y F encuadre. Mantener Espacio con el visor enfocado activa la navegación temporal.
- El botón contextual del visor permite abrir la misma paleta en pantallas táctiles. Escape y un clic fuera cierran sin editar la arcilla detrás.
- El cursor de añadir/tallar corresponde al radio de la huella del casquete en función de intensidad y caída. El alisado admite una región central más sensible; los trazos sin cambios informan al usuario. Al fallar un trazo se restaura la geometría anterior; se cancela la actualización de malla pendiente al cambiar escena o deshacer.

Resultado de la revisión: 31 pruebas de dominio, compilación y cinco escenarios de navegador aprobados (A/B escritorio, A/B móvil, taller avanzado, paleta rápida y taller táctil). Los seis pinceles modificaron la geometría en el recorrido de prueba. El corte de la arcilla deformada conservó exactamente el material en 12 fragmentos; sigue pendiente controlar microfragmentos.

## Fusión artística

La suite `--suite artistic` prueba composición de pintura, fusión híbrida (dos balances), orgánica, STL distintos, edición de la nueva escultura y restauración de preferencias. El caso de separación de #25 se ejecuta en el modo explícito de encaje manual. Las seis suites de navegador y 37 pruebas de dominio aprobaron en la revisión. El corte de arcilla deformada preservó 11 fragmentos conectados; el control de microfragmentos sigue pendiente. Véase [fusión artística](artistic-fusion.md).
