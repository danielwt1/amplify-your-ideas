# Pintura expresiva y capas — #30 / #29
- Herramientas contextuales sobre el taller existente (#16). Cuatro trazos: duro, suave, lápiz, marcador. Opacidad por gesto (no se multiplica al cruzar muestras); presión de lápiz, filtro de suavizado, diámetro y previsualización de huella. El borrador actúa sobre la capa activa; el relleno respeta conectividad y tolerancia RGBA. El cuentagotas toma el color de la composición visible.
- Zoom 100–300% por autor y herramienta Desplazar (H), con vista desplazable y canvas interno fijo 512². La navegación no toca los píxeles ni el historial.
- Hasta 12 capas por autor, con nombres, bloqueo, visibilidad, opacidad, orden, eliminación recuperable y selección activa. Cada capa tiene su propio canvas de trabajo y sus trazos editables. Historial local por autor (30 estados de undo/redo, incluye metadatos); guarda y recupera las capas, preferencias de herramienta e historial. Se deduplican operaciones al persistir; si se supera la cuota local, se conserva el proyecto sin historial y se avisa al usuario. Los borradores v1 anteriores se convierten en una sola capa sin modificar sus trazos. El formato extiende v1 con layerProjects y preferences; no garantiza apertura de proyectos multicapa en versiones antiguas.
- La composición y el relieve consumen el canvas visible, sin menús ni capas ocultas. La selección del cuentagotas no cambia las marcas. Un gesto cancelado no confirma el trazo.
- Selección rectangular de la capa activa: arrastrar un área, mover, rotar, escalar, duplicar, copiar/pegar entre capas del mismo autor. Confirmar o cancelar la vista previa independiente del canvas; no se incluyen controles ni capas ocultas en la mezcla/relieve. El portapapeles es de sesión y por autor; la selección no es vectorial ni de contorno libre. Atajos V, Ctrl/Cmd+C/V/D/Z, Ctrl/Cmd+Shift+Z o Y. No se implementa colaboración remota en esta entrega.

## Reproducción
```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4196
# en otra terminal (Python Playwright, Pillow, Chromium; SCULPT_BROWSER opcional)
python scripts/verify-paint-brushes.py
python scripts/verify-paint-layers.py
python scripts/verify-paint-selection.py
python scripts/verify-sculpt-workshop.py
```
La vista de escritorio (1440×980) ofrece papel de 664×664 desde y=155 px; móvil (390×844) de 366×366 desde y=131 px. Los controles extendidos aparecen bajo Ajustes y Capas, no ocupan espacio del lienzo de forma permanente. El límite de historial no limita cantidad de trazos guardados; el límite de almacenamiento del navegador sigue aplicando.
