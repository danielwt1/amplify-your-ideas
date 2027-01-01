# Shadowverse — blind collaborative sculpture

**AWS Amplify Your Ideas · Personal Expression**

A browser-based creative game for two to four people who sculpt privately, reveal their contributions together, and turn them into a shared 3D artwork. Explore the result, compare the original contributions, share it in the public museum with all authors' consent, or export a validated STL for fabrication.

- **Live preview:** [Play Shadowverse](https://preview-brky--shadowverse.amplify.app/#menu)
- **Public museum:** [Explore artworks](https://preview-brky--shadowverse.amplify.app/#museo)
- **Try without an account:** open the free sculpture workshop and create an A/B composition locally.
- **Play with friends:** create a room, share its invitation, create independently, and reveal when everyone is ready. Online rooms require a configured Amplify backend.

## Architecture and release

TypeScript and Vite run the sculpting application; Three.js renders and handles interaction. Editable clay and continuous signed-distance fields drive geometry; background workers handle expensive operations. The automatic online fusion attempts genuine contact and rejects invalid/disconnected compositions. Its added-material budget is 0.9% of sampled union occupancy per two-author stage (split for larger rounds), not an exact physical-volume or visual-fidelity guarantee.

AWS Amplify Gen 3 hosts the frontend and supplies authentication, the managed PostgreSQL/Data API backend and room/publication RPCs. The game does not require a generative AI model. Public works contain the approved artifact, not private drafts.


```mermaid
flowchart LR
    A[Artist A browser] --> F[Amplify-hosted frontend]
    B[Artists B–D browsers] --> F
    F --> E[Local clay and fusion engine]
    E --> S[Three.js view / STL export]
    F --> API[Amplify Data API / auth]
    API --> DB[(Managed PostgreSQL)]
    DB --> R[Private rooms / drafts / sealed rounds]
    DB --> P[Approved public artworks / votes]
    P --> M[Public museum]
```

The diagram shows logical responsibilities: each artist runs the frontend and its geometry engine locally; only shared state and approved artifacts travel through the backend.

| Release item | Status |
| --- | --- |
| Live preview | Public menu and an existing gallery artwork verified 2027-01-01; deployed commit not yet verified |
| Local build and tests | See [release checklist](docs/RELEASE-CHECKLIST.md) |
| Official Amplify skill | [Installation and use evidence](docs/AMPLIFY.md) |
| Demo video and Builder Center article | Drafts prepared; publication pending |
| Costs | [Estimate and account verification](docs/COSTS.md) |
| Target submission | January 14, 2027 (Bogotá) |

**Quick start:** Node.js 24+, then `npm ci`, `npm run dev`. Run `npm test` and `npm run build` before submitting changes. Local workshop requires WebGL; the public museum has a gallery/raster fallback.

The [release checklist](docs/RELEASE-CHECKLIST.md) distinguishes implemented features, automated evidence and acceptance still needed on real devices.

## Documentación

- [Visión del producto y alcance de Shadowverse](docs/PRODUCT-VISION.md)
- [Dirección de diseño del juego](docs/GAME-DESIGN.md)
- [Especificación funcional y técnica](docs/SPEC.md)
- [Instalación y uso de la skill de Amplify](docs/AMPLIFY.md)
- [Requisitos, checklist y plantillas de entrega](docs/SUBMISSION.md)
- [Estimación y medición de costos](docs/COSTS.md)

## Ejecución local

Con Node.js 24 o posterior:

```bash
npm ci
npm run dev
npm test
npm run build
```

## Probar el taller

La entrada muestra el menú artístico centrado en Escultura. **Taller libre de escultura** abre directamente el taller A/B; **Continuar taller local** recupera el proyecto de escultura de ese dispositivo. **Nueva partida** crea una sala de escultura pública o privada de 2 a 4 personas cuando Amplify está configurado. **Unirse a partida** muestra salas públicas de escultura o permite abrir una invitación privada. El anfitrión puede iniciar antes con al menos dos participantes. Cada jugador trabaja en su propio proyecto, entrega y revela una pieza colectiva. El museo, los originales y la exportación STL se mantienen. Sin backend, el menú conserva la preparación local.

**Compatibilidad:** Pintura sale del menú y de nuevas partidas desde el 28/12/2026. Se conservan su código, borradores, obras publicadas y salas preexistentes: el enlace directo `/#taller/pintura` sigue disponible para recuperación, y las invitaciones o sesiones antiguas siguen funcionando. No se requiere migración de Amplify.

- **Pintura (modo histórico, no visible en el menú)**. Dibuja A y B con pinceles duro y suave, lápiz, marcador, borrador, líneas, rectángulos, elipses, triángulos, bote de pintura y cuentagotas. Ajusta grosor, opacidad, suavizado y tolerancia; guarda colores recientes. Usa Capas para añadir hasta 12 capas por autor, renombrarlas, bloquearlas, ocultarlas, cambiar su opacidad u orden. Seleccionar (V) permite mover, escalar, girar, duplicar y copiar/pegar una región de la capa activa; confirma o cancela antes de cambiar la obra. El historial por autor se recupera tras recargar, dentro del límite de almacenamiento. El zoom y Desplazar (H) solo cambian la vista. Pulsa **Mezclar pinturas** para obtener un solo lienzo; Componer y mezclar centra y ajusta las obras para mezclar colores, o puedes conservar posiciones originales. Puedes suavizar el contorno y abrir el relieve 3D. El navegador guarda los dos lienzos editables.
- **Escultura**. Abre **Escultor A** o **Escultor B**, añade figuras (esfera, cubo, cilindro, cono y toroide) con dimensiones configurables o una base de arcilla libre. Usa Seleccionar (V), Varias (toca para sumar/quitar o usa Mayús/Ctrl/Cmd al pulsar), Todas (Ctrl/Cmd+A) y Esc para limpiar. Agrupa (Ctrl/Cmd+G) y desagrupa (Ctrl/Cmd+Mayús+G) sin fusionar geometría; los conjuntos se mueven, giran, escalan uniformemente y se copian o duplican con datos independientes. Selecciona piezas y usa los controles de transformación, los seis pinceles (añadir, tallar, alisar, estirar, pellizcar, aplanar), radio, intensidad, caída y simetría. Corta por planos locales, duplica o agrupa piezas y monta mediante unión, resta o intersección con vista previa. Cada taller mantiene sus propias piezas. Guarda componentes editables o exporta una selección conectada y válida a STL. Acerca o aleja con la rueda o los botones sin modificar la arcilla. Clic derecho breve o Q abre las herramientas rápidas; arrastra con el botón derecho para orbitar. Pulsa 1–6 para cambiar de pincel, G/R/S para mover/girar/escalar, N para navegar o F para centrar. Mantén Espacio con el visor enfocado para navegar temporalmente.
- **Fusionar esculturas**. La fusión híbrida elige un contacto según la ocupación real de las formas, ajusta el énfasis A/B mediante escalas relativas acotadas y añade una transición local acotada. Las primitivas intactas se evalúan analíticamente, la arcilla editada mediante su campo de distancia interpolado, y la superficie conjunta se extrae de esos campos para conservar curvas lisas. Al entrar a Moldear unión se conserva la superficie continua y el mapa de aportes; solo el primer trazo que cambie material confirma la conversión a arcilla voxel editable. Finalizar sin cambios conserva el STL original, incluso tras recargar. La fusión orgánica mantiene la escala original, y el encaje manual permite ajustar separación. Pulsa **Moldear unión** para añadir arcilla o tallar la fusión. Al terminar puedes redondearla y exportar la malla visible a STL si pasa las comprobaciones.
- **Intercambiar**. Los talleres guardan borradores 3D en el navegador. También puedes enviar a otro participante el archivo editable descargado e importarlo en su taller A o B. El taller local permite colaboración por turnos o archivos; las partidas online permiten aportes privados desde dispositivos independientes.

### Museo y presentación

Las obras de sala publicadas mediante consentimiento unánime aparecen en Obras recientes del museo 3D. Recorre las salas con WASD/flechas, arrastra para mirar, selecciona una obra y abre su detalle. La galería de lista sigue disponible. Mis publicaciones muestra el progreso y enlace público de la sala activa. Una historia o dedicatoria opcional y la presentación pública (Estudio, Contraste o Galería) forman parte del contenido aprobado. Las cuentas autenticadas pueden votar una vez por obra y semana UTC (y retirar su voto); las exposiciones de la semana actual y anterior muestran hasta doce obras más votadas. En el detalle de una publicación se puede generar un video local de seis segundos con créditos, sin subirlo a internet. El botón **Comprobar STL** del conjunto incluye estimaciones de espesor y apoyo; son orientativas, no sustituyen un laminador. Véase [validación de los diferenciadores P1](docs/validation/museum-p1.md).

El backend debe exponer los RPC de exposiciones y presentación del historial existente. El incremento de release no requiere cambios de esquema; no ejecutar migraciones pendientes al actualizar solo el frontend sin autorización. Ver [estado y compatibilidad](docs/AMPLIFY.md). La grabación depende de Canvas captureStream/MediaRecorder y WebGL para la escultura.

Los pinceles lápiz, carbón, pastel, tinta y marcador responden a la inclinación del lápiz compatible. Consulta la [revisión de implementación y validación pendiente](docs/validation/final-implementation.md) para ejecutar las pruebas de navegador y el benchmark 3D. Para QA en GPU real, Windows, móvil y colaboración, sigue la [guía de aceptación de escultura](docs/validation/sculpture-real-device.md).

### Revelar la obra entre dos personas

En pantallas táctiles, el taller inmersivo ofrece herramientas contextuales debajo del visor y ajustes rápidos de arcilla. En escritorio, activa **Modo inmersivo** para usar la misma distribución; **Más** recupera todos los controles. Objetos permite seleccionar, encuadrar, ocultar y bloquear piezas o grupos sin cambiar la obra; en una fusión válida, **Presentar obra** muestra una órbita de cámara sin alterar el STL. Consulta la [validación del taller inmersivo](docs/validation/immersive-sculpt-workshop.md).

En la prueba local, cada participante trabaja en A o B. Después de mezclar las pinturas o fusionar las esculturas, la galería reúne los dos aportes y la obra conjunta. En móvil, cambia entre las tres vistas con los botones de la galería. Usa **Editar A** o **Editar B** para regresar al aporte y volver a componer la obra.

La [validación de la beta](docs/validation/beta.md) incluye el STL de prueba y evidencia del laminado. La [fusión artística](docs/validation/artistic-fusion.md), la [costura adaptativa](docs/validation/adaptive-fusion-budget.md) y la [medición del motor](docs/validation/clay-engine.md) documentan esta iteración y sus límites.

La configuración de Amplify Gen 3 instala con `npm ci`, ejecuta `npm run build` y publica `dist`.

Para validar las salas contra el backend oficial, arranca el stack con `aws amplifygen3 local run` y ejecuta `node scripts/verify-amplify-lobby.mjs` en otra terminal. Consulta los [requisitos, resultados y preparación de preview](docs/AMPLIFY.md#validación-local-en-el-equipo-21-de-diciembre-de-2026).

## Licencia

[MIT](LICENSE).

**Ver aportes:** en la obra conjunta activa esta opción para distinguir A, B, zonas compartidas y material generado. El mapa es diagnóstico; desactivarlo recupera la obra artística y no modifica STL ni originales. El mapa de escultura muestra la ocupación remuestreada de ambos aportes y de la costura, no autoría exacta de la superficie interpolada; si remodelas la unión, restablécela para recuperar su procedencia. Véase [validación de fusión](docs/validation/artistic-fusion.md).
