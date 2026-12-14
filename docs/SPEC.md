# Shadowverse

**AWS Amplify Your Ideas · Personal Expression · `#personal-expression`**

## Experiencia

Shadowverse ofrece dos modos creativos. En Pintura se crean dos piezas y se reúnen en una composición 2D donde se aprecian ambas. En Escultura, el autor crea directamente en 3D desde un lienzo vacío, una figura inicial o un volumen generado desde sus dos pinturas. Puede crear y moldear cada pieza por separado, colocarla en el conjunto y observar cómo evoluciona cada sombra. En la demo, la pieza acabada se exporta y se muestra impresa, girándola 90° frente a una lámpara para revelar la segunda sombra.

| Modo | Acciones iniciales | Resultado |
| --- | --- | --- |
| **Pintura** | Crear y editar las pinturas A y B con pincel, borrador, distintos grosores y deshacer. Usar **Juntar pinturas** para verlas juntas y volver a editar cualquiera | Una composición 2D con ambas pinturas visibles a la vez |
| **Escultura** | Elegir punto de partida y montaje, colocar y transformar piezas, esculpir cada pieza con un pincel 3D, revisar ambas sombras y descargar el STL tras validar la pieza | Una escultura 3D editable con dos vistas de sombra y un archivo para revisar en un laminador |

**Juntar pinturas** muestra las dos obras lado a lado en una sola composición para el primer prototipo. Cada lienzo sigue editable y la vista conjunta refleja esos cambios. La composición se puede completar dentro de Pintura. En Escultura, **Generar escultura** toma una instantánea de ambos lienzos y deriva una máscara de cada pintura a partir del área pintada. **Volver a Pintura** conserva ambas pinturas y el borrador 3D. Si se edita una pintura, se marca como actualizada respecto a la referencia del borrador. El autor puede conservar la escultura editada o volver a generar desde las pinturas mediante una acción explícita que se puede deshacer. Si falta una pintura, se indica cuál al intentar juntar o generar. Si hay filas incompatibles, se resaltan las partes que perderá la proyección. Si el volumen resulta vacío, se conserva el dibujo y se solicita un ajuste. Una pieza con componentes separados o una malla inválida puede inspeccionarse, con la descarga deshabilitada y el motivo visible.

### Taller de escultura

| Paso | Interacción |
| --- | --- |
| Elegir cómo empezar | Usar una escena vacía para construir con figuras, comenzar desde una esfera lista para esculpir o importar el volumen generado con las pinturas A y B |
| Preparar una pieza | Añadir esfera, cubo o cilindro en cualquier momento, incluso cuando el resto de la escultura esté avanzado. Seleccionarla o aislarla para trabajar con espacio. Las figuras son los puntos de partida del MVP y el pincel permite convertirlas en formas propias |
| Esculpir | Arrastrar el pincel 3D sobre la pieza seleccionada para añadir material o tallar. Ajustar el radio y deshacer un trazo completo. Mostrar el conjunto como referencia o aislar la pieza. El modo de cámara permite orbitar y hacer zoom |
| Colocar y reajustar | Volver al conjunto, mover, girar y escalar la pieza hasta alinearla. Previsualizarla junto con el resto y reabrirla para seguir moldeando después de colocarla |
| Elegir montaje | Alternar entre frontal, lateral y comparación A/B. Los montajes definen luz, pared y cámara de la presentación mientras se trabaja. El montaje es una preferencia de vista |
| Revisar y exportar | Actualizar las dos sombras del conjunto al editar o colocar una pieza. Si hay pinturas de referencia, mostrar la comparación. Generar un STL del conjunto ensamblado como un solo sólido cuando se pueda validar su unión. Las piezas del taller siguen editables |

El pincel inicial añade y quita material. Suavizar y dar un acabado continuo quedan para una iteración posterior a la primera prueba de modelado. Caso de aceptación — con el cuerpo ya hecho, añadir un cilindro para un brazo, moldearlo por separado, encajarlo en el cuerpo y volver a tallarlo sin alterar el resto. Ver las dos sombras del conjunto en su posición final y comprobar la unión antes de exportar.

## Diseño técnico

**Frontend propuesto** — Vite y TypeScript. Canvas 2D para Pintura y Three.js para Escultura. Usar Pointer Events para ratón y pantalla táctil. El núcleo geométrico corre en el navegador como funciones TypeScript independientes del DOM, Canvas y Three.js. Los primeros casos se ejecutan con máscaras de prueba en Node.

| Paso | Entrada | Salida |
| --- | --- | --- |
| Pintura | Gestos de puntero, grosor y pincel o borrador | Dos lienzos editables, con una vista conjunta que conserva ambos originales y refleja sus cambios. Redimensionar la pantalla conserva los trazos |
| Preparación para Escultura | Instantánea de ambas pinturas | Dos máscaras binarias de 64 × 64 de partida, con una cuadrícula común en altura. La rasterización para la escultura conserva las pinturas originales |
| Generación | Máscaras A y B de la misma resolución | Volumen binario con ocupación por vóxel, reproyecciones A y B y diagnóstico |
| Edición 3D | Piezas con geometría local, transformación y operaciones de pincel | Piezas editables por separado e historial de acciones |
| Ensamblaje | Geometría local de todas las piezas y su transformación en la escena | Volumen compuesto en la cuadrícula común y reproyecciones A/B |
| Mallado | Volumen actual y escala de la pieza | Vértices y triángulos de las caras expuestas, con orientación hacia afuera |
| Vista y exportación | La misma malla, proyecciones y diagnóstico | `BufferGeometry` para Three.js y STL con la escala aplicada |

### Geometría y diagnóstico

Usar `x` para el ancho frontal, `y` para la altura y `z` para la profundidad. A vive en el plano `(x, y)` y se proyecta a lo largo de `z`. B vive en `(z, y)` y se proyecta a lo largo de `x`. El núcleo conserva un vóxel `(x, y, z)` si `A(x, y) && B(z, y)`. Definir la conversión de filas del lienzo a la altura ascendente y orientar B con un caso asimétrico que detecte inversión vertical o espejado. Se obtiene cada reproyección marcando una celda si su rayo atraviesa al menos un vóxel ocupado.

Reportar filas con tinta en una sola máscara, volumen vacío, componentes conectados por cara y similitud por vista. La similitud se mide con IoU (intersección dividida por unión) cuando la máscara objetivo contiene tinta. Las reproyecciones calculadas sirven para juzgar la fidelidad aunque la escena 3D todavía esté en construcción.

### Modelado de volumen

Cada pieza conserva un identificador, su geometría en coordenadas locales y su transformación en la escena. Una figura inicial se convierte en volumen editable al esculpirla por primera vez. Una escultura generada desde A/B entra como una pieza inicial. La intersección del puntero con la superficie se convierte a coordenadas locales de la pieza seleccionada y el pincel añade o quita material solo allí, dentro de una esfera del radio elegido. Interpolar las muestras del arrastre y registrar cada trazo como una operación de deshacer. Aislar una pieza es un control de vista. Las reproyecciones del conjunto incluyen todas las piezas colocadas.

Derivar el volumen de ensamblaje aplicando la transformación de todas las piezas a una cuadrícula común y combinando sus ocupaciones. Usar ese mismo volumen para las dos reproyecciones, el diagnóstico de unión y la malla exportable. Recalcular el resultado cuando cambien las formas o las transformaciones, agrupando actualizaciones durante el arrastre si es necesario. La unión para el STL es un resultado derivado. Si una pieza flota o solo toca por un borde o un punto, mostrar dónde ajustar el encaje y deshabilitar la descarga de un solo sólido hasta pasar las comprobaciones. Verificar en el laminador el área de unión, el espesor y los soportes de la pieza final.

La referencia A/B, las piezas editables y el montaje seleccionado se guardan como datos diferentes del borrador. Un cambio de montaje actualiza la vista. Un cambio de geometría actualiza las proyecciones, invalida la comprobación de exportación anterior y puede cambiar cuánto se parecen a la referencia. Para las piezas creadas libremente, mostrar las dos sombras actuales y omitir la comparación con originales hasta que exista una referencia.

### Vista 3D y fabricación

Empezar con un visor básico y dos posiciones de luz direccional que coincidan con los ejes del algoritmo. Una pared por vista recibe la sombra. La órbita de cámara cambia el punto de observación y los controles A/B cambian la iluminación. El render de sombras sirve para mostrar la obra y las reproyecciones del núcleo sirven para medirla. La lámpara física tiene divergencia y se valida por separado. [Sombras en Three.js](https://threejs.org/manual/pages/shadows.html) · [DirectionalLight](https://threejs.org/docs/pages/DirectionalLight.html)

Triangular las caras expuestas como primera implementación. Para habilitar la descarga, comprobar que hay un único componente volumétrico unido por caras y validar cierre, orientación y topología de la superficie. La conectividad por cara por sí sola no garantiza una malla imprimible. El laminador verifica capas, espesores y soportes para el equipo elegido. El STL no declara unidades. Escalar las coordenadas al tamaño elegido en milímetros y verificar las dimensiones al importarlo. El prototipo puede exportar desde una máscara de prueba antes de integrar la escena 3D. [BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html) · [STLExporter](https://threejs.org/docs/pages/STLExporter.html)

## Prueba de viabilidad y alcance

El 15 de diciembre, hora de Bogotá, evaluar seis pares, con al menos dos dibujados a mano. Umbral inicial para seguir — tres pares reconocibles en ambas vistas, incluyendo al menos uno dibujado a mano, y un STL aceptado por el laminador. Registrar IoU con 0,85 por vista como referencia y pedir a otra persona que identifique las sombras sin ver los originales. La prueba con pieza y lámpara confirma si la ilusión llega a la demo física. Si la prueba falla, ensayar dibujos guiados por filas. Si los pares reconocibles todavía requieren preparación manual del equipo, reconsiderar PlotTwist.

El primer tramo valida el algoritmo con máscaras de prueba y una pieza que se pueda laminar. Después, el editor del MVP incorpora construcción con figuras, montajes y los pinceles de adición y sustracción. Tras demostrar viabilidad, el P0 de entrega añade colaboración en tiempo real, enlaces para compartir, museo público y despliegue en AWS Amplify. El P1 contempla creación a ciegas, votaciones y exposiciones semanales, historias y dedicatorias, diagnósticos avanzados de impresión y video artístico. El P2 contempla realidad aumentada, tres proyecciones, emparejamiento y lámparas personalizadas. Registrar el uso del AWS Agent Toolkit en una tarea de construcción según [AMPLIFY.md](AMPLIFY.md) y aplicar el checklist de [SUBMISSION.md](SUBMISSION.md).

## Trabajo en GitHub

Empezar en paralelo por el motor con máscaras de prueba y por el modo Pintura con su composición 2D. Al conectar Escultura, derivar las máscaras de las dos pinturas. Conectar el visor al contar con una malla y llevar en paralelo la comprobación con el laminador. Implementar la selección y las transformaciones por pieza sobre el visor. Incorporar el pincel en coordenadas locales y después validar la unión del conjunto para el STL. Cada issue registra dependencias, criterios observables y evidencia, y se cierra con el PR o commit que la satisface.
