# Shadowverse — dirección de experiencia de juego

La aplicación es un taller artístico cooperativo, no un dashboard. El jugador entra a crear y el resultado es una nueva obra nacida de sus aportes, no dos objetos mostrados juntos. Escultura es el único modo visible en la experiencia actual; Pintura se conserva como modo histórico compatible.

## Flujo

1. Menú con una escena de taller, nombre de Shadowverse, Continuar taller (si hay una escultura registrada), Nueva partida, Unirse a partida, Taller libre y Ajustes.
2. Taller libre abre directamente Escultura A/B; Nueva partida configura Escultura sin selector de modalidad. Navegar nunca reinicia una obra. No presentar una sala real ni simular jugadores conectados.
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


## Partidas: preparación del flujo online

- **Taller libre** abre las dos modalidades A/B locales; Continuar taller recupera la última modalidad. La configuración online nunca borra ni reutiliza los aportes locales.
- **Nueva partida** permite configurar Pintura/Escultura, 2/3/4 jugadores, privacidad y creación a ciegas. Se guarda una preferencia local versionada (`shadowverse-match-setup-v1`), no una entidad de sala.
- **Preparación de sala** presenta capacidad prevista, modalidad y opciones. Antes de integrar el backend no hay jugadores conectados, plazas ocupadas, ID de sala ni enlace generado. Copiar e iniciar permanecen deshabilitados.
- **Unirse** acepta código alfanumérico de 6–12 caracteres o una invitación de este origen con ruta `#unirse?codigo=ABC123`. La validación del formato es local y no afirma existencia, acceso o capacidad de la sala. El enlace directo abre el formulario, nunca un taller sin autorización.
- Separar configuración de sala de su estado autoritativo: la futura integración de #18 (crear sala, invitar, entrar, capacidad, identidad y reconexión), #19 (aportes), #20 (fusión N) y #21 (rondas y revelación) deberá sustituir la vista de preparación por datos reales. Privacidad pública requerirá descubrimiento y autorización; a ciegas exigirá aislamiento del aporte hasta fijar la ronda. Los códigos de ejemplo no son invitaciones activas.

### Inicio de ronda online

La sala empieza automáticamente cuando se ocupan todas las plazas. Si hay al menos dos jugadores, el anfitrión puede elegir «Iniciar ahora» para cerrar las plazas vacías y comenzar antes. Esta regla se anuncia antes de crear o unirse a la sala y durante la espera. El enlace de invitación rellena el código; el jugador confirma la entrada antes de ocupar su plaza. El backend decide el cambio de fase; el cliente no simula el inicio.
