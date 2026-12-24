# Navegación táctil en Escultura

## UX y comportamiento

- Un dedo sobre la pieza con un pincel activo modifica el material;
  arrastrar fuera de la pieza orbita sin cambiar de herramienta.
- Con pinceles, dos dedos rotan la vista y permiten acercar/alejar con
  pellizco. Si había un trazo abierto al aparecer el segundo contacto,
  se revierte ese trazo no confirmado y se conserva el historial previo.
  No se vuelve a esculpir mientras quede un dedo de esa sesión.
- En Navegar o en el resultado, un dedo gira; dos desplazan y hacen zoom.
  Se conserva esta modalidad de pan y la navegación con ratón/teclado.
- Manos conserva el modelado de dos contactos como opción explícita,
  inicialmente desactivada. Ambos contactos deben caer sobre la misma pieza
  para moldear; de otro modo se utiliza cámara.
- Se ignoran contactos adicionales a dos y contactos adicionales mientras
  se arrastra un gizmo. Cancelación/blur limpian el estado de toque.
- La pista táctil contextual está junto al visor y no intercepta eventos.
  En móvil, el taller individual usa altura de 58 dVH, limitada entre
  300 y 560 px (frente a 45 dVH antes). Ejemplo CSS a 390 × 844:
  aproximadamente 490 px de alto, frente a 380 px; sin medición real
  de viewport dinámico o de anchura en el ejecutor actual.
- No cambia el motor geométrico, los formatos de archivo, Amplify o el
  aspecto de las obras. El cambio del visor compartido también alcanza
  la vista de composición y el relieve.

## Pruebas

```sh
node --test tests/sculpt-touch.test.mjs
npm run build
npm test
npm run dev -- --port 4196
python scripts/verify-sculpt-touch-camera.py
python scripts/verify-hands-multitouch.py
```

Las pruebas Node ejercitan el enrutador de contacto y el OrbitControls
real de Three.js con cámara perspectiva y ortográfica mediante un DOM
mínimo, incluyendo giro, zoom y transición de dos a un dedo.
El script CDP verifica píxeles del visor, borrador idéntico durante la
navegación, pincel posterior y deshacer. El script de Manos ahora opta
explícitamente por el moldeado multitáctil.

Pendiente de ejecución del navegador: en el ejecutor `/usr/bin/chromium`
es un lanzador sin binario Chrome. Validar en Android Chrome, iOS Safari
y escritorio, incluida cancelación al cambiar de aplicación y trabajo
en partida online. Registrar la aceptación de dispositivo en #66/#100.
