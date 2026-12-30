# Salas y rondas — contrato de dominio

Avance de #18, #19 y #21. El editor local A/B no cambia; no se presentan salas simuladas al jugador. La composición N aportes es #20 y constituye una dependencia del worker.

## Ciclo de vida

| Estado | Acciones autorizadas |
| --- | --- |
| lobby | Crear, ingresar con invitación válida, salir antes de iniciar (excepto anfitrión). El anfitrión inicia cuando se completan las plazas. |
| creating | Cada participante guarda solo su aporte y confirma la versión exacta guardada. El servidor muestra progreso sin revelar las obras ajenas. |
| composing | Todos confirmaron. Instantánea sellada e inmutable, ordenada por A/B/C/D. Un proceso autorizado compone a partir de ella. |
| revealed | Una sola referencia a resultado compartido, originales disponibles según política de acceso. El anfitrión puede empezar otra ronda con los mismos participantes. |

Capacidad exacta 2–4, modo fijo, identidad estable de participante y nombre visible. Las letras no son credenciales. Se mantiene la obra anterior al iniciar otra ronda. En esta primera política todos los aportes permanecen privados hasta la revelación; la variante de compartir durante la creación se definirá después.

## Límite de confianza

- El servicio obtiene el actor de autenticación, no del JSON. Verifica invitación (token aleatorio, expiración y revocación), pertenencia a sala, y autorización de cada recurso. La respuesta se construye con roomView; no serializar el agregado completo a un cliente.
- El metadato de versión contiene referencia inmutable y SHA-256 del contenido. El servidor debe verificar propiedad, modo, tamaño, esquema y digest antes de guardar; validar también la autorización de descarga. Los objetos no deben ser públicos por defecto.
- El adaptador de persistencia debe leer de forma consistente y hacer compare-and-swap atómico por revisión. mutateRoom vuelve a evaluar una transición pura frente al estado actualizado. Así un ingreso simultáneo no crea plazas extra y la última confirmación sella una sola vez.
- El guardado recibe versión esperada y requestId. Se admite reintentar la última versión idéntica; un conflicto obliga a reconciliar y no pisa el aporte. La cola de cambios pendientes del cliente y la reconexión con autenticación persistente aún no existen.
- publishResult es una transición interna del worker, no un comando aceptado desde el navegador. El worker usará la instantánea sellada y artefactos validados, con clave idempotente sala/ronda; no puede reemplazar una obra publicada.

## Integración pendiente

1. Confirmar arquitectura y recursos oficiales de Amplify mediante la skill aws-amplify, documentando su uso. No se han creado recursos AWS ni asumido un servicio de tiempo real específico.
2. Implementar repositorio persistente, autenticación, invitaciones y acceso a objetos. El cliente nunca escribe directamente el agregado.
3. Conectar lobby, entrada, estados de conexión, revisiones y cola de guardado de cada editor. Probar sesiones independientes.
4. Generalizar composición de #20 a 2–4 aportes y conectar el worker, con errores recuperables y reintento. Publicar solo artefactos validados, conservar los originales.
5. Realizar pruebas end-to-end en navegadores separados y contra backend real. El modelo de dominio no acredita colaboración online ni cierra las issues.

## Pruebas del dominio

```sh
node --test tests/rooms.test.mjs
```

Casos: capacidades, autorización por actor, reingreso, concurrencia de ingresos y guardados, reintentos, conflictos, aislamiento antes de revelar, 2/3/4 jugadores en ambos modos, sello único y resultado idéntico para todos, nueva ronda. Las pruebas usan un repositorio simulado solo para verificar el contrato CAS; no prueban AWS ni transporte real.

Límites adicionales: expiración de sala/invitaciones, cambio de anfitrión, abandono de ronda, política de retención e historial paginado se definen en integración. La memoria local de este modelo no es almacenamiento durable.

## Integración con el menú

El PR #72 incorpora una configuración local separada (`src/match-config.ts`) y preparación del lobby sin identidad ni preguntas de red. El adaptador futuro mapeará `paint` / `sculpt` a `painting` / `sculpture`, aplicará privacidad y modo a ciegas en el servidor, validará códigos y autorización y devolverá `roomView`. No se consideran implementadas las invitaciones, presencia ni sincronización hasta que existan pruebas entre clientes independientes.

Validación de integración local (21-dic-2026): suite combinada del PR #72 y el dominio de #46, 121/121 pruebas aprobadas y `npm run build` correcto. No se desplegó infraestructura AWS.

## Integración Gen 3 — primer incremento (21-dic-2026)

Se utiliza el backend administrado de Amplify Gen 3, no AppSync/DynamoDB de Gen 2. La API de datos PostgREST admite RPC SQL; las mutaciones del lobby se ejecutan en transacciones de PostgreSQL. Esto evita que el navegador reciba el agregado o tenga permisos para actualizarlo directamente.

- `migrations/20261221060000_shadowverse_lobby.sql`: habitaciones y miembros en esquema privado, sin permisos de acceso directo para anon/authenticated. Funciones públicas específicas con SECURITY DEFINER, search_path vacío, grants explícitos solo a authenticated y actor derivado de auth.uid().
- `shadowverse_create_room` crea una sala privada a ciegas de 2–4 personas y un token aleatorio de 122 bits, que solo devuelve al anfitrión. Se almacena SHA-256 y caduca a las 24 h; se puede rotar desde el lobby. Se limita a 10 creaciones por identidad cada 24 h.
- `shadowverse_join_room` bloquea la fila de sala, reserva una letra libre, y actualiza la revisión dentro de la misma transacción. Reintentar con la misma identidad y código activo no ocupa otra plaza. `get_room` recupera una membresía incluso si su invitación expiró.
- `shadowverse_leave_lobby` y `shadowverse_start_round` usan el mismo bloqueo. Solo el anfitrión puede iniciar cuando se completan las plazas. La rotación y creación de invitaciones son exclusivas del anfitrión. La vista no muestra identidades de autenticación, tokens, hashes ni borradores.
- `src/rooms/amplify-lobby.ts` encapsula el SDK oficial y las RPC, valida las proyecciones y no acepta identidad de actor enviada por el usuario. El SDK se carga bajo demanda; aún no se invoca desde el menú. Los tokens de 32 hexadecimales ya son reconocidos por la ruta de invitación.

**Decisión arquitectónica:** el dominio TS permanece como referencia ejecutable y el repositorio CAS se conserva para adaptadores/worker. Las transiciones de lobby tienen un equivalente SQL explícito y pruebas que comparan su proyección con el dominio TS. No se permite al cliente ejecutar el CAS con un agregado arbitrario. Revisar paridad al ampliar las transiciones de ronda. Las fases posteriores de composición no están implementadas en SQL todavía.

### Validación y siguientes incrementos

`node --test tests/amplify-lobby*.test.mjs tests/match-config.test.mjs` ejecuta el SQL del lobby dentro de PostgreSQL 17.5 embebido (PGlite 0.3.15) con roles y `auth.uid()` simulados. La [verificación del backend local oficial](AMPLIFY.md#validación-local-en-el-equipo-21-de-diciembre-de-2026) prueba Better Auth, PostgREST y tres sesiones SDK independientes. Dos participantes compiten por la última plaza y se conserva una sola admisión. Las tablas privadas mantienen RLS y carecen de permisos directos para clientes. Las RPC `SECURITY DEFINER` son la frontera de acceso: comprueban el actor autenticado y devuelven proyecciones limitadas. Antes de publicar:

1. Repetir la validación de migraciones y permisos en preview. Probar expiración natural de sesión además de cierre y nueva autenticación.
2. Conectar la entrada y el lobby con autenticación SDK, invitación copiable, recuperación de sala y refresco de estados. Ofrecer solo sala privada a ciegas hasta que se implemente otra política. No habilitar inicio de partida en la UI hasta conectar el editor de una ronda.
3. Versionar los borradores de cada autor, verificar tamaño/esquema/digest, y garantizar acceso exclusivo mientras se crea. Añadir el proceso de composición N (#20), sellado, publicación y nueva ronda (#21).
4. Definir retención, cancelación, abandono, eliminación de usuarios, límites de almacenamiento, creación idempotente ante respuesta perdida y rate limiting del entorno público. Revisar antes de habilitar inscripciones abiertas.
5. Prueba end-to-end desde dispositivos distintos. Mantener abiertas #18, #19, #20, #21 y #44.

Referencias oficiales: [Amplify backend](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-backend.html), [RPC](https://docs.aws.amazon.com/amplify/latest/userguide/backend-data-api-rpc.html), [seguridad de datos](https://docs.aws.amazon.com/amplify/latest/userguide/backend-rls.html), [migraciones](https://docs.aws.amazon.com/amplify/latest/userguide/backend-data.html).

## Salas públicas y privadas en el menú

`20261221180000_shadowverse_public_lobby.sql` conserva las salas existentes como privadas y agrega descubrimiento de salas públicas. El listado muestra hasta 50 salas abiertas con cupo creadas en las últimas 24 horas. La migración de invitados agrega una RPC con la misma proyección mínima para visitantes. Devuelve ID, modo y ocupación. Las tablas privadas conservan RLS y el acceso directo sigue revocado. La entrada pública y la entrada por invitación adquieren el mismo bloqueo de fila y reutilizan la reserva de plaza. El enlace privado se conserva en la pestaña del anfitrión hasta su vencimiento. Renovarlo invalida el enlace anterior.

El menú usa registro e inicio de sesión de Better Auth a través del SDK. Actualiza las plazas cada 12 segundos mientras el lobby está visible y recupera la última sala de esa pestaña al recargar. La creación online es a ciegas en ambas modalidades. El taller compartido y la revelación online siguen pendientes.

Para reproducir la validación, ejecutar `aws amplifygen3 local run` y, en otra terminal, `node scripts/verify-amplify-lobby.mjs`. Para verificar la UI con Playwright, apuntar `SCULPT_URL` a la URL local impresa por Amplify y ejecutar `python3 scripts/verify-online-rooms.py`. Las pruebas usan cuentas desechables en el backend local.

### Entrada sin cuenta

`20261221185236_shadowverse_guest_lobby.sql` permite a un visitante elegir un apodo y ocupar una plaza mediante el listado público o una invitación privada vigente. Las cuentas de Amplify Auth siguen siendo una opción para participantes y anfitriones. El invitado conserva una credencial aleatoria por sala en el almacenamiento de la pestaña. PostgreSQL deriva un identificador de invitado del ID de sala y esa credencial. La credencial se envía en el cuerpo de la llamada y nunca forma parte del enlace ni de la proyección de sala. La reconexión en la misma pestaña conserva la plaza. Salir elimina la membresía y deja de autorizar esa credencial.

Los RPC de invitado permiten listar, ingresar, consultar la propia sala y salir. La entrada comparte el bloqueo y la reserva de plaza con las cuentas registradas. La migración conserva la eliminación en cascada de las membresías autenticadas y las tablas privadas mantienen RLS y permisos directos revocados.

`20261221213434_shadowverse_guest_hosts.sql` permite crear salas públicas y privadas con apodo. El anfitrión invitado ocupa la plaza A y puede renovar la invitación privada. La credencial de anfitrión se conserva en la pestaña y el servidor la vincula a cada sala. Un mismo intento de creación recupera la misma sala si se repite tras un fallo de red. La base conserva el límite de 10 salas por credencial de anfitrión en 24 horas y aplica un límite compartido de 100 salas creadas por invitados durante ese periodo. Las salas existentes de anfitriones con cuenta conservan su vínculo a Amplify Auth y la eliminación en cascada.

## Primera ronda de Pintura a ciegas

Los enlaces privados de 32 caracteres ingresan directamente como invitado con una identidad guardada en la pestaña. El enlace se retira de la URL al confirmar la membresía. Al crear una sala de Pintura desde el menú, el anfitrión habilita la ronda automática. Las sesiones existentes conservan sus datos y el anfitrión habilita el flujo online al recuperar el lobby.

La última reserva de plaza arranca la ronda en la misma transacción. Cada persona usa el atelier existente con un solo lienzo, sus herramientas y capas. Su borrador editable y su historial se guardan en ese navegador con una clave por sala, ronda y jugador, separada del borrador A/B local. La interfaz muestra el progreso de los participantes. La entrega fija una imagen PNG de 512 × 512 y el servidor reserva sus bytes a la tabla privada `paint_submissions`. El resultado exige membresía y la fase `revealed`, que se alcanza cuando todos entregan. La misma composición de 2 a 4 aportes se construye en cada navegador a partir de esas imágenes selladas. Cada jugador abre la revelación con **Mezclar pinturas**, disponible después de la última entrega. Ahí puede consultar la obra conjunta y cada original, y abrir el visor de relieve del taller para la pintura seleccionada.

Para validar, ejecutar `node scripts/verify-amplify-lobby.mjs` y `python3 scripts/verify-online-paint.py` contra el backend oficial local. La prueba en Chromium cubre la entrada directa, el aislamiento de lienzos, la recuperación del borrador, la entrega y una revelación idéntica con 2 y 4 participantes en ventanas de escritorio y móvil. El archivo `verify-online-rooms.py` verifica también el arranque de Escultura, el aislamiento de proyectos y el regreso al taller local.

### Escultura online y arranque con plazas libres

`20261222001101_shadowverse_sculpt_and_early_start.sql` habilita el taller individual de Escultura y agrega el inicio anticipado para ambos modos. El anfitrión puede pulsar **Iniciar partida** a partir de dos participantes. El servidor bloquea la sala, cierra nuevos ingresos y usa el número de miembros presentes como tamaño efectivo de la ronda. La última plaza sigue iniciando el taller automáticamente si se completa el cupo configurado.

Escultura abre el visor y las herramientas existentes para un solo proyecto que se guarda en el navegador por sala, ronda y jugador. La entrega y la fusión de piezas entre dispositivos siguen pendientes.

### Primera ronda de Escultura: entrega sellada y revelación

El incremento introduce `20261222010000_shadowverse_sculpt_submissions.sql` y las RPC `sculpt_submit` / `sculpt_result`. Cada participante entrega el proyecto editable versionado de su taller (no una captura renderizada). El servidor comprueba membresía por cuenta o credencial de invitado, ronda y fase; valida envolvente, dimensiones, pose, límites de celdas y representación empaquetada. Máximo 2 MB UTF-8 y 2.097.152 celdas decodificadas por entrega. Guarda el proyecto y SHA-256 en esquema privado, con acceso directo revocado. La entrega es inmutable, con reintento idempotente del mismo contenido. La última entrega cambia la fase en una transacción. No se entregan originales a otros miembros antes de revelarse la ronda.

El editor continúa aislado por sala/ronda/autor. Bloquea la entrega mientras existe un gesto o una operación pendiente. Tras un fallo de transporte permite reintentar exactamente la entrega anterior; si el servidor confirma un rechazo definitivo y la sala sigue en creación, desbloquea el borrador. La UI identifica jugadores por letra y color, muestra estado de conexión y reintento. En revelación, un worker ejecuta la composición determinista N sobre las entregas ordenadas por letra, conserva originales seleccionables y valida la geometría antes de habilitar exportación de la obra. Un fallo de fusión conserva acceso a los originales; no se considera resuelto por mostrar objetos juntos.

Validación automatizada: `node --test tests/amplify-sculpt-submissions.test.mjs tests/sculpt-round-composition.test.mjs tests/lobby-feedback.test.mjs`. Los scripts `verify-online-sculpture-mocked.py` y `verify-lobby-feedback.py` verifican la UI con RPC simuladas. La migración se ejecuta en PostgreSQL embebido (PGlite); **no se ha validado aún esta migración nueva con el runtime Gen 3 oficial ni desplegado en AWS**. Ejecutar las migraciones y verificar permisos, reconexión y entrega en el entorno oficial antes de activar el cambio en producción. No implementa nueva ronda persistente, edición colaborativa del mismo borrador, publicación ni museo; #18–21 permanecen abiertas hasta validar sus criterios completos.

### Revelación integrada y museo compatible con el servidor existente

- La fusión automática online busca una intersección real de entre 6% y 65% del volumen muestreado del aporte menor, con objetivo de 27%, y exige que quede al menos 35% exclusivo de cada fuente. Mantiene escala, usa transición local de campo implícito y exige una sola componente y superficie cerrada, sin puentes artificiales ni pedestal automático. Para tres o cuatro participantes se integra secuencialmente en orden de letra; estos porcentajes rigen cada etapa, no garantizan conservación perceptual global de cada autor. Si no hay una unión válida, quedan los originales y el encaje manual.
- La resolución máxima de la rejilla automática disminuye de 112 a 80 para acotar trabajo y tamaño del artefacto; las raíces continuas refinan los bordes. El encaje directo manual conserva su resolución y flujo separado.
- Si el servidor no ofrece las RPC recientes de autorización de entrega y publicación, se usan las RPC ya existentes de entrega, propuesta y consentimiento. Cada autor deberá aprobar el digest exacto antes de que aparezca públicamente; no se simula aprobación ni se cambia el esquema. No se reintenta otra mutación por errores de permisos o timeout. El test de regresión crea una base PGlite con migraciones anteriores al 29 de diciembre y verifica publicación, lectura y listado público.
- Verificación pendiente sobre Amplify real e iOS/Android: iniciar ronda nueva, entregar dos obras con múltiples figuras, comparar aportes, comprobar resultado y rotación, publicar con título y dedicatoria, aprobar con cada autor si hace falta y abrir el museo desde sesión externa. El encaje guardado de rondas antiguas conserva su comportamiento hasta volver a compartir la fusión automática.
