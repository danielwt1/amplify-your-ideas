# Shadowverse — dirección de experiencia de juego

La aplicación es un taller artístico cooperativo, no un dashboard. El jugador entra a crear y el resultado es una nueva obra nacida de sus aportes, no dos objetos mostrados juntos. Pintura y Escultura son modalidades independientes.

## Flujo

1. Menú con una escena de taller, nombre de Shadowverse, Continuar (si hay una modalidad registrada), Partida local y Ajustes.
2. Elección de Pintura o Escultura; inicialmente se abre el taller A/B local existente. Navegar nunca reinicia una obra. No presentar una sala real ni simular jugadores conectados.
3. Taller: superficie de creación dominante, HUD compacto, herramientas contextuales, acceso por teclado/ratón/táctil y guardado. El modo arcilla Manos prioriza interacción directa; las herramientas de precisión sirven para refinar.
4. Revelación: la obra final ocupa el escenario; comparar A/B, inspeccionar aportes, retocar, regresar y exportar son acciones secundarias.
5. Futuro: sala de 2–4 personas con Amplify, invitación, presencia real, preparación y revelación conjunta. Museo después del núcleo.

## Lenguaje visual

- Atmósfera de atelier al atardecer: carbón, bosque, arcilla, arena, papel y jade. Serif editorial solo en el menú y títulos de exposición; tipografía de sistema en el taller.
- Escena de fondo original, sin texto incorporado. El menú real es HTML accesible y la escena es decorativa. Usar una imagen WebP estática en esta fase para no abrir WebGL en el menú ni competir por recursos con el editor; considerar Three.js solo si aporta interacción medible.
- En el editor, mantener iconos propios, áreas táctiles de al menos 44 px en móvil cuando sea posible, contraste y foco visibles. Los colores de A/B son informativos, no modifican tintas ni materiales de la obra.
- Movimiento sutil (180 ms, respetar prefers-reduced-motion); sin animaciones que retrasen dibujar. Ajustes persistentes y pantalla completa donde el navegador la permita.
- No copiar la interfaz de un producto comercial. Referencias artísticas se traducen a jerarquía, herramientas accesibles y un espacio de trabajo propio.

## Implementación incremental

- Primera entrega: menú, selector, continuar y navegación por hash, ajustes, identidad visual compartida y pruebas de conservación. La variante local conserva borradores; no es un nuevo guardado separado.
- Siguiente: HUD de creación con inspector contextual, modo limpio y accesos rápidos consistentes entre pintura y escultura. Medir el área visible y mantener las pruebas del motor.
- Después: revelación escénica con cámara/luces, transición y exportación. No cambiar la geometría o la mezcla por motivos de presentación.
- Online: integrar con #18 y #44; estados de sala procedentes del backend, nunca decorativos.

## Criterios de aceptación

- El menú es la entrada por defecto; enlaces directos #taller/pintura y #taller/escultura funcionan.
- Regresar al menú, cambiar modalidad y continuar no eliminan los aportes ni regeneran resultados.
- Las opciones funcionan con teclado, se guardan y los editores ocultos no capturan sus atajos.
- El menú cabe en escritorio y permite desplazamiento sin corte horizontal en móviles pequeños.
- Probar en escritorio y móvil, registrar capturas/medidas; npm test y npm run build sin errores. Las pruebas del motor recorren enlaces directos.

## Pintura: cámara sobre mesa artística

- Una escena cenital de mesa realista, marco del papel y sombras propias del ambiente. El fondo se aproxima al acercar y tiene luz ambiental viva, sin movimiento sobre el papel o el HUD. La opción Movimiento reducido desactiva la animación; Alto contraste atenúa el fondo.
- Cámara de 50–300%: por debajo de 100% se ve el papel completo alejándose; por encima se inspecciona el área de dibujo ampliada. Rueda sobre papel/mesa, botones y gesto táctil existente. Los píxeles, coordenadas de trazo, capas y borradores permanecen independientes de la vista.
- Dentro del taller solo aparece el nombre de la modalidad, sin pestañas de cambio de modo. Para cambiar se vuelve al menú. Los enlaces directos siguen disponibles para QA y recuperación.
- El fondo es WebP original con capas CSS, no un mundo 3D navegable. Mantener el motor 2D y reserva de GPU para Escultura.
