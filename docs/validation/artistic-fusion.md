# Fusión artística: dos aportes, una obra nueva

La fusión es una operación de síntesis, no una cámara que muestra dos objetos. Three.js visualiza la malla; las operaciones geométricas son independientes del visor.

## Escultura

- **Híbrida (predeterminada):** rasteriza cada escultura por separado, centra y ajusta uniformemente sus dimensiones máximas a la media de ambas, conservando la proporción interna. Calcula distancias euclidianas discretas al interior y exterior del material. Para cada celda, interpola los campos con el balance A/B y toma el interior del nuevo campo. El resultado puede combinar el contorno de una esfera y las caras de un cubo sin mostrar los dos objetos. Un balance 20/80 prioriza B. No es una suma de volumen; pueden perderse detalles exclusivos y cavidades, y no hay garantía de recognoscibilidad de todos los motivos.
- **Orgánica:** mantiene escala relativa, alinea los dos aportes y los solapa parcialmente. Añade material donde las superficies están próximas mediante una transición derivada de ambas distancias. Conserva ocupación de los aportes remuestreados, crea material nuevo en la costura y permite ajustar la transición.
- **Encaje manual:** conserva el comportamiento anterior de unión booleana y ubicación, incluido el diagnóstico de separación cuando no hay un cuerpo válido. Solo en ese modo se muestra una composición desconectada como vista de ajuste.
- En síntesis automática se comprueba conectividad de caras ocupadas, se permite añadir conectores cortos en caso de separación, y se valida la superficie cerrada. El algoritmo limita el número y longitud de los conectores; una operación que no pueda producir un resultado válido informa el error y conserva los originales. No se ofrece STL de una vista de piezas desconectadas.
- Se remalla el volumen resultante, no los dos modelos originales. El mismo resultado se utiliza en la exportación y como base editable al pulsar Moldear unión. Los orígenes de A/B y sus archivos no se alteran. Si se modeló una unión anterior, Restablecer unión permite volver al algoritmo activo.
- La resolución de composición es nominalmente 0,05 unidades, con cuadrícula acotada a aproximadamente 102 celdas por eje y paso mayor para escenas extensas. La extracción tetraédrica utiliza un relajado acotado (desplazamiento máximo 0,45 celda) en la misma malla de vista y STL. No es un motor de escultura SDF continuo: los campos de distancia se calculan para la fusión, y el volumen editable sigue siendo binario.

## Pintura

Componer y mezclar transforma los límites visibles de cada dibujo al centro del lienzo común, con escala uniforme limitada y muestreo bilineal ponderado por alfa. Luego se combinan colores y cobertura en el mismo píxel. Posiciones originales conserva el modo anterior. El relieve utiliza exactamente la pintura resultante. Se guardan el modo y los trazos originales.

La composición no inventa contenido ni interpreta semánticamente lo dibujado; dos obras iguales pueden generar un resultado similar. Se busca combinación creativa determinista sin depender de un modelo generativo.

## Pruebas

- Distancias en 3D comprobadas frente a fuerza bruta; cubo/esfera y cilindro/esfera separados; balance variable, conectividad y STL, determinismo, no mutación de aportes y límites de entrada.
- Para cubo y esfera de 1,5 unidades con posiciones originales separadas 8 unidades, se obtiene un único componente: híbrida 50/50, 18.712 celdas y 31.536 triángulos; híbrida 20/80, 15.656 celdas y 27.528 triángulos; orgánica 41.136 celdas y 56.580 triángulos, con 3.532 celdas nuevas en la transición. La malla exacta puede variar con el detalle y transformaciones.
- Pinturas disjuntas roja y azul producen píxeles morados en la composición artística; el modo original conserva la ausencia de solapamiento.
- Regresión de navegador verifica los modos, cambio de balance, STL distintos, recarga y entrada al editor de la unión. No valida fabricación física, representación semántica ni composición con 3–4 jugadores (issues #5/#20).

El alisado acotado de la malla incorpora trabajo adicional. Nueva medición CPU del script `benchmark-clay.mjs`, mismo tipo de entorno: cilindro p50/p95 12,21/19,50 ms (74,9 actualizaciones/s); unión 19,78/30,14 ms (47,7 actualizaciones/s). El ensayo anterior sin relajado fue más rápido. Estas cifras no incluyen GPU ni raycasting y no garantizan FPS reales.

## Procedencia visual (#37)

Activa **Ver aportes** en la revelación de pintura o escultura. Verde identifica A, terracota B, morado coincidencia/solapamiento y amarillo material generado. La pintura utiliza la cobertura alfa de los mismos aportes transformados antes de mezclarlos; el contorno añadido por el suavizado se distingue cuando no había cobertura original. El relieve siempre lee el lienzo artístico original, no el mapa.

En escultura, el mapa vive en la misma cuadrícula que el volumen fusionado. Encaje manual y orgánica conservan máscaras de ocupación por participante; los puentes y transiciones creados por el algoritmo se marcan separados. Para híbrida, los colores indican coincidencias con las formas reencuadradas y el resultado del campo interpolado según balance, no porcentajes de autoría. Los colores de superficie se interpolan entre celdas cercanas. La vista no altera ni exporta colores al STL. Las preferencias se guardan localmente y el mapa se recalcula al cambiar aportes o balance. Si la unión es inválida o se remodela, se desactiva el mapa; restablecer la unión lo recupera. No se rastrean retoques locales posteriores.

El primer byte de procedencia reserva bits para cada fuente (A=1, B=2, compartido=3) y el bit alto para síntesis (128). Esto permite extender a C/D sin colisión, aunque la interfaz y el cálculo actual siguen siendo A/B. No confundir superposición de superficie con una medida exacta de contribución artística.

Validación: 40 pruebas de dominio; nueva regresión de navegador en 1440 y 390 px con mapa de pintura (tres colores), relieve, cambio de composición, mapa de fusión orgánica/manual/híbrida, balance, edición/restablecimiento, recarga y ausencia de desbordamiento. Los bytes STL antes/después del mapa son idénticos. No se valida la impresión física.
