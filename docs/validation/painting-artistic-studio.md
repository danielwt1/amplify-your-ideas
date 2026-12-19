# Iteración de pintura artística (#50–59)

Diseño: se mantiene el papel primero y el panel contextual de
STUDIO-DESIGN.md. Paleta y controles avanzados en el desplegable
Ajustes; herramientas adicionales en la tira de iconos. El resultado
tiene controles propios de retoque. Todas las operaciones siguen siendo
locales A/B; sin salas ni multiplayer.

## Alcance

- #50: 36 muestras permanentes, HEX/RGB/HSL sincronizados, secundarios,
  intercambio, favoritos y recientes persistentes. Degradado lineal o
  radial de dos colores sobre la capa activa.
- #51: seis estilos procedurales, no simulación física. Tinta elíptica,
  acuarela y aerógrafo radiales, óleo, pastel y carboncillo por
  dispersión determinista. Flujo, textura, dureza (pinceles suaves) y
  opacidad. Presión existente. La precisión de presión depende del dispositivo.
- #52: difuminado y mezcla de pigmento local sobre la capa activa,
  promedios premultiplicados con cobertura alpha conservada. No simula
  difusión física ni arrastre direccional húmedo. Historial por gesto.
- #53: lazo de máscara poligonal, compatible con copia, giro, escala,
  duplicación, movimiento y recarga; falta deformación de malla libre.
- #54: simetría de pincel horizontal, vertical, doble y radial de cuatro
  sectores, evita dobles sellos en centro. No guía visual ni pluma de
  nodos todavía; no simetriza relleno ni formas.
- #55: influencia relativa B en áreas solapadas; media, multiplicación
  y trama. Píxeles exclusivos de cada aportación permanecen intactos
  antes del suavizado. Composición original o reenmarcada.
- #56: capa de retoques independiente con pincel, color, borrador de
  retoques, historial, restablecimiento y persistencia. Orígenes A/B
  intactos. Mapa amarillo donde existe retoque, sin atribuir autoría.
  No permite borrar material de A/B desde el resultado; es no destructiva.
- #57: PNG transparente A/B o conjunto, 512 original, 1024/2048
  remuestreados (no dibujo nativo de alta resolución). El mapa no se
  exporta. Hace falta render de mayor resolución para detalle nuevo.
- #58: duplicación de capas y modos normal/multiplicar/trama/superponer.
  No se incluyen curvas editables, fusión destructiva, sellos o clonación.
- #59: profundidad de relieve ajustable y STL de 80 mm de ancho desde
  la superficie mostrada, bloqueado por preflight si inválido. No
  equivale a escultura libre ni certifica impresión.

## Validación

`npm run build`, `npm test` (86 pruebas), incluidas conversiones de
color, simetría, mezcla y pigmento. En Chromium, regresión original de
pinceles en escritorio y móvil; lienzo A de 664 × 664 px en 1440 × 980
y 366 × 366 px en 390 × 844. Nueva prueba `scripts/verify-paint-studio.py`
verifica paleta, seis pinceles, persistencia, simetría, degradado,
retoque y mapa, PNG 1024 y STL de relieve. No se afirma completitud de
las historias; faltan pruebas específicas de lazo, presión real,
diferenciación artística, latencia/almacenamiento y funciones P1.

## Cierre de iteración (19 diciembre)

- Selección afín: giro, escala, estiramiento horizontal, inclinación,
  reflejos X/Y y lazo comparten matriz de vista previa, hit-test y replay.
  No es una deformación de malla por vértices.
- Pluma cúbica: cuatro puntos editables antes de aplicar; guía y nodos
  no se rasterizan. Tras confirmar queda una operación reproducible,
  no un documento vectorial con nodos editables retroactivamente.
- Clonación mediante origen elegido en la capa activa; cada gesto lee
  una instantánea de esa capa y no modifica la muestra durante el gesto.
- Combinar abajo rasteriza dos capas visibles, desbloqueadas y de
  mezcla normal; no se ofrece para capas que dependan de otras mezclas.
- Exportación 1024/2048 reconstruye las capas de trazos y formas a
  resolución de salida; capas con relleno, pigmento, clonación o edición
  raster se remuestrean a partir de los píxeles originales. La composición
  vuelve a calcularse a la resolución de salida. Fondo transparente o papel.
- El relieve admite altura por oscuridad, claridad o silueta, profundidad,
  y muestreo fino independiente de la pintura; STL sigue validado.
- Guías de simetría únicamente en el lienzo activo durante el pincel.

Pruebas: `scripts/verify-paint-studio.py` y
`scripts/verify-paint-advanced.py` en Chromium 1440×980 y 390×844,
con software WebGL y Canvas 2D no acelerado, verifican persistencia,
originales, exportación PNG/STL, lazo, pluma, clonación, transformación
y composición de capas. La presión física requiere un dispositivo real.
Pendientes fuera de este incremento: deformación por malla, edición
retroactiva de nodos, sellos/patrones personalizados, máscaras/capas
raster de resolución nativa superior a 512 y validación con GPU real.
