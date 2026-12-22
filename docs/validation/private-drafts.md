# Borradores privados online (#19)

Pintura y Escultura sincronizan el proyecto editable actual (no un render)
del miembro cada vez que el borrador local cambia y hay una conexión
confirmada. Se conserva el guardado local inmediato del taller; la
sincronización utiliza la revisión confirmada y corre fuera de los gestos
en el ciclo de actualización de la sala. No se difunden trazos, capas ni
mallas antes de la entrega: el lobby solo expone si existe un borrador y si
el participante entregó.

## Protocolo y límites

- `draft_get` y `draft_put`: actor derivado de la sesión o la credencial
  de invitado. La consulta y escritura corresponden exclusivamente a la
  ronda actual, en fase de creación y antes de la entrega propia.
- Una fila por miembro/ronda, máximo 2 MB UTF-8. El servidor guarda la
  última versión confirmada. El control optimista de versión rechaza
  sobrescrituras concurrentes; repetir el mismo contenido no incrementa
  la versión. No se conceden operaciones directas sobre las tablas.
- El cliente conserva la versión y el SHA-256 confirmado, y el hash del
  envío pendiente. Si se pierde la respuesta, recupera la versión de
  servidor antes de reintentar.
- En una sesión que recupera un borrador, la versión confirmada solo
  sustituye contenido local si la copia local no tiene cambios pendientes
  y no existe un gesto activo. Si dos dispositivos realizaron cambios
  distintos, se solicita elegir explícitamente, sin sobrescritura
  automática. No se implementa un merge automático de proyectos.
- El taller indica si el borrador está guardando, confirmado, pendiente
  por conexión o en conflicto. Los cambios sin conexión continúan en el
  navegador. Si el almacenamiento del navegador se agota, se conservan
  en memoria mientras la pestaña permanezca abierta y se sigue intentando
  sincronizar. Los borradores superiores al límite se conservan localmente
  cuando haya espacio y se informa que no se pueden enviar.
- La entrega bloquea y elimina el borrador del servidor en la misma
  transacción. La obra entregada continúa en el sistema de aportes sellados.
  La nueva ronda comienza sin borrador.
- Esta arquitectura usa polling de estado y autosincronización periódica,
  no difusión de gestos en tiempo real. Un invitado necesita conservar
  su propia credencial de sesión para recuperar el mismo asiento.

## Evidencia automatizada

```sh
node --test tests/amplify-private-drafts.test.mjs
```

PGlite aplica todas las migraciones. Se cubre Pintura/Escultura con 2 y 4
participantes simulados, permisos de anfitrión/invitado/tercero, privacidad
de proyección, confirmación y reintento, conflicto de versiones, limpieza
tras entrega, nueva ronda, validación de tamaño y reconciliación local
ante pérdida de ACK o edición offline.

## Validación de navegador pendiente del entorno

```sh
SCULPT_URL=http://localhost:5173/ SCULPT_BROWSER=/ruta/a/chromium python scripts/verify-online-drafts.py
```

La prueba de aceptación requiere el stack Amplify local migrado y Chromium
con Playwright. Comprueba dos y cuatro contextos independientes por modo,
edición offline, reconexión, restauración de borrador en ausencia de copia
local, y entrega ciega. No se ejecutó aquí porque no hay ejecutable de
Chromium funcional ni backend Amplify disponible. La validación PGlite no
sustituye esta prueba real.
