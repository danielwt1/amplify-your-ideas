# Validación de la beta de Shadowverse

## Guardado y trabajo por piezas

La prueba en Chromium creó las pinturas, mezcló sus trazos, suavizó el contorno y abrió el relieve. Después de recargar, ambos originales y la mezcla volvieron a abrirse. Se deshizo un trazo que ya estaba guardado y se verificó que el otro lienzo conservó sus trazos.

En Escultura, el taller A creó un cuerpo y añadió un cilindro. Se aisló el cilindro, se moldeó, se trasladó, se rotó y se escaló. Tras recargar, se talló de nuevo y se deshizo el trazo. Se verificó que el cuerpo mantuvo su geometría y que el cilindro conservó su posición. Un segundo navegador creó y talló otra pieza y la transfirió por archivo al taller B. Se inspeccionaron las vistas frontal, lateral y la comparación A/B antes de fusionar.

La prueba encontró un encaje inválido en el conjunto rotado. Al corregir la orientación y ajustar la separación, el visor permitió exportar una sola malla. La versión redondeada se exportó desde la geometría mostrada.

![Comparación visual de pintura y escultura con y sin suavizado](comparacion-bordes.jpg)

## Laminado del modelo fusionado

- [STL de prueba de la fusión redondeada](shadowverse-fusion-redondeada.stl)
- Dimensiones medidas en el STL de **111,31 × 97,42 × 80,00 mm** y **6040 triángulos**.
- CuraEngine 5.0.0, perfil Ender 3, altura de capa de **0,20 mm** y dos líneas de pared de **0,40 mm**. Las trayectorias del archivo incluyen paredes interiores, exteriores y soportes.
- **400 capas con extrusión** y **315 con trayectorias de soporte**. La capa 121 ilustra el laminado del modelo.
- Pendiente de #5. Imprimir la muestra y comprobar la unión física y el retiro de soportes.

![Trayectorias de pared, relleno y soporte de la capa 121, extraídas del G-code generado por CuraEngine](laminado-cura.jpg)
