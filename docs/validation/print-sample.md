# Shadowverse — Prueba física pendiente (#5)

## Fixture reproducible

En el taller Escultura: A aporta un cilindro de 2 × 0,45 × 2 y B un
cono de 1,5 × 1,5 × 1,5. Fusión orgánica, fuerza 0,65, altura STL 65
mm. El motor coloca ambos aportes en contacto; se eligió un cono con
base amplia sobre un cilindro, en vez de un contacto de punta a punta,
para reducir el riesgo de una costura frágil.

```sh
npm ci
node scripts/prepare-print-sample.mjs /tmp/shadowverse-print
```

El script llama las mismas funciones de fusión, preflight y STL que el
taller. Produce STL, informe JSON y los borradores individuales A/B
que pueden importarse al taller. Es un ejemplo generado por Shadowverse,
no un modelo descargado ni una escultura ya impresa.

| Medición del archivo generado | Resultado |
| --- | --- |
| Altura / ancho / fondo | 65 / 68,80 / 68,80 mm |
| Caras | 96.124 |
| Volumen geométrico (no consumo de filamento) | 90.992,75 mm³ |
| Conservación de muestras remuestreadas A / B | 100% / 100% |
| Raíces de arista refinadas | 47.157 |
| Muestras de transición | 164 |
| Área con normal descendente >45° (indicador, no soporte calculado) | 0,42% |
| Preflight | Aprobado: cierre, orientación, volumen positivo y coordenadas finitas |
| SHA-256 STL | fc3e47044e01a952bf0842b4e1cff5652d2b6c874ee50bc2bec137c2aeaec133 |

Las muestras remuestreadas no representan el volumen físico exacto.
El preflight no comprueba autointersecciones, estabilidad, anchura de
paredes, adherencia, soportes ni parámetros de una máquina concreta.

## Protocolo para terminar #5

1. Abrir el STL en el laminador de la impresora real, con el perfil
   recomendado por su fabricante y el material elegido. Confirmar
   unidades en mm, base sobre la cama, escala 100% y que la geometría
   no tenga reparaciones automáticas inesperadas.
2. Revisar vista por capas, especialmente unión y punta; confirmar
   sección continua en la costura y ausencia de paredes/segmentos
   que el perfil no pueda fabricar. Revisar soportes y adherencia.
3. Guardar captura de vista laminada, perfil (modelo de impresora,
   boquilla, material, altura de capa, paredes y relleno), estimación
   de tiempo/material y advertencias. No usar una receta universal.
4. Imprimir bajo supervisión habitual. Medir ancho, alto y fondo con
   regla o calibrador; fotografiar la costura, la superficie y ambas
   vistas de la pieza. Registrar fallos, reparaciones y desviación.
5. Reproducir la orientación de luz de la demo con una fuente real;
   documentar foto frontal y lateral y comprobar que ambas aportaciones
   permanecen reconocibles. Las sombras físicas dependen de la luz;
   no implican reproducción exacta de siluetas.
6. Adjuntar las evidencias a #5. Solo cerrar después de verificar la
   pieza física y las condiciones de fabricación.

Estado: STL y preflight reproducibles, laminador e impresión pendientes.

Comprobación de interfaz: servir `npm run preview -- --port 4196` y
ejecutar `SCULPT_BROWSER=/ruta/chromium python scripts/verify-print-sample.py /tmp/shadowverse-print`.
En Chromium, cargando los dos borradores, seleccionando fusión orgánica
y altura 65 mm, «Comprobar STL» y «Descargar STL» produjeron exactamente
el SHA-256 del fixture CLI. Aprobado en escritorio. Las regresiones de
fusión reconocible y aportes pasan también en escritorio y móvil.
