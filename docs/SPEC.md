# Shadowverse

**AWS Amplify Your Ideas · Personal Expression · `#personal-expression`**

La [visión del producto](PRODUCT-VISION.md) describe el alcance completo del juego. Esta especificación documenta el prototipo local de dos participantes.

## Experiencia

**Alcance actual:** solo Escultura se ofrece desde el menú y nuevas partidas. Pintura se mantiene como motor histórico accesible por enlace directo y salas antiguas; no se eliminan borradores ni publicaciones.

Dos personas crean por separado y reúnen lo que hicieron al final. Cada modo tiene sus propios materiales y su propia obra final.

| Modo | Creación | Resultado |
| --- | --- | --- |
| Pintura | Cada participante pinta en su lienzo. El editor ofrece pincel, color, grosor, borrador y deshacer | Una sola pintura 2D, con una vista opcional en relieve 3D |
| Escultura | Cada participante abre un taller 3D vacío y añade sus propias figuras. Puede seleccionar, aislar, mover, girar, escalar, añadir arcilla o tallar cada pieza | Una malla 3D fusionada, con ajuste de separación y exportación STL cuando la unión se pueda validar |

## Flujo del prototipo

En Pintura, **Mezclar pinturas** superpone ambas obras en un único lienzo. Los trazos aislados conservan su color y la intersección mezcla los colores según su cobertura. Los originales siguen editables. **Ver relieve 3D** convierte la pintura mezclada en una placa con elevación según la opacidad y luminosidad de los trazos. El relieve se puede orbitar desde Pintura.

En Escultura, **Escultor A** y **Escultor B** tienen talleres separados. Cada participante empieza con una esfera, cubo, cilindro o cono y puede añadir más figuras mientras trabaja. Los controles de transformación cambian la pieza seleccionada. La cámara permite orbitar y acercarse. Para moldear, se puede aislar una sola pieza, añadir o quitar material y deshacer el trazo. La pieza conserva su posición al volver al conjunto.

Después de crear, **Fusionar esculturas** construye una sola malla con la unión volumétrica de ambas obras. El control de separación recalcula la unión. Si las piezas quedan desconectadas, el taller indica cómo ajustar el encaje. Las piezas originales permanecen disponibles en cada taller. El STL se genera de la misma geometría fusionada que ve el usuario.

El prototipo admite turnos en el mismo navegador y archivos editables para personas en equipos diferentes. Cada participante puede guardar su escultura en JSON e importar la contribución en el taller que le corresponde. Los borradores 3D se recuperan en el mismo navegador.

## Diseño técnico

- **Interfaz.** Vite y TypeScript. Canvas 2D y Pointer Events en Pintura. Three.js, OrbitControls, TransformControls y selección mediante raycasting en Escultura. El navegador carga Three.js al abrir el taller.
- **Modelo editable.** Cada taller posee una lista de piezas con identificador, figura inicial, posición, rotación y escala. El pincel convierte la figura inicial en una cuadrícula de ocupación local y modifica esa cuadrícula con un volumen esférico. La malla se actualiza tras editar. Cada trazo se registra como una operación de deshacer.
- **Intercambio.** El archivo JSON versionado conserva forma, pose y arcilla de cada pieza. Validar el archivo antes de añadir las piezas al taller. Los borradores locales usan el mismo formato.
- **Ensamblaje y STL.** Aplicar las poses y la separación entre talleres a una cuadrícula común. Combinar las ocupaciones y extraer las caras expuestas. Comprobar que la unión tiene un solo componente conectado por caras y una superficie cerrada y orientada. Verificar dimensiones, espesores y soportes en un laminador antes de imprimir.

## Criterios de aceptación

1. Mezclar dos pinturas en un único lienzo, verificar una zona con color mezclado y abrir el relieve 3D.
2. Abrir Escultura con los lienzos vacíos, crear una figura en A y otra en B y moldear una de las piezas sin modificar la otra.
3. Exportar la escultura editable desde una sesión e importarla en el taller correspondiente de otra sesión.
4. Fusionar ambas esculturas y obtener una sola malla. Recorrer la unión inválida y corregirla. Exportar como STL la geometría fusionada.
5. Recargar y comprobar que ambos borradores 3D siguen editables.

## Entrega

Validar el taller antes de incorporar colaboración en tiempo real, enlaces para compartir y museo público. Votaciones y exposiciones semanales siguen como ampliaciones. Registrar el uso del AWS Agent Toolkit según [AMPLIFY.md](AMPLIFY.md) y aplicar el checklist de [SUBMISSION.md](SUBMISSION.md). El código y sus verificaciones se siguen en GitHub Issues y en el [PR del prototipo](https://github.com/danielwt1/amplify-your-ideas/pull/11).
