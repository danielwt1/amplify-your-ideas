# Cierre del taller: trazos, componentes y precisión

Complemento de [sculpt-journey.md](sculpt-journey.md), correspondiente a #26,
#28 y #33. Resultados de las pruebas de dominio del 22 de diciembre de 2026.

## Cambios

- Muestrear el trazo por distancia acumulada en el sistema local de la pieza
  conserva la separación entre sellos aunque cambie la frecuencia de eventos.
  Se aprovechan eventos coalescidos, se interpola la presión del lápiz y se
  evita depositar otro sello al repetir la coordenada. Terminar un gesto no
  transforma la presión cero del lápiz en intensidad máxima.
- Perder el contacto o saltar demasiado lejos rompe el trazo; no se crea un
  segmento por el aire entre superficies distantes. Un gesto cancela el
  estado no confirmado al perder foco. La intención de deshacer durante un
  trazo cancela el trazo en vez de consumir el historial anterior.
- Copiar/importar/duplicar valida el proyecto resultante antes de modificarlo.
  El taller online respeta el presupuesto adicional de bytes y celdas; la
  importación asíncrona captura el contexto del autor/sala y se descarta si
  deja de ser el mismo. Los editores ocultos, estados de vista previa y gestos
  activos no aceptan estas operaciones.
- La matriz de la guía de pincel se calcula a partir del radio y normal
  locales y el transform completo de la pieza. Una pieza escalada de forma
  no uniforme muestra una huella elíptica en el mundo, correspondiente al
  círculo local del pincel.

## Reproducción

```sh
node --test tests/brush-trail.test.mjs tests/sculpt-component-precision.test.mjs \
  tests/clay-engine.test.mjs tests/sculpt-operations.test.mjs tests/sculptor-workflow.test.mjs
```

33 pruebas pasaron en Node 24.24.0; 8 son nuevas. Se comparó un mismo recorrido
poligonal con eventos densos y dispersos: los sellos coinciden (tolerancia
numérica 1e-7) y el campo editable final del pincel estirar es exactamente
igual. Se comprobó el arrastre residual, la presión y la discontinuidad.

En la prueba de componentes, una base cilíndrica modelada se duplica tres
veces. Una copia se alisa, la segunda se corta y la tercera se une con un
asa. La original conserva su serialización exacta. Las mallas de los cuatro
resultados son válidas bajo `checkSurface`, y el STL de cada resultado es
idéntico byte por byte tras serializar y recargar el modelo editable.
Una prueba separada comprueba agrupación de copias, poses relativas, IDs,
buffers independientes, pegar en posición original, historial y rechazo
previo a mutación por límites locales y online.

La prueba de precisión verifica 32 puntos de la guía en una pieza con
traslación, rotación y escala 1,7 × 0,65 × 1,15: en el sistema local están
a radio 0,3 y desplazamiento normal 0,006 con error inferior a 1e-8. El
gesto reflejado genera el mismo campo local con y sin transformaciones y
se registra con una sola operación de historial; el siguiente detalle
asimétrico es independiente.

## Alcance

Los resultados se complementan con los recorridos anteriores de navegador
de `sculpt-journey.md` (jarrón hueco, precisión visual, ratón y móvil
emulado). Los casos nuevos de este documento son pruebas de dominio, no
una reejecución de dichos recorridos: en este entorno no está presente el
ejecutable Chromium. En concreto, no se verificó una sesión de Amplify
real ni hardware táctil/trackpad físico, ni se realizó una impresión
física. Esas validaciones no deben darse por hechas.
