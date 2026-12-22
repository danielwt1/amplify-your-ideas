# Curvas confirmadas y fusión de capas dependientes (#63)

Con la pluma activa, el selector **Editar curva** enumera los trazos
vectoriales de la capa activa. Se pueden modificar cuatro nodos de una curva
existente sin perder estilo, posición en el historial ni operaciones
posteriores. La guía es una vista de los nuevos nodos; al guardar se
reconstruye el raster completo de la capa, incluidos trazos dependientes.
Un objeto esperado impide aplicar una edición obsoleta tras undo/redo
o cambio de capa. El cambio, si existe, forma una sola operación reversible.

La fusión de capas normales combina el par; si alguna usa un modo de
mezcla dependiente del fondo, se solicita confirmación para aplanar todo
el prefijo desde el fondo hasta esa capa. No se incluyen capas ocultas
o bloqueadas. El candidato se renderiza antes de modificar el historial
y se comprueba la diferencia del resultado visible en RGBA premultiplicado
(tolerancia máxima de una unidad de 8 bits). Si cambia la apariencia más
allá de esa tolerancia se rechaza sin mutación. La combinación rasteriza
esas capas deliberadamente y es reversible mediante deshacer.

```sh
node --test tests/paint-layers.test.mjs tests/painting-draft.test.mjs
```

Pruebas de dominio: sustitución inmutable, preservación de estilo y orden,
deshacer/rehacer, persistencia, selección obsoleta, restricciones de mezcla
y tolerancia. No se ha ejecutado prueba visual nueva en Chromium (binario
ausente); la previsualización de la curva es una guía, no replay en vivo.
La migración a raster nativo >512 queda pendiente: exige cambios de
coordenadas, memoria, formatos de borrador y transporte, y no se confunde
con exportación a resolución superior.
