# Validación · herramientas directas, malla y secciones

Base: main 94ea308400b5b16542c2527292029f6107046586.

## Cambios
- Una bandeja canónica desplazable: izquierda en PC, debajo del visor en móvil. El modo inmersivo no oculta herramientas. Gestos de manos, pinceles, montaje, historial y cámara con acceso directo; los ajustes especializados siguen siendo contextuales.
- Malla superpuesta sobre la geometría existente de la pieza activa (solo visual, no altera archivos).
- Secciones paralelas equidistantes (3–8), sobre el mismo sistema local; el corte normal de dos partes mantiene su posición y conservación configurables. Una confirmación crea fragmentos independientes y una entrada de historial. No se garantiza el acabado analítico exacto luego de un corte volumétrico.
- Museo: solo WASD para teclado; las flechas no se capturan para caminar. Gesto de cámara y controles táctiles existentes se mantienen.

## Pruebas
- `npm run build`
- `npm test` (incluye particiones de cilindro transformado y esfera diagonal; comprueba conservación exacta de celdas, independencia, mallas cerradas y límites; prueba de WASD).
- `SCULPT_URL=http://127.0.0.1:4196 SCULPT_BROWSER=/ruta/chromium python scripts/verify-mobile-dock.py`
- Prueba manual adicional: en 1440×980 y 390×844, comparar altura y scroll del visor, activar/salir del modo inmersivo, crear cilindro, activar Malla sin cambiar la versión guardada, cambiar a Estirar con manos, seleccionar 4 secciones Y, previsualizar y confirmar, mover un fragmento y deshacer dos veces. Abrir museo, probar WASD y comprobar que las flechas no mueven. Repetir en sala real.

No hay binario Chromium instalado en este entorno; no se ejecutó la regresión de navegador ni se obtuvieron capturas/medidas reales. Pendiente prueba de interfaz y táctil. No incluye edición poligonal por cara/arista/vértice, anillos de topología editables ni retopología de cuadrángulos.
