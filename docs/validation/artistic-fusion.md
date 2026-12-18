# Fusión artística: dos aportes, una obra nueva

La fusión es una operación de síntesis, no una cámara que muestra dos objetos. Three.js visualiza la malla; las operaciones geométricas son independientes del visor.

## Escultura

- **Híbrida (predeterminada):** remuestrea por separado, conserva la orientación y proporciones internas, y ajusta la escala uniforme relativa mediante Énfasis A/B (0,82×–1,18×). El montaje compara seis direcciones por perfiles de celdas ocupadas: favorece una superficie de contacto amplia frente a puntas aisladas y limita la penetración según el espesor. No promedia campos completos ni elimina material remuestreado. La transición añade arcilla únicamente cerca de ambos aportes y se regula por intensidad.
- **Orgánica:** usa el mismo montaje por contacto real, pero conserva la escala original y limita el ancho máximo de transición. Puede coincidir con híbrida a énfasis neutro si ambas llegan al mismo límite de espesor.
- **Encaje manual:** conserva el comportamiento anterior de unión booleana y ubicación, incluido el diagnóstico de separación cuando no hay un cuerpo válido. Solo en ese modo se muestra una composición desconectada como vista de ajuste.
- En síntesis automática se comprueba conectividad de caras ocupadas, se permite añadir conectores cortos en caso de separación, y se valida la superficie cerrada. El algoritmo limita el número y longitud de los conectores; una operación que no pueda producir un resultado válido informa el error y conserva los originales. No se ofrece STL de una vista de piezas desconectadas.
- Se remalla el volumen resultante, no los dos modelos originales. El mismo resultado se utiliza en la exportación y como base editable al pulsar Moldear unión. Los orígenes de A/B y sus archivos no se alteran. Si se modeló una unión anterior, Restablecer unión permite volver al algoritmo activo.
- La resolución de composición es nominalmente 0,04 unidades para la rejilla de composición (las fuentes ya se rasterizan con su propio paso), con paso mayor para escenas extensas y recorte final a un máximo editable de 128 celdas por eje. La extracción tetraédrica utiliza un relajado acotado (desplazamiento máximo 0,45 celda) en la misma malla de vista y STL. No es un motor de escultura SDF continuo: los campos de distancia se calculan para la fusión, y el volumen editable sigue siendo binario.

## Pintura

Componer y mezclar transforma los límites visibles de cada dibujo al centro del lienzo común, con escala uniforme limitada y muestreo bilineal ponderado por alfa. Luego se combinan colores y cobertura en el mismo píxel. Posiciones originales conserva el modo anterior. El relieve utiliza exactamente la pintura resultante. Se guardan el modo y los trazos originales.

La composición no inventa contenido ni interpreta semánticamente lo dibujado; dos obras iguales pueden generar un resultado similar. Se busca combinación creativa determinista sin depender de un modelo generativo.

## Pruebas

- Distancias en 3D comprobadas frente a fuerza bruta; cubo/esfera y cilindro/esfera separados; balance variable, conectividad y STL, determinismo, no mutación de aportes y límites de entrada.
- Reproducción aproximada #38: cilindro 2,1 × 0,28 × 1,3 y dos conos apilados. Híbrida anterior eliminaba 8.980 de 11.064 celdas de la unión remuestreada (~81%); la nueva fusión selecciona eje vertical y, con énfasis neutro y transición 0,65, obtiene 10.904 celdas de A, 12.696 de B, 777 compartidas y 901 nuevas; ninguna celda remuestreada se pierde. Un componente, 55.676 triángulos. Las resoluciones y ubicaciones son distintas: estos recuentos no comparan volúmenes físicos. Las transiciones 0,2 y 1 generan 121 y 2.129 celdas respectivamente sin modificar ocupación de los autores.
- Pinturas disjuntas roja y azul producen píxeles morados en la composición artística; el modo original conserva la ausencia de solapamiento.
- Regresión de navegador verifica los modos, cambio de balance, STL distintos, recarga y entrada al editor de la unión. No valida fabricación física, representación semántica ni composición con 3–4 jugadores (issues #5/#20).

El alisado acotado de la malla incorpora trabajo adicional. Nueva medición CPU del script `benchmark-clay.mjs`, mismo tipo de entorno: cilindro p50/p95 12,21/19,50 ms (74,9 actualizaciones/s); unión 19,78/30,14 ms (47,7 actualizaciones/s). El ensayo anterior sin relajado fue más rápido. Estas cifras no incluyen GPU ni raycasting y no garantizan FPS reales.

## Procedencia visual (#37)

Activa **Ver aportes** en la revelación de pintura o escultura. Verde identifica A, terracota B, morado coincidencia/solapamiento y amarillo material generado. La pintura utiliza la cobertura alfa de los mismos aportes transformados antes de mezclarlos; el contorno añadido por el suavizado se distingue cuando no había cobertura original. El relieve siempre lee el lienzo artístico original, no el mapa.

En escultura, el mapa vive en la misma cuadrícula que el volumen fusionado. Encaje manual y orgánica conservan máscaras de ocupación por participante; los puentes y transiciones creados por el algoritmo se marcan separados. Híbrida también conserva las máscaras de ocupación de los aportes ya escalados y colocados; los tonos de miniaturas y visor usan la misma identidad A/B. No son porcentajes de autoría. Los colores de superficie se interpolan entre celdas cercanas. La vista no altera ni exporta colores al STL. Las preferencias se guardan localmente y el mapa se recalcula al cambiar aportes o balance. Si la unión es inválida o se remodela, se desactiva el mapa; restablecer la unión lo recupera. No se rastrean retoques locales posteriores.

El primer byte de procedencia reserva bits para cada fuente (A=1, B=2, compartido=3) y el bit alto para síntesis (128). Esto permite extender a C/D sin colisión, aunque la interfaz y el cálculo actual siguen siendo A/B. No confundir superposición de superficie con una medida exacta de contribución artística.

Validación: 41 pruebas de dominio; nueva regresión de navegador en 1440 y 390 px con mapa de pintura (tres colores), relieve, cambio de composición, mapa de fusión orgánica/manual/híbrida, balance, edición/restablecimiento, recarga y ausencia de desbordamiento. Los bytes STL antes/después del mapa son idénticos. No se valida la impresión física.

## Límites del montaje (#38)

Se comparan seis direcciones de traslación con proyecciones de columnas ocupadas, sin búsqueda de rotaciones arbitrarias ni desplazamientos laterales. Se conserva la estructura relativa de las piezas de un autor; la rejilla puede perder microdetalles antes del montaje y la malla relajada mantiene algo de textura voxel. Si la coincidencia oculta más del 65% de un aporte remuestreado, el montaje se rechaza. Los conectores cortos permiten unir componentes próximos; un puente largo o una malla no cerrada provoca error, no un resultado falso. La validez de la superficie no garantiza resistencia física, espesor de puntas o impresión exitosa.
