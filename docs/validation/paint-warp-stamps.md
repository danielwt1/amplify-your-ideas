# Pintura P2 — deformación por esquinas y sellos propios (#63)

## Uso en el taller local

- Seleccionar una zona (rectángulo o lazo libre). Pulsar **Deformar esquinas** y
  arrastrar un vértice del contorno; la esquina se mueve independientemente
  de las demás. La vista es previa hasta soltar el puntero; Escape cancela el
  gesto pendiente. El resultado queda como una entrada de historial.
- En la misma barra de selección, abrir **Sellos propios** y **Guardar
  selección**. El contenido y su transparencia forman un sello de hasta
  128×128, conservando las proporciones. Elegir un sello, ajustar el tamaño y
  pulsar **Estampar**; cada clic o toque coloca una copia en la capa activa
  con vista del sello bajo el puntero. Escape o **Terminar sellos** sale de
  ese modo. Guardar hasta seis sellos por autor, en este dispositivo;
  eliminar un sello de la paleta no borra las estampas de obras existentes.
- Ambas funciones están disponibles en talleres locales. No se exponen
  las paletas de dibujos locales dentro de una sala online.

## Decisiones de implementación

Deformación bilineal: cuatro esquinas convexas, sin pliegues ni
auto-intersecciones, restringidas al lienzo. El muestreo inverso evita
agujeros de rasterización y el color usa interpolación de alfa
premultiplicado para no contaminar bordes transparentes con RGB oculto.
El bloque se rasteriza antes de limpiar la zona fuente; la vista previa
y la reconstrucción comparten el mismo algoritmo. Un campo opcional
`warp` en la transformación de región preserva el borrador v1 y permite
validar y reconstruir movimientos antiguos sin migración.

Los sellos conservan un bloque RGBA limitado en una paleta local. Cada
copia utiliza la operación existente de pegado de región, autónoma del
original; no introduce dependencias entre borradores ni un nuevo tipo de
operación. Se limita a 6 sellos por autor, máximo 128×128 por sello. No
constituye un pincel continuo de patrón ni importación de archivos.

## Verificación

```sh
node --test tests/paint-warp-stamps.test.mjs tests/paint-region.test.mjs \
  tests/painting-draft.test.mjs tests/paint-layers.test.mjs
npm run build
```

12 pruebas de dominio aprobadas (4 nuevas) y compilación TypeScript/Vite
correcta. Casos: inversión de malla convexa en ambas orientaciones,
trapezoide extremo, rechazo de pliegues y fuera de límites, identidad
pixelar, transparencia sin halo RGB, repetición determinista, persistencia
de operaciones y de historial, compatibilidad afín y validación de paleta.
Una medición orientativa en Node del rasterizado de una selección casi
completa 512×512 (510×498 de destino) tardó 40-43 ms después de calentar el
motor; no es una medición de fluidez visual ni de hardware móvil.

No se reejecutó el taller en Chromium porque el binario no está presente
en el entorno. El uso de los nuevos controles, su comodidad visual y las
pruebas reales de dispositivo quedan por verificar.

## Pendientes de #63

- Edición vectorial retroactiva de nodos.
- Resolución raster nativa superior a 512 y migración/presupuesto de memoria.
- Combinación explícita de capas dependientes de mezcla sin cambiar apariencia.
- Lápiz y GPU físicos, latencia móvil de gama media.
- Comprobar las funciones nuevas en navegador y determinar si se habilitan
  también en salas online.

No cerrar #63 como completamente implementada.
