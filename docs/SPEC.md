# Shadowverse

**AWS Amplify Your Ideas · Personal Expression · `#personal-expression`**

## Experiencia

Para personas que quieren crear y compartir una pieza visual sin saber modelar en 3D. El gesto creativo es dibujar dos siluetas que se descubren al iluminar la misma escultura desde dos direcciones perpendiculares. En la demo, el autor dibuja, inspecciona el resultado y lo exporta. Una pieza impresa y una lámpara muestran las dos sombras al girar la pieza 90°.

| Modo | Acciones iniciales | Resultado |
| --- | --- | --- |
| **Pintura** | Alternar entre las sombras A y B, pintar y borrar con distintos grosores, deshacer el último trazo y generar | Dos máscaras binarias alineadas verticalmente |
| **Escultura** | Orbitar la pieza, cambiar entre las luces A y B, comparar cada sombra con su dibujo y descargar el STL cuando pase las comprobaciones básicas | Vista 3D y archivo para revisar en un laminador |

El botón **Generar escultura** toma una instantánea de ambos lienzos. **Volver a pintar** conserva los trazos. Al editar un lienzo, la generación anterior queda desactualizada y el STL se habilita de nuevo al regenerar. En Pintura se avisa si falta una silueta. Si hay filas incompatibles, se resaltan las partes que perderá la proyección. Si el volumen resulta vacío, se conserva el dibujo y se solicita un ajuste. Una pieza con componentes separados o una malla inválida puede inspeccionarse, con la descarga deshabilitada y el motivo visible.

## Diseño técnico

**Frontend propuesto** — Vite y TypeScript. Canvas 2D para Pintura y Three.js para Escultura. Usar Pointer Events para ratón y pantalla táctil. El núcleo geométrico corre en el navegador como funciones TypeScript independientes del DOM, Canvas y Three.js. Los primeros casos se ejecutan con máscaras de prueba en Node.

| Paso | Entrada | Salida |
| --- | --- | --- |
| Pintura | Gestos de puntero, grosor y pincel o borrador | Dos máscaras de 64 × 64 celdas de partida. Una celda vale 0 o 1. La resolución lógica se conserva al redimensionar la pantalla |
| Generación | Máscaras A y B de la misma resolución | Volumen binario con ocupación por vóxel, reproyecciones A y B y diagnóstico |
| Mallado | Volumen y escala de la pieza | Vértices y triángulos de las caras expuestas, con orientación hacia afuera |
| Vista y exportación | La misma malla, proyecciones y diagnóstico | `BufferGeometry` para Three.js y STL con la escala aplicada |

### Geometría y diagnóstico

Usar `x` para el ancho frontal, `y` para la altura y `z` para la profundidad. A vive en el plano `(x, y)` y se proyecta a lo largo de `z`. B vive en `(z, y)` y se proyecta a lo largo de `x`. El núcleo conserva un vóxel `(x, y, z)` si `A(x, y) && B(z, y)`. Definir la conversión de filas del lienzo a la altura ascendente y orientar B con un caso asimétrico que detecte inversión vertical o espejado. Se obtiene cada reproyección marcando una celda si su rayo atraviesa al menos un vóxel ocupado.

Reportar filas con tinta en una sola máscara, volumen vacío, componentes conectados por cara y similitud por vista. La similitud se mide con IoU (intersección dividida por unión) cuando la máscara objetivo contiene tinta. Las reproyecciones calculadas sirven para juzgar la fidelidad aunque la escena 3D todavía esté en construcción.

### Vista 3D y fabricación

Empezar con un visor básico y dos posiciones de luz direccional que coincidan con los ejes del algoritmo. Una pared por vista recibe la sombra. La órbita de cámara cambia el punto de observación y los controles A/B cambian la iluminación. El render de sombras sirve para mostrar la obra y las reproyecciones del núcleo sirven para medirla. La lámpara física tiene divergencia y se valida por separado. [Sombras en Three.js](https://threejs.org/manual/pages/shadows.html) · [DirectionalLight](https://threejs.org/docs/pages/DirectionalLight.html)

Triangular las caras expuestas como primera implementación. Para habilitar la descarga, comprobar que hay un único componente volumétrico unido por caras y validar cierre, orientación y topología de la superficie. La conectividad por cara por sí sola no garantiza una malla imprimible. El laminador verifica capas, espesores y soportes para el equipo elegido. El STL no declara unidades. Escalar las coordenadas al tamaño elegido en milímetros y verificar las dimensiones al importarlo. El prototipo puede exportar desde una máscara de prueba antes de integrar la escena 3D. [BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html) · [STLExporter](https://threejs.org/docs/pages/STLExporter.html)

## Prueba de viabilidad y alcance

El 15 de diciembre, hora de Bogotá, evaluar seis pares, con al menos dos dibujados a mano. Umbral inicial para seguir — tres pares reconocibles en ambas vistas, incluyendo al menos uno dibujado a mano, y un STL aceptado por el laminador. Registrar IoU con 0,85 por vista como referencia y pedir a otra persona que identifique las sombras sin ver los originales. La prueba con pieza y lámpara confirma si la ilusión llega a la demo física. Si la prueba falla, ensayar dibujos guiados por filas. Si los pares reconocibles todavía requieren preparación manual del equipo, reconsiderar PlotTwist.

El primer tramo desarrolla el flujo individual local. Tras demostrar viabilidad, el P0 de entrega añade colaboración en tiempo real, enlaces para compartir, museo público y despliegue en AWS Amplify. El P1 contempla creación a ciegas, votaciones y exposiciones semanales, historias y dedicatorias, diagnósticos avanzados de impresión y video artístico. El P2 contempla realidad aumentada, tres proyecciones, emparejamiento y lámparas personalizadas. Registrar el uso del AWS Agent Toolkit en una tarea de construcción según [AMPLIFY.md](AMPLIFY.md) y aplicar el checklist de [SUBMISSION.md](SUBMISSION.md).

## Trabajo en GitHub

Empezar por el motor con máscaras de prueba y por un lienzo mínimo que produzca el mismo contrato. Conectar el visor al contar con una malla y llevar en paralelo la comprobación con el laminador. Cada issue registra dependencias, criterios observables y evidencia, y se cierra con el PR o commit que la satisface.
