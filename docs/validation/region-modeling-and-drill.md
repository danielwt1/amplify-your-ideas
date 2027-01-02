# Regiones de malla, unión, escala y perforación
Base: main 0549aacb0105d17503cbb3e680e7ffdecebac48e.

- La malla de la selección es automática; sin botón interruptor ni cambios al guardar.
- Cuadrículas de 1–9 celdas sobre una cara local. Multiselección, resaltado, arrastre vertical y controles extraer/hundir. Malla volumétrica, no edición poligonal libre.
- Unión, resta e intersección visibles junto a la selección. Vista previa y confirmación preservadas.
- Escala uniforme alrededor del centro de la selección, límites 0.1–8 y límites de posición existentes.
- Perforación por secciones estrechas del cilindro; mantiene la prueba final de pertenencia, simetría y límites del volumen. No vuelve a procesar muestras de una perforación ya realizada; guía visual suspendida durante gesto y remallado. No se varía la resolución o la geometría exportada por rendimiento.

## Pruebas
- Pruebas de regiones: selección sin editar, incremento exacto de 27 celdas, receso reversible de 3 capas, 2 regiones en esfera, exportación y lectura, conectividad y malla cerrada.
- Prueba de equivalencia de perforación: dirección axial, diagonal, simetría y signo negativo contra referencia exhaustiva.
- Escala proporcional: centro, proporciones, offsets y rechazo de límites.
- Microbenchmark local Node.js, 12 mediciones alternadas tras 4 calentamientos: esfera 4×4×4, rejilla 96×96×96, perforación diagonal, radio .23, fuerza .83, suavidad .4; anterior 7.77 ms, nuevo .71 ms de mediana. Se comparó el código de main y se comprobó igualdad de celdas en todas las repeticiones. Solo mide la modificación del volumen, no extracción, GPU, guardado ni FPS.
- `npm run build`, `npm test`.
- `SCULPT_URL=http://127.0.0.1:4196 SCULPT_BROWSER=/ruta/chromium python scripts/verify-region-tools.py` (escritorio y móvil). Probar arrastre de región, escala, integración y deshacer; repetir en sala real. Probar varias perforaciones en piezas grandes y comparar benchmark=1 en las herramientas del navegador.
- Sin binario Chromium local. No se afirman capturas, medidas de interfaz, pruebas táctiles ni rendimiento real WebGL. Queda pendiente verificar experiencia física y explorar retopología por caras/aristas y extrusión normal arbitraria.
