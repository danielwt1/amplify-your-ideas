# Shadowverse

**AWS Amplify Your Ideas · Personal Expression · `#personal-expression`**

## Experiencia

Shadowverse ofrece dos modos creativos. En Pintura se crean dos piezas y se reúnen en una composición 2D donde se aprecian ambas. En Escultura, el autor crea directamente en 3D desde un lienzo vacío, una figura inicial o un volumen generado desde sus dos pinturas. Puede combinar figuras, esculpir el material y observar cómo evoluciona cada sombra. En la demo, la pieza acabada se exporta y se muestra impresa, girándola 90° frente a una lámpara para revelar la segunda sombra.

| Modo | Acciones iniciales | Resultado |
| --- | --- | --- |
| **Pintura** | Crear y editar las pinturas A y B con pincel, borrador, distintos grosores y deshacer. Usar **Juntar pinturas** para verlas juntas y volver a editar cualquiera | Una composición 2D con ambas pinturas visibles a la vez |
| **Escultura** | Elegir punto de partida y montaje, colocar y transformar figuras, esculpir con un pincel 3D, revisar ambas sombras y descargar el STL tras validar la pieza | Una escultura 3D editable con dos vistas de sombra y un archivo para revisar en un laminador |

**Juntar pinturas** muestra las dos obras lado a lado en una sola composición para el primer prototipo. Cada lienzo sigue editable y la vista conjunta refleja esos cambios. La composición se puede completar dentro de Pintura. En Escultura, **Generar escultura** toma una instantánea de ambos lienzos y deriva una máscara de cada pintura a partir del área pintada. **Volver a Pintura** conserva ambas pinturas y el borrador 3D. Si se edita una pintura, se marca como actualizada respecto a la referencia del borrador. El autor puede conservar la escultura editada o volver a generar desde las pinturas mediante una acción explícita que se puede deshacer. Si falta una pintura, se indica cuál al intentar juntar o generar. Si hay filas incompatibles, se resaltan las partes que perderá la proyección. Si el volumen resulta vacío, se conserva el dibujo y se solicita un ajuste. Una pieza con componentes separados o una malla inválida puede inspeccionarse, con la descarga deshabilitada y el motivo visible.

### Taller de escultura

| Paso | Interacción |
| --- | --- |
| Elegir cómo empezar | Usar una escena vacía para construir con figuras, comenzar desde una esfera lista para esculpir o importar el volumen generado con las pinturas A y B |
| Construir | Añadir esfera, cubo o cilindro. Seleccionar una figura, moverla, girarla y escalarla. Confirmar la unión para pasar al pincel. Las figuras separadas se pueden seguir editando, con un aviso al intentar exportar |
| Esculpir | Arrastrar un pincel 3D sobre la superficie para añadir material o tallar. Ajustar el tamaño y deshacer un trazo completo. El modo de cámara permite orbitar y hacer zoom sin alterar la pieza |
| Elegir montaje | Alternar entre frontal, lateral y comparación A/B. Los montajes definen luz, pared y cámara de la presentación mientras se trabaja. El montaje es una preferencia de vista |
| Revisar y exportar | Actualizar la vista de la pieza y ambas sombras mientras se edita. Si el borrador nació de pinturas, comparar las nuevas sombras con sus referencias. Exportar el STL de la pieza actual cuando cumpla las comprobaciones |

El pincel inicial añade y quita material. Suavizar y dar un acabado continuo quedan para una iteración posterior a la primera prueba de modelado. Una primera pieza hecha a mano debe poder combinar figuras, modificar un detalle de forma local y mostrar el cambio en al menos una sombra.

## Diseño técnico

**Frontend propuesto** — Vite y TypeScript. Canvas 2D para Pintura y Three.js para Escultura. Usar Pointer Events para ratón y pantalla táctil. El núcleo geométrico corre en el navegador como funciones TypeScript independientes del DOM, Canvas y Three.js. Los primeros casos se ejecutan con máscaras de prueba en Node.

| Paso | Entrada | Salida |
| --- | --- | --- |
| Pintura | Gestos de puntero, grosor y pincel o borrador | Dos lienzos editables, con una vista conjunta que conserva ambos originales y refleja sus cambios. Redimensionar la pantalla conserva los trazos |
| Preparación para Escultura | Instantánea de ambas pinturas | Dos máscaras binarias de 64 × 64 de partida, con una cuadrícula común en altura. La rasterización para la escultura conserva las pinturas originales |
| Generación | Máscaras A y B de la misma resolución | Volumen binario con ocupación por vóxel, reproyecciones A y B y diagnóstico |
| Edición 3D | Figuras con transformación y operaciones de pincel sobre el volumen | Volumen actual, reproyecciones A y B e historial de acciones |
| Mallado | Volumen actual y escala de la pieza | Vértices y triángulos de las caras expuestas, con orientación hacia afuera |
| Vista y exportación | La misma malla, proyecciones y diagnóstico | `BufferGeometry` para Three.js y STL con la escala aplicada |

### Geometría y diagnóstico

Usar `x` para el ancho frontal, `y` para la altura y `z` para la profundidad. A vive en el plano `(x, y)` y se proyecta a lo largo de `z`. B vive en `(z, y)` y se proyecta a lo largo de `x`. El núcleo conserva un vóxel `(x, y, z)` si `A(x, y) && B(z, y)`. Definir la conversión de filas del lienzo a la altura ascendente y orientar B con un caso asimétrico que detecte inversión vertical o espejado. Se obtiene cada reproyección marcando una celda si su rayo atraviesa al menos un vóxel ocupado.

Reportar filas con tinta en una sola máscara, volumen vacío, componentes conectados por cara y similitud por vista. La similitud se mide con IoU (intersección dividida por unión) cuando la máscara objetivo contiene tinta. Las reproyecciones calculadas sirven para juzgar la fidelidad aunque la escena 3D todavía esté en construcción.

### Modelado de volumen

Conservar las figuras transformables como datos de la escena hasta que el autor confirme su unión para esculpir. Combinar su ocupación con la del volumen existente en una cuadrícula común, reutilizando la ocupación del motor de sombras. El pincel 3D usa la intersección del puntero con la superficie y aplica adición o sustracción dentro de una esfera del radio elegido. Al arrastrar, interpolar las muestras para que un trazo rápido no deje huecos y registrar el trazo como una acción de deshacer. Actualizar malla y reproyecciones durante la edición, agrupando las actualizaciones si el dispositivo lo necesita. La confirmación de la unión registra un estado recuperable con deshacer.

La referencia A/B, el volumen editable y el montaje seleccionado se guardan como datos diferentes del borrador. Un cambio de montaje actualiza la vista. Un cambio de geometría actualiza las proyecciones, invalida la comprobación de exportación anterior y puede cambiar cuánto se parecen a la referencia. Para las piezas creadas libremente, mostrar las dos sombras actuales y omitir la comparación con originales hasta que exista una referencia.

### Vista 3D y fabricación

Empezar con un visor básico y dos posiciones de luz direccional que coincidan con los ejes del algoritmo. Una pared por vista recibe la sombra. La órbita de cámara cambia el punto de observación y los controles A/B cambian la iluminación. El render de sombras sirve para mostrar la obra y las reproyecciones del núcleo sirven para medirla. La lámpara física tiene divergencia y se valida por separado. [Sombras en Three.js](https://threejs.org/manual/pages/shadows.html) · [DirectionalLight](https://threejs.org/docs/pages/DirectionalLight.html)

Triangular las caras expuestas como primera implementación. Para habilitar la descarga, comprobar que hay un único componente volumétrico unido por caras y validar cierre, orientación y topología de la superficie. La conectividad por cara por sí sola no garantiza una malla imprimible. El laminador verifica capas, espesores y soportes para el equipo elegido. El STL no declara unidades. Escalar las coordenadas al tamaño elegido en milímetros y verificar las dimensiones al importarlo. El prototipo puede exportar desde una máscara de prueba antes de integrar la escena 3D. [BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html) · [STLExporter](https://threejs.org/docs/pages/STLExporter.html)

## Prueba de viabilidad y alcance

El 15 de diciembre, hora de Bogotá, evaluar seis pares, con al menos dos dibujados a mano. Umbral inicial para seguir — tres pares reconocibles en ambas vistas, incluyendo al menos uno dibujado a mano, y un STL aceptado por el laminador. Registrar IoU con 0,85 por vista como referencia y pedir a otra persona que identifique las sombras sin ver los originales. La prueba con pieza y lámpara confirma si la ilusión llega a la demo física. Si la prueba falla, ensayar dibujos guiados por filas. Si los pares reconocibles todavía requieren preparación manual del equipo, reconsiderar PlotTwist.

El primer tramo valida el algoritmo con máscaras de prueba y una pieza que se pueda laminar. Después, el editor del MVP incorpora construcción con figuras, montajes y los pinceles de adición y sustracción. Tras demostrar viabilidad, el P0 de entrega añade colaboración en tiempo real, enlaces para compartir, museo público y despliegue en AWS Amplify. El P1 contempla creación a ciegas, votaciones y exposiciones semanales, historias y dedicatorias, diagnósticos avanzados de impresión y video artístico. El P2 contempla realidad aumentada, tres proyecciones, emparejamiento y lámparas personalizadas. Registrar el uso del AWS Agent Toolkit en una tarea de construcción según [AMPLIFY.md](AMPLIFY.md) y aplicar el checklist de [SUBMISSION.md](SUBMISSION.md).

## Trabajo en GitHub

Empezar en paralelo por el motor con máscaras de prueba y por el modo Pintura con su composición 2D. Al conectar Escultura, derivar las máscaras de las dos pinturas. Conectar el visor al contar con una malla y llevar en paralelo la comprobación con el laminador. Implementar las figuras transformables y los montajes sobre ese visor. Incorporar el pincel sobre el volumen común. Cada issue registra dependencias, criterios observables y evidencia, y se cierra con el PR o commit que la satisface.
