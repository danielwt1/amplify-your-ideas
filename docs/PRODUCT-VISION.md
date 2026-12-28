# Shadowverse — Visión del producto

**AWS Amplify Your Ideas · Personal Expression · #personal-expression**

Shadowverse es un juego de creación artística colaborativa en el que dos, tres o cuatro personas aportan su interpretación individual y descubren al final una obra que combina las contribuciones de todos. La intención es que cualquier persona pueda experimentar con el arte digital, crear con amigos y conservar, compartir o incluso fabricar el resultado.

## Experiencia de juego

1. Una persona crea una sala de Escultura y selecciona la cantidad de participantes.
2. Invita a sus compañeros mediante un enlace o código. Cada jugador entra desde su propio equipo y recibe una identidad visual.
3. Cada jugador crea libremente en su espacio. Puede elegir una temática con el grupo o experimentar. En una ronda a ciegas, los aportes permanecen ocultos hasta la revelación.
4. Cada participante confirma que terminó. La sala espera a todos y conserva las versiones entregadas.
5. Shadowverse combina las contribuciones y muestra la obra final junto con los originales. Los autores pueden explorar el resultado, compartirlo o iniciar otra ronda.
6. Cuando corresponda, el grupo puede exportar la obra, publicarla en el museo o imprimir la escultura en 3D.

Desde el 28/12/2026, Escultura es el único modo disponible desde el menú y en nuevas partidas. Pintura se conserva para recuperar borradores, salas preexistentes y obras publicadas; la siguiente tabla documenta ambos motores. El prototipo local A/B permite probar la creación y la unión en el mismo navegador, mientras que el producto final incorpora jugadores en equipos diferentes.

| Modo | Creación individual | Obra colectiva |
| --- | --- | --- |
| Pintura | Lienzo, pinceles, formas, relleno, color y borrador | Una sola pintura que mezcla todas las contribuciones, con relieve 3D opcional |
| Escultura | Figuras geométricas, transformación, arcilla, tallado y montaje de piezas | Una malla 3D fusionada que se puede explorar, ajustar y exportar como STL cuando sea fabricable |

## Principios de experiencia

- El lienzo es el área principal. Las herramientas se organizan siguiendo la [guía del taller](STUDIO-DESIGN.md), con una identidad propia inspirada en editores artísticos.
- Los jugadores tienen libertad para crear, modificar y deshacer sin perder sus originales. La edición de otro participante requiere su propia sesión.
- La unión produce una obra nueva y única. Debe conservarse la pintura compuesta o la malla fusionada que realmente se presenta al usuario.
- La revelación es parte central del juego. La aplicación debe hacer comprensible el progreso de la ronda y reconocer la autoría de cada contribución.
- La experiencia de iluminación permite explorar cómo cambia la percepción de la obra con luces y sombras. La exportación física conserva la geometría validada; la iluminación virtual es una forma de presentación.
- El museo debe dar continuidad a la experiencia, permitiendo recorrer obras reales creadas por los participantes con sus créditos y respetando la decisión de publicarlas.

## Alcance

Las prioridades distinguen lo imprescindible para una experiencia completa (P0), sus ampliaciones competitivas (P1) y posibles evoluciones (P2). GitHub Issues contiene los criterios de aceptación y el estado operativo.

### P0 — Experiencia completa

| Capacidad | Estado de referencia |
| --- | --- |
| Editor de pintura individual y herramientas de dibujo | Implementado en el prototipo |
| Taller 3D independiente, figuras, transformación y arcilla | Implementado en el prototipo |
| Unión de aportes, relieve opcional, suavizado y STL | Implementado para dos aportes locales |
| Borradores editables y recuperación local | Implementado |
| Interfaz artística y revelación A/B | Implementado; [#16](https://github.com/danielwt1/amplify-your-ideas/issues/16) pendiente de cierre formal y [#17](https://github.com/danielwt1/amplify-your-ideas/issues/17) cerrada |
| Pantalla de entrada y creación de partida | Pendiente de issue específica |
| Salas online para dos a cuatro jugadores | Pendiente [#18](https://github.com/danielwt1/amplify-your-ideas/issues/18) |
| Sincronización de aportes independientes, permisos y reconexión | Pendiente [#19](https://github.com/danielwt1/amplify-your-ideas/issues/19) |
| Composición de dos, tres o cuatro aportes | Pendiente de generalización [#20](https://github.com/danielwt1/amplify-your-ideas/issues/20) |
| Rondas, confirmación de aportes y revelación | Pendiente [#21](https://github.com/danielwt1/amplify-your-ideas/issues/21) |
| Estudio interactivo de luces, materiales y sombras | Pendiente de issue específica |
| Museo virtual con obras públicas | Pendiente de issue específica |
| Publicación y enlaces para compartir obras | Pendiente de issue específica |
| Validar una impresión física creada desde la aplicación | Pendiente [#5](https://github.com/danielwt1/amplify-your-ideas/issues/5) |
| Aplicación pública en AWS Amplify | Pendiente; ver [AMPLIFY.md](AMPLIFY.md) y [SUBMISSION.md](SUBMISSION.md) |

Los estados reflejan el estado del producto al integrar el PR #23. Consultar las issues y las evidencias para conocer el avance posterior.

### P1 — Diferenciadores competitivos

- Modalidad de creación a ciegas, con revelación al confirmar todos los aportes.
- Votaciones autenticadas y exposiciones de la semana actual/anterior — implementadas, pendientes de validación en el servicio desplegado.
- Historias, dedicatorias y créditos vinculados al consentimiento de cada autor — implementados.
- Validación de impresión: comprobaciones de malla y voladizos, estimación de apoyo, centro de masa y tramos de espesor muestreados. La fabricación, soportes y espesores reales se verifican en el laminador y en la impresión física.
- Generación local de video artístico desde la obra publicada, pendiente de prueba de grabación real en navegador.

### P2 — Posibles evoluciones

- Realidad aumentada para explorar las esculturas en espacios reales.
- Esculturas artísticas con tres proyecciones.
- Emparejamiento con otros jugadores.
- Diseño de lámparas personalizadas.

## Demostración de la propuesta

La presentación debería recorrer una partida real, enseñar la independencia de las contribuciones y la revelación de un resultado único. Para la escultura, queremos enseñar una pieza físicamente impresa desde la propia aplicación y explorar sus sombras con iluminación real.

La [validación de la beta](validation/beta.md) registra la exportación y el laminado de una escultura. La impresión física debe verificarse con la pieza real. El modo de escultura actual crea geometría mediante modelado y unión volumétrica; una futura capacidad de controlar varias proyecciones de sombra requiere su propia validación.

## Documentos relacionados

- [Especificación funcional y técnica del prototipo](SPEC.md)
- [Guía visual del taller](STUDIO-DESIGN.md)
- [Validación del diseño del taller](validation/studio-design.md)
- [GitHub Issues](https://github.com/danielwt1/amplify-your-ideas/issues)
- [Requisitos y evidencias de entrega](SUBMISSION.md)
