# Shadowverse · Guía de diseño del taller

Dirección para [#16](https://github.com/danielwt1/amplify-your-ideas/issues/16) y las rondas de #17–21. Esta guía define la interfaz objetivo. La primera implementación aplica los parámetros al taller en `src/style.css` bajo `.studio-shell`. Consulta [la validación de esta iteración](validation/studio-design.md) para ver el alcance comprobado y lo pendiente.

**Primera acción deseada** — Abrir, elegir un color y dejar una marca. La segunda persona aporta su parte. La sorpresa llega al descubrir qué hicieron juntas. El editor debe quedarse quieto mientras la mano trabaja.

## Qué cambiar y por qué

Revisión del build de `86008c5` (PR #22), sin borrador, en Chromium. Medidas CSS del primer lienzo con `getBoundingClientRect()`, redondeadas.

| Ventana | Situación observada | Decisión |
| --- | --- | --- |
| 1440 × 980 | A empieza en (293, 278) y mide 518 × 518. Hay una cabecera, un segundo título editorial y una columna de herramientas de unos 202 px con espacio vacío. | Una franja superior, una tira de iconos junto al papel y espacio para ampliar el dibujo. |
| 390 × 844 | A empieza en (18, 453) y mide 354 × 354. El usuario atraviesa ocho botones con texto y ajustes antes de encontrar el papel. | Papel primero, herramientas bajo el pulgar. Mantener el tamaño útil y recuperar altura. |
| Escultura vacía | La barra de cámara y los grupos de edición e intercambio compiten con «Añadir esfera». | Mostrar las figuras en el escenario vacío. Desplegar edición al seleccionar algo. |

Conservar los SVG propios, los ajustes que ya filtra `selectTool`, el historial de cada participante y la comparación del resultado. La duplicación de títulos, marcos y botones del mismo peso visual es el primer problema a resolver. Cambiar solo la paleta lo dejaría intacto.

## Dirección visual

El menú y el flujo de juego se definen en [GAME-DESIGN.md](GAME-DESIGN.md). La escena decorativa se limita al menú; durante la creación rigen las prioridades de superficie útil y herramientas contextuales de esta guía.

Tomar de [Illustrator](https://helpx.adobe.com/illustrator/desktop/get-started/learn-the-basics/select-and-use-tools-in-the-toolbar.html) la agrupación de herramientas por función y de [Photoshop web](https://helpx.adobe.com/photoshop/web/get-set-up/learn-the-basics/workspace-overview.html) las acciones contextuales junto a la obra. Dibujar iconos propios. Reservar la personalidad de Shadowverse para el papel, los colores de cada autor y el encuentro de sus marcas al revelar.

- Una mesa continua de grafito, un papel cálido, una línea fina donde cambia la superficie. Sin tarjetas por sección, fondos decorativos, marcos anidados ni gradientes en botones.
- Mantener el logotipo pequeño. Reservar la serif para la firma de la obra terminada. En edición usar la misma sans del sistema para menús, medidas y ayuda. Números tabulares para el grosor y el zoom.
- En reposo los iconos quedan libres de borde. Al pasar el puntero aparece un fondo discreto. La herramienta activa conserva fondo, marca lateral y estado accesible. La acción de ronda es el único botón sólido de alto contraste.
- Antes de agregar un control visible, identificar en qué momento se usa. Si depende de una selección, ubicarlo en las opciones de esa selección. Si se usa una vez por sesión, enviarlo al menú de proyecto.

## Parámetros iniciales

Centralizar en `src/style.css` bajo un contenedor común del taller. Aplicar a la interfaz, sin alterar tintas, materiales, luces, fondo exportado ni datos guardados. Estos nombres son la referencia para la implementación.

```css
.studio {
  --desk: #202225;
  --surface: #2c2f33;
  --hover: #393d42;
  --rule: #484c51;
  --text: #f3f4f5;
  --secondary: #bcc2c9;
  --sheet: #fffdf8;
  --action: #a2ecd4;
  --on-action: #102d25;
  --selected: #234c44;
  --focus-ring: #ffd782;
  --player-a: #80ddcc;
  --player-b: #ffa586;
  --player-c: #c9b5ff;
  --player-d: #f6d775;
  --unit: 4px;
  --gap: 8px;
  --inset: 16px;
  --header: 48px;
  --rail: 48px;
  --control: 36px;
  --glyph: 20px;
  --radius: 5px;
  --popup-radius: 10px;
  --ui: 500 14px/1.4 "Segoe UI", system-ui, sans-serif;
  --feedback: 120ms;
  --reveal: 420ms;
}
@media (pointer: coarse), (max-width: 760px) {
  .studio { --control: 44px; --inset: 12px; --rail: 56px; }
}
@media (prefers-reduced-motion: reduce) {
  .studio { --feedback: 0ms; --reveal: 0ms; }
}
```

Usar los colores de jugador como marcas sobre grafito, acompañadas de letra o nombre. No teñir la obra. Texto normal con contraste mínimo 4,5 a 1 y estados gráficos esenciales 3 a 1. Foco de 2 px con separación de 2 px. SVG de 24 unidades, trazo de 1,5 y extremos redondeados. Solo las superficies flotantes llevan sombra.

## Pintura · La mesa es el editor

1. **Entrar.** Una sola barra de 48 px reúne proyecto, modo, participante activo y «Mezclar pinturas». Quitar el bloque visible «Taller de pintura» y mantener un encabezado accesible. «Usar ejemplo» vive en Proyecto. El pincel está listo desde el primer contacto.
2. **Elegir.** Dentro de `.paint-workspace`, anclar una tira vertical al margen izquierdo del área de dibujo, centrada en altura. En orden, pincel, borrador, bote, cuentagotas, figuras y muestra de color. Una sola tira para A y B. Figuras abre línea, rectángulo, elipse y triángulo con un clic y recuerda la última elección. Mostrar su icono y un indicador de desplegable.
3. **Ajustar.** Una barra compacta pegada al borde superior del papel enseña solo los ajustes aplicables. Mantener su altura al cambiar de herramienta. Deshacer y rehacer conservan posición y actúan sobre el autor activo. Mostrar el diámetro real bajo el cursor escalado al zoom. El cursor desaparece al salir del papel.
4. **Dibujar.** En escritorio local, abrir el papel activo en enfoque y dejar el otro como miniatura con nombre. «Comparar A/B» alterna el reparto y el enfoque; los selectores A/B y los botones de enfoque siguen disponibles. Durante un trazo, fijar el autor y la herramienta hasta soltar o cancelar. Cambiar de vista conserva las dos historias.
5. **Descubrir.** Al enfocar un icono o dejar el puntero 400 ms, mostrar nombre y atajo implementado. Al abrir un grupo, permitir elegir con teclado y cerrar con Escape, devolviendo el foco. Ninguna función depende de mantener pulsado.

| Herramienta | Opciones visibles | Respuesta inmediata |
| --- | --- | --- |
| Pincel | Muestra de color, grosor en px | Vista del trazo en el selector de grosor |
| Borrador | Diámetro | Aro del tamaño de borrado |
| Bote | Muestra de color | Rellena la región tocada |
| Cuentagotas | Muestra bajo el puntero | Al tomar color vuelve al pincel |
| Línea | Color y grosor | Previsualización hasta soltar |
| Figura cerrada | Color, sólido o contorno, grosor solo en contorno | Silueta durante el arrastre |

**En pantallas estrechas** — Hasta 760 px mostrar un papel por vez y selector A/B. Poner la tira horizontal debajo del papel dentro de la misma mesa, con espacio para el área segura del dispositivo. Seis objetivos de 44 px y cinco huecos de 4 px caben en 284 px. Mover historial y ajustes a una fila independiente. Abrir color o figuras hacia la zona libre, cerrar al elegir. En horizontal baja, pasar la tira al lateral. Si falta espacio, compactar primero las etiquetas y luego las acciones de proyecto. Mantener el papel cuadrado y las herramientas alcanzables.

**Límite técnico** — La tira y los menús son HTML hermano de `#boards` dentro del mismo espacio visual. Reservar margen para la tira. Nunca rasterizar controles en los canvas de 512 × 512. Un contenedor superpuesto transparente deja pasar eventos y solo sus controles los capturan. Un toque para cerrar un menú no deja un punto. Mantener coordenadas relativas al rectángulo visible, incluidas sus cuatro esquinas. Evitar duplicar nodos o reconstruir `Painting` al redimensionar.

## Escultura · Misma mesa, otras herramientas

- Mantener modo, participante, historial y acción de ronda en los mismos lugares. Cambiar el papel por el visor Three.js. Escultura se inicia directamente con una pieza 3D. El relieve de Pintura sigue siendo opcional.
- Al entrar, ofrecer esfera, cubo, cilindro, cono y toroide en un selector sobre el margen del visor. Al añadir una pieza, seleccionarla. Mantener Seleccionar, Varias, Todas, eliminar selección (Supr) y limpiar selección junto al visor, con contador y límites visibles sobre los objetos. Agrupar/desagrupar, mover, girar, escalar, copiar y duplicar actúan sobre la selección sin fusionar material. En móvil el visor va antes de las herramientas de selección; un toque en modo Varias suma o quita. Mantener las operaciones de archivo en Proyecto.
- En arcilla, mostrar añadir, tallar, radio y los demás ajustes disponibles. Previsualizar el área de contacto sobre la superficie. Si unir piezas cambia la editabilidad, explicarlo antes de confirmar. Mantener la forma al cambiar de herramienta.
- Separar cámara y modelado con cursor y estado visible. Mantener zoom y centrar disponibles al tallar. Un gesto de cámara jamás modifica la malla. Los controles flotantes tampoco inician órbita. En móvil conservar un botón explícito para navegar.

## El juego aparece al reunir las obras

| Momento | Experiencia local A/B | Sala futura de 2 a 4 |
| --- | --- | --- |
| Crear | Alternar autor o comparar. | Cada persona edita su aporte. Mostrar nombre y estado de los demás sin adelantar sus dibujos en una ronda a ciegas. |
| Terminar | «Mezclar pinturas» o «Fusionar esculturas». | «Estoy listo» confirma la versión enviada. Mostrar «2 de 3 listos» con datos reales de sala. |
| Revelar | Mostrar originales y resultado, con acceso a Editar A/B. | Esperar confirmación de todos. Mostrar el mismo resultado y créditos en cada dispositivo. |
| Continuar | Volver a editar sin perder originales ni exportación. | Ofrecer otra ronda conservando el resultado anterior hasta confirmar. |

Gesto propio de Shadowverse — Al revelar, dos pequeñas marcas del color de los autores se acercan por el borde y forman el símbolo del proyecto. Al mismo tiempo aparece la obra conjunta al centro. Animar solo la interfaz durante 420 ms una vez que exista el resultado. Con movimiento reducido, mostrarlo directamente. Si la fusión falla, conservar los aportes y ofrecer corregirlos. La animación nunca sustituye a la mezcla de píxeles o a la unión geométrica.

En escritorio conservar las vistas de origen de #17. En móvil usar las pestañas de aporte y obra conjunta. Mantener el resultado 3D interactivo. No mostrar salas ficticias, puntuaciones ni cuentas regresivas durante la edición local.

## Cómo aplicar y revisar

1. **Primera entrega de #16** — En `index.html` y `src/style.css`, compactar `.masthead`, `.heading`, `.paint-toolbar` y `.paint-options`. Sustituir estilos globales de botón por variantes de herramienta, acción y menú. Revisar las reglas actuales de 960, 760 y 650 px para que la tira no vuelva encima del papel.
2. **Interacción** — En `src/main.ts`, reutilizar `selectTool` y `selectPainting` como fuente de estado. En `src/painting.ts`, verificar captura, cancelación y escala. Separar preferencias visuales del borrador. En `src/workshop.ts` y `src/viewer.ts` comprobar selección y navegación antes de trasladar la barra al 3D.
3. **Revelación** — Reutilizar `src/reveal.ts` y verificar originales, mezcla, relieve y STL. Reservar identidad remota, sincronización, mezcla de más de dos aportes y rondas para #18–21.

### Evidencia para el PR de interfaz

- [ ] Con borrador limpio, medir el lienzo visible. A 1440 × 980, ambos papeles de al menos 560 px de lado en comparación y uno de 740 px en enfoque. A 390 × 844, inicio a 160 px o menos del borde superior y lado de al menos 350 px. Son objetivos para validar el prototipo.
- [ ] Capturar escritorio y móvil al entrar, con figuras abiertas, al pintar, al tallar y al revelar. Revisar también 1366 × 768, 320 × 568 y 844 × 390. Sin scroll horizontal ni controles permanentes sobre píxeles editables.
- [ ] Dibujar en las cuatro esquinas, cambiar de autor, deshacer, rehacer, mezclar, recargar y volver a editar. Comprobar que abrir y cerrar controles mantiene intactos los píxeles.
- [ ] Añadir un cilindro, moldear, navegar, acercar, tallar, fusionar y exportar. Confirmar que el STL coincide con la obra y que navegar no añade operaciones de arcilla.
- [ ] Recorrer herramientas por teclado y tacto. Verificar nombre accesible, foco, estado activo, movimiento reducido y cierre de menús. Ejecutar `npm test` y `npm run build`.

## Inmersión del taller

- El pincel flotante muestra la herramienta elegida y su huella con la misma función de estampado del motor. El cursor de precisión puede ocultar la representación. Las superficies de papel y lienzo son fondos CSS, independientes de la obra y del PNG.
- Clic derecho abre una paleta de colores recientes y grosor junto al puntero. Espacio permite desplazamiento temporal mientras no hay un trazo activo; la rueda acerca hacia el puntero. F alterna vista limpia sin interferir con Tab. Los gestos táctiles de dos dedos cancelan el trazo activo antes de ampliar.
- Después de dibujar, la composición y el guardado se difieren. Un Worker calcula el encuadre, la mezcla y el suavizado; el identificador de versión descarta resultados antiguos. La exportación fuerza una actualización síncrona cuando hay trabajo pendiente.
- Escultura agrupa montaje y transformaciones según la herramienta. Los pinceles se distinguen por color del contorno y añadir/tallar muestran una guía de profundidad estimada. Arcilla, yeso y cerámica son acabados visuales del visor individual, independientes de las piezas, la procedencia y el STL. El estudio de luces de la obra final mantiene sus controles propios.

Validar manualmente las unidades de prueba y las exportaciones, y repetir en tableta con lápiz físico antes de afirmar compatibilidad de presión y gestos en dispositivos reales.

## Modo Manos (#70)

Al crear una figura o recuperar un taller con piezas, Manos es la actividad inicial. Un selector compacto ofrece agarrar, aplastar, estirar, doblar, comprimir y retorcer. El radio de contacto se ajusta junto al visor; los pinceles anteriores siguen en Herramientas de precisión y en el menú rápido (M para Manos). Espacio y la cámara mantienen separados el desplazamiento del modelado.

El gesto ancla la superficie a un plano de cámara. Cada movimiento se resuelve desde la misma instantánea inicial, incluso si el puntero sale de la silueta. La deformación inversa es continua dentro de una influencia local y usa un campo implícito firmado. Se guarda tanto la ocupación coherente como la referencia subcelular, de modo que el visor y STL se derivan de la misma geometría. Un gesto registra una acción; regresar al origen o cancelar restaura la pieza, incluida su referencia. La simetría usa coordenadas locales. La conservación de volumen es aproximada y el límite de cuadrícula se mantiene; no se simula la física completa de arcilla ni se garantiza el 99 % de conservación. Las pruebas con stylus físico y geometrías extremas permanecen pendientes.

Validación local con Chromium por software el 19 de diciembre de 2026. `npm test` 96/96; `npm run build` correcto. `SCULPT_BROWSER=/ruta/chromium SCULPT_URL=http://127.0.0.1:4196 python scripts/verify-hands.py` sobre el servidor de preview verifica los seis gestos, historial exacto, reversión, persistencia, precisión, STL de selección y gesto táctil simulado. Visor de escritorio 1156 × 720 px (1440 × 980); visor móvil 366 × 380 (390 × 844). Persistencia subcelular elimina gran parte de los escalones observados en la prueba de deformación binaria. No se garantiza ausencia total de facetas.

### Correcciones de la auditoría del 20 de diciembre

Manos compone la deformación reflejada con continuidad en el plano de simetría, también para anclas sobre el plano. La corrección del volumen actúa solo en la zona de contacto y está limitada; conserva aproximadamente la ocupación de partida, no una masa física ni una forma exacta. Los arrastres largos saturan el desplazamiento y reducen la intensidad si el campo llega a su límite, sin invalidar el gesto por padding innecesario. El cálculo se limita a la intersección de la zona de contacto y el envolvente del material desplazable. La previsualización del arrastre se resuelve en un Web Worker con coalescencia de movimientos; al soltar se confirma la posición final desde la instantánea inicial. El lápiz conserva su última presión válida. El cálculo final y la presentación WebGL todavía pueden causar latencia en piezas grandes; no se garantizan 60 FPS ni conservación física del 99 %.

Pruebas de regresión: seis gestos en cinco primitivas con tolerancia de volumen voxel del 1 %, ocho ediciones sucesivas de un cono, simetría X/Y/Z con anclas sobre y fuera del plano, límite de radio 1,5, presión al soltar, y las pruebas previas de historial y exportación.

### Manipulación simultánea con dos contactos

En Manos, una segunda pulsación táctil sobre el visor activa un gesto continuo que combina la distancia entre dedos (comprimir o estirar), el ángulo relativo (retorcer) y la posición del punto medio (arrastrar). La primera pulsación debe comenzar sobre la pieza; el segundo punto puede estar sobre la misma pieza o su entorno, pero no sobre otra escultura. La transición después de un movimiento de un dedo conserva esa primera deformación; soltar cualquiera confirma una única acción de historial y cancelar restaura toda la instantánea original. Los contactos extra no modifican el gesto. El modo Navegar mantiene el zoom/desplazamiento con dos dedos; en Manos estos se reservan para modelar. El ratón, la navegación temporal y el selector de seis gestos no cambian.

El motor combina transformaciones continuas en el mismo campo implícito (no cambia de modo según un umbral), aplica compensación de volumen local y refleja también el ángulo de giro. Se aceleró el muestreo trilineal de formas previamente editadas; el Web Worker entrega posiciones, índices y normales en buffers transferibles, evitando copiar listas grandes y recomputar normales en el hilo principal. Si la última previsualización coincide con el gesto al soltar, se reutiliza su resultado. Para una escultura de 88×84×86 celdas, ya editada, una prueba local produjo 138.152 triángulos con volumen voxel sin variación al redondear a tres decimales y topología cerrada (131 ms de deformación y 170 ms de extracción, sin incluir preparación ni renderizado). Son mediciones de una ejecución, no una garantía de FPS. Una interacción nueva que termina antes de que el Worker entregue el resultado puede necesitar cálculo final síncrono.

Prueba táctil y lápiz simulado: `SCULPT_BROWSER=/ruta/chromium SCULPT_URL=http://127.0.0.1:4196 python scripts/verify-hands-multitouch.py`. El hardware físico de lápiz/tableta y la impresión física requieren pruebas posteriores en dispositivos reales.

### Escena artística de Pintura

El fondo plano se sustituye por una mesa cenital con marco y luz ambiental. Respetar contraste de controles, lienzo totalmente visible al 100% en escritorio, zoom de 50–300%, independencia de píxeles y modo reducido. No mover ni animar el papel mientras haya un trazo en curso. El nombre de modalidad no es una pestaña; volver al menú para cambiar.

### Manipulación directa de la selección y las manos

- Pintura: arrastrar una región o sus tiradores de esquina mueve o escala directamente. Los deslizadores previsualizan durante el ajuste y confirman al soltarlos; reflejar confirma al pulsar. Cada gesto es una operación de historial. Los controles de escala/giro vuelven al valor neutro porque los siguientes ajustes son relativos a la región ya transformada.
- Duplicar y pegar dejan una copia flotante: arrastrar o tocar el destino la coloca; Escape descarta la previsualización. La obra exportable permanece intacta hasta confirmar el gesto mediante la liberación del puntero. La selección permanece activa después de confirmar. No se necesita Aplicar.
- Manos: Estirar tira del material en la dirección del puntero y amplía progresivamente el alcance local hasta 2.8 veces el contacto. Aplastar, comprimir, doblar y retorcer responden de forma más sensible a gestos cortos con saturación suave. La guía del gesto actualiza aun mientras se calcula la malla. Se conservan límites de rejilla y compensación de volumen; no implica una simulación física exacta.

### Precisión y preparación de piezas

- El modo Ortográfica conserva el objetivo y la escala aparente al cambiar de proyección. Centrar selección encuadra las piezas activas sin modificar la obra. Proyección, acabado y ajuste a pasos se guardan por taller, fuera del archivo editable y del STL.
- El ajuste a pasos es opcional para el gizmo de montaje: 0,25 unidades de traslación y 15° de giro; no cuantiza el pincel. El plano de simetría se orienta y escala con la pieza activa y no es geometría exportable.
- Colocar base muestra una silueta translúcida con las dimensiones elegidas sobre el suelo. Confirmar añade la pieza; cancelar no altera el proyecto.
- El corte usa coordenadas locales de la pieza, incluidas las diagonales XY, XZ y YZ a 45°. La previsualización y la clasificación de celdas comparten plano y posición. Se pueden conservar ambas partes o un lado; los fragmentos demasiado pequeños generan un estado recuperable. No es todavía un corte de plano con ángulo arbitrario ni una operación exacta de malla continua.
- Al exportar un único fragmento editable se usa su superficie local transformada, sin volver a voxelizarlo en coordenadas globales. Evita pérdida de conectividad al rotar una pared fina; la comprobación de malla cerrada sigue activa.

## Sprint de interacción móvil (30 de diciembre)

El taller individual usa una barra inferior con Añadir, Objetos, Arcilla y Vista. Las bandejas contextuales reutilizan los controles existentes; no duplican el historial ni las operaciones de geometría. Deshacer y rehacer permanecen disponibles desde la barra. En pantallas amplias se preserva el taller de escritorio. Durante colocación, corte, previsualización booleana o revelación se conserva el flujo anterior para no ocultar la acción de confirmar o cancelar.

- Objetos: selector rápido de pieza, seleccionar varias, mover, girar, escalar, agrupar, duplicar, eliminar y ajuste de altura de 0,25 unidades cuando Mover está activo.
- Mover: un dedo sobre el sólido desplaza la selección en un plano paralelo a la vista, conservando la separación de grupos. Los ejes originales siguen disponibles. Fuera del sólido se gira la cámara. Dos dedos cancelan el desplazamiento sin registrar una edición y navegan. Un gesto confirmado crea una sola entrada de historial.
- Arcilla: manos y pinceles existentes en una bandeja con tamaño e intensidad; no cambia la extracción de geometría. Se mantiene el gesto opcional de dos dedos sobre la misma pieza. 
- Verificación de UI: `scripts/verify-mobile-dock.py` comprueba dimensiones, uso de la barra, arrastre, deshacer y pinceles a distintas resoluciones. Ejecutarlo con Chromium y WebGL disponible; el dispositivo real sigue siendo indispensable.
- Pendientes de una siguiente iteración: interfaz visual de miniaturas con bloqueo/ocultar, menú por pulsación prolongada, doble toque, imanes/alineación entre superficies, tutorial, favoritos, respuesta háptica. La barra móvil incorpora un selector de objetos, no un panel completo de capas. No se cambia el motor de fusión ni el backend.

La opción «Más» recupera los controles completos también en móvil; se vuelve al taller táctil con el botón del visor. Los recorridos de regresión de geometría históricos abren `?sculptControls=full` explícitamente, mientras las pruebas de la barra y cámara táctil ejercitan la experiencia nueva.

## Taller inmersivo · iteración de escultura (31/12/2026)

El visor tiene prioridad sobre las listas y formularios. Activar por defecto en pantallas táctiles estrechas; en escritorio se activa con **Modo inmersivo**, y **Más** vuelve al taller completo (incluidos cortes, montaje preciso y operaciones de archivo). Un preview de corte, una operación booleana o la colocación explícita de una base suspende el modo compacto para que no se pierdan los controles de confirmación/cancelación.

- Barra inferior única: Añadir, Objetos, Arcilla, Vista, Más; fila de acciones frecuentes con Mover/Girar/Escalar o Manos/Tallar/Alisar e historial fijo.
- Navegar está siempre en el HUD del visor. El botón Ajustes aparece solo durante una herramienta de arcilla activa y muestra el gesto/contacto/sensibilidad de Manos o tamaño/intensidad/suavidad de pincel. No modifica la obra por sí mismo.
- Las acciones delegan en los controles canónicos (sin duplicar el estado de selección, historial o motor), y las etiquetas y estados activos se sincronizan. Las fichas contextuales no cambian la geometría.
- Calcular la altura útil desde la altura real de la cabecera y la barra, incluyendo el área segura. Si el dispositivo en horizontal no ofrece 160 px útiles, se permite desplazamiento; nunca se reduce el visor por debajo de ese mínimo.
- Grafito neutro, jade como acento, rejilla menos dominante, iconos de trazo uniforme y animación de 130 ms solo si el usuario no solicita movimiento reducido. No cambiar material, malla ni iluminación física para obtener este efecto.
- Objetivo de QA: 360/390/430 px y horizontal; desktop en modo completo e inmersivo; sala privada online con cabecera alta; sin solapamiento del visor con el dock en vertical, controles de 44 px, movimiento y deshacer, gestos de cámara, ajuste de pincel sin mutar obra. Véase [validación de esta iteración](validation/immersive-sculpt-workshop.md).

### Objetos, gestos y presentación

- Objetos incluye miniaturas reales obtenidas de las mallas ya renderizadas (solo filas visibles, una por frame, sin extraer geometría ni abrir otro contexto WebGL); los iconos de figura/arcilla son alternativa inmediata. Se preserva el nombre y estado de grupos. Seleccionar, encuadrar, aislar, mostrar y desbloquear son acciones explícitas.
- Ocultar y bloquear son preferencias locales de la sesión de edición: abarcan el grupo completo, excluyen piezas de la selección y de nuevas operaciones directas, pero no cambian el historial de geometría, los archivos, las contribuciones ni la fusión. Para borrar todo o unir todo hay que mostrar y desbloquear primero. Deshacer/rehacer sigue representando la historia de la obra completa. Al cambiar de sala se reinician los estados para no mezclar participantes.
- Mover acepta arrastre directo de un dedo o ratón, conservando el gizmo y la navegación secundaria. En Seleccionar, mantener 520 ms abre el menú de herramientas y el doble toque encuadra. El gesto se cancela al desplazarse o usar dos dedos; durante arcilla no se emplea el temporizador de menú. La vista con el botón «Navegar» mantiene el modelo intacto.
- Alinear centros X/Y/Z es una transformación de historial única, mantiene las distancias internas de grupos y rechaza poses fuera de los límites. El ajuste a pasos existente sigue disponible; no se promete un imán de contacto entre superficies.
- Favoritos (hasta cuatro, elegidos explícitamente) y recientes (hasta cuatro) reutilizan el comando de base original. Se guardan localmente como preferencias de herramientas y no como obras. «Gestos del taller» explica la interacción en Vista.
- «Presentar obra» en la revelación local y «Presentar» en la online muestran la malla final válida con una órbita de 7,2 segundos, fondo neutro oscuro y contraluz. Movimiento reducido muestra una imagen estática; tocar, cambiar de vista o usar la rueda devuelve el control. No altera los originales, la geometría final, el STL ni el registro público. El estudio de luces existente sigue siendo independiente.

### Taller de escultura: herramientas directas y topología

La bandeja de herramientas es única para la vista completa e inmersiva. En PC se sitúa a la izquierda del visor; en móvil debajo, con desplazamiento propio. No ocultar selección, transformación, agrupación, historial, cámara, pinceles o gestos de manos en categorías. Los ajustes dependientes de la herramienta pueden mantenerse contextuales; listas de objetos y configuración avanzada pueden plegarse. Inmersivo ajusta el tamaño del visor, no cambia el catálogo de herramientas.

La vista Malla dibuja la triangulación real sobre el sólido seleccionado sin modificar la obra. Cortar pieza permite de 2 a 8 secciones (2 conserva el corte de posición libre, 3–8 son secciones equidistantes) en un eje local, incluida diagonal. La previsualización muestra todos los planos; confirmar crea piezas de arcilla independientes y deshacer recupera la original. La herramienta reutiliza la partición volumétrica existente: conserva celdas de material, no promete conservar la superficie analítica exacta. Los gestos Agarrar, Estirar con manos y el pincel Estirar permiten deformación local; no se presenta como edición de vértices, aristas/caras ni extrusión poligonal.

### Regiones de malla, integración y tamaño proporcional

La malla pertenece a la selección activa y aparece sin un botón de visibilidad. No se incorpora a la obra exportable. Durante gestos de arcilla y remallado se suspende la triangulación visual para no recalcular su buffer en cada previsualización; vuelve cuando la superficie se estabiliza. En «Editar caras», tocar selecciona el triángulo real que intersecta el rayo, no un cuadrado de la rejilla. Se puede ampliar por vecinos conectados y sumar/quitar con Mayús o el control táctil. El resaltado respeta profundidad y contornos visibles. La herramienta es de primer nivel en la bandeja, antes de las figuras, tanto en escritorio como en móvil e inmersivo. Operaciones directas: mover, estirar, escalar, girar, extraer/hundir; eje normal dominante automático o X/Y/Z, transición suave opcional y paso. La interacción separa seleccionar de modificar: tocar caras nunca deforma; los mandos +/− anclados a la selección aplican un paso o permiten arrastrar en la dirección proyectada. Flechas locales indican hacia dónde actúa el material; Extraer/Hundir muestra normales representativas por cara y una guía desplazada al arrastrar (no una nueva malla), Mover indica el eje firmado, Estirar y Tamaño cambian proporciones y Girar muestra el eje y anillo. Si el eje apunta a cámara, los controles pasan a una fila horizontal con indicación explícita de profundidad; no se interpreta el movimiento vertical como dirección 3D. Al seleccionar se rasterizan las caras sobre la arcilla local en un worker. Al soltar se confirma el candidato calculado y validado en una única entrada de historial; cancelar no edita. En móvil una barra de cinco operaciones y ejes contextuales queda inmediatamente bajo el visor, con blancos táctiles de al menos 44 px, estado sincronizado con el panel completo. Los identificadores de caras se descartan al remallar. El resultado es volumétrico, no un editor de polígonos persistentes; un triángulo menor que la resolución de arcilla puede requerir seleccionar vecinos.

«− Tamaño»/«+ Tamaño» cambian la escala proporcional un 10% por paso (inversos), alrededor del centro de la selección. Se conserva el gizmo de Escalar para cambios de ejes. Integrar piezas expone Unir volumen, Restar volumen e Intersección directamente junto a la selección. Dos piezas deben solaparse o estar conectadas para confirmar la unión como un sólido. Agrupar conserva los sólidos independientes. Los modos de integración siguen usando la vista previa y confirmación existentes.

#### Anclajes y unidades de edición

- El selector de área permite un triángulo, un cuadrilátero virtual (dos triángulos reales convexos, casi coplanares y emparejados de forma determinista), 8/32/128 triángulos conectados, vecinos o una cara plana completa. Si no hay un par válido se conserva el triángulo. La cara plana no atraviesa aristas; si supera el límite se solicita una región menor. No es retopología: no cambia la densidad de la superficie, los datos de la arcilla ni el STL.
- Estirar, Tamaño y Girar muestran un rombo en el origen efectivo del cálculo. Centro usa el promedio de las columnas editables; Punto permite tocar otra cara de la selección para ajustar el anclaje a la superficie editable. Estirar ofrece también los extremos del eje local; Girar y Tamaño usan Centro o Punto. La posición del anclaje no se conserva como vértice persistente después del remallado.
- La selección y las columnas de material se calculan una vez por elección; la rasterización conservadora tiene presupuesto de 120.000 columnas candidatas y 8.192 columnas seleccionadas (una cara de cubo de 4 u cabe). La previsualización es el campo candidato calculado en worker con el mismo pivote y operación; si el usuario suelta antes de recibirlo, se calcula el resultado definitivo fuera del hilo principal. Las zonas locales 3×3, 5×5 y 9×9 permiten trabajar piezas de gran tamaño sin subdividir la superficie visual. Extraer/Hundir usa trayectos de columnas reales; puede limitar el recorrido para conservar respaldo. Comprueba conectividad antes de confirmar una hendidura; no equivale a una garantía de espesor imprimible.
- La selección múltiple, el área y el anclaje se sincronizan con los controles móviles. No se cambia la resolución del volumen durante el gesto. La densidad geométrica configurable y la retopología de quads reales requieren un trabajo separado, sin degradar el acabado ni romper la correspondencia al volumen.

#### Guía estructural y preselección

La guía por defecto utiliza aristas de Three.js con umbral de 12° para reducir ruido en superficies curvas; las diagonales coplanares dejan de dibujarse. Los modos Triángulo/Vecinos/Cantidad/Arista muestran las aristas trianguladas necesarias para elegirlas. El modo Vértice muestra puntos de 10 px; en mallas densas se limita la guía de puntos a unas 4.096 posiciones muestreadas, y el picking sigue utilizando las caras reales. Las primitivas visuales empiezan con cubo 1×1×1, esfera 12×8 y cilindro/cono de 8 lados, ajustando la resolución de curvas grandes para acotar error de cuerda respecto de la arcilla; no modifica la resolución volumétrica ni el STL. La selección de vértice/arista toma sus caras incidentes, no modifica un vértice persistente. En PC, el hover anticipa el conjunto de caras que se seleccionará o la máscara del área local; al confirmar la selección se resaltan las columnas realmente editables. El margen de selección de vértices/aristas es de 18 px y 28 px en táctil, con muestras auxiliares en pantalla junto a la silueta y comprobación de oclusión del candidato. Los incidentes se filtran por orientación frente a cámara (no garantiza visibilidad de todas las caras de una región ante otras piezas superpuestas). En móvil se elige tocando, sin gesto hover; paso, transición, acciones +/− y estado están junto al visor.

#### Auditoría de recursos del taller

- Las aristas estructurales se generan una vez por versión de geometría y se reutilizan en cambios de herramienta. Las mallas de más de 5.000 triángulos se preparan en un worker con adyacencias empaquetadas e índice BVH; se transfiere el resultado con arrays tipados, no estructuras de objetos por triángulo. Caché acotado a cuatro geometrías; al descartar la geometría se libera su guía/índice. El raycast acelerado se aplica a la pieza seleccionada si su índice está listo; otras piezas conservan el raycast de Three.js para oclusión.
- Cada elección de área y operación volumétrica se calcula fuera del hilo principal. Cancelar o cambiar de pieza invalida resultados anteriores. Durante arrastre se difiere el cálculo 90 ms y muestra el candidato real cuando está listo; al confirmar se reutiliza ese candidato si coincide con el paso, eje, pivote y selección. Si falla o no cambia material, se informa junto al visor y no se registra historial.
- No se ha comprobado FPS, memoria GPU ni ergonomía visual en dispositivos reales para esta iteración. Consultar el registro de QA y ejecutar el script del visor con Chromium/WebGL funcional.
