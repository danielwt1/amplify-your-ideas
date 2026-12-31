# Validación del taller inmersivo

Referencias: #122 y #124. Base: `6f064194041c88849645b85d9b402b840304351c`.

## Cambios
- HUD contextual compartido por el taller local y online. Mismo motor y persistencia.
- Móvil compacto por defecto, escritorio con activación explícita.
- Tamaño útil calculado con las alturas reales, incluso si la cabecera online ocupa más de una fila.
- Ajustes rápidos y herramientas delegadas a los controles existentes.
- Accesibilidad: iconos con etiquetas, `aria-pressed`, `aria-expanded`, estado anunciado, objetivos táctiles de al menos 44 px y movimiento reducido.

## Comprobación
```sh
npm run build
npm test
npm run dev -- --host 127.0.0.1 --port 4196
SCULPT_URL=http://127.0.0.1:4196 SCULPT_BROWSER=/ruta/a/chromium python scripts/verify-mobile-dock.py
```

El script de navegador verifica dimensiones, acciones rápidas, modificar/deshacer, ajuste de pincel sin editar, y volver a los controles completos. No fue posible ejecutarlo aquí: el lanzador de Chromium existe, pero el binario `/usr/lib/chromium/chromium` no está instalado. No se afirman medidas visuales ni una prueba táctil exitosa. Las pruebas unitarias del presupuesto de altura prueban, por ejemplo, 630 px útiles con 844 px de viewport, 96 px de cabecera y 110 px de dock; con una cabecera online de 152 px quedan 574 px. Son cálculos, no capturas.

Pendiente antes de cerrar #122: prueba en iOS/Android reales, escritorio con WebGL y ronda online; comprobar la fluidez y que el dock no tape el visor. #124 conserva el resto de su alcance: miniaturas, ocultar/bloquear, alineación, favoritos y tutorial.

## Segunda iteración · objetos y presentación

- `tests/sculpt-object-state.test.mjs`: bloquear/ocultar grupos sin cambiar el archivo, selección excluida, aislamiento por sesión, alineación de centros conservando los offsets internos y rechazo de límites.
- `tests/sculpt-base-shortcuts.test.mjs`: recientes acotados, sin duplicados y restringidos a bases válidas.
- `scripts/verify-mobile-dock.py`: ahora también selecciona, bloquea, oculta, muestra y desbloquea una pieza, comprobando que la geometría guardada no cambia.
- Verificar manualmente en dispositivo real: crear tres figuras, agrupar dos, ocultar/bloquear el grupo, mover otra con ratón y dedo, alinear grupos, pulsar largo y doble toque solo en selección, moldear sin que aparezca el menú, probar favoritos después de recargar, fusionar, activar Presentar, interrumpir la órbita. Repetir en sala real, comprobar que la malla exportada es idéntica antes/después de la presentación, y probar movimiento reducido.
- Las miniaturas deben aparecer sin remuestrear ni congelar el visor. Si no hay malla asentada o falla la vista rápida, se mantiene el icono de la figura. Falta medir la latencia en un móvil real; la prueba Chromium no puede iniciar aquí por ausencia del binario.
- No se implementaron imanes de contacto entre superficies, respuesta háptica ni pantalla completa del sistema: requieren evaluación específica de interacción y compatibilidad.
