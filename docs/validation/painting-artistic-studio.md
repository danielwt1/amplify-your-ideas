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
