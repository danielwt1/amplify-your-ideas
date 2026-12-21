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
