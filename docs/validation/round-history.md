# Rondas online persistentes (#21)

## Contrato

Una sala online conserva sus participantes cuando el anfitrión inicia una
nueva ronda después de la revelación. No requiere otra invitación, no permite
nuevos jugadores después de cerrar el cupo, y mantiene cada aporte sellado
por `(room_id, round, actor_id)`. La ronda actual empieza vacía, con un
borrador local independiente por sala, ronda y participante. Los originales
de rondas anteriores se pueden volver a consultar únicamente como miembro de
la sala. No se revela ningún original de la ronda actual antes de que todos
hayan entregado. El límite es diez rondas por sala.

El servidor verifica la identidad y bloquea la fila antes de avanzar. Repetir
la petición de avance de una ronda anterior inmediata devuelve el estado
corriente sin incrementarlo otra vez. Los envíos tardíos no se aplican a una
ronda diferente. Las operaciones de pintura de la versión anterior del
cliente permanecen restringidas a la ronda 1.

En la pantalla de revelación, **Nueva ronda** aparece únicamente al anfitrión
y **Elegir ronda** permite volver al historial. Durante la creación,
**Rondas anteriores** sale del taller y abre el último resultado; elegir
**Ronda actual** permite retomar el borrador correspondiente.

## Pruebas automatizadas

```sh
node --test tests/amplify-round-history.test.mjs
```

Se aplican las migraciones SQL reales en PGlite, con roles de usuario
autenticado e invitado, simulando la identidad que Amplify proporcionará.

- Pinturas y esculturas para 2, 3 y 4 artistas: originales exactos por ronda,
  sellado idempotente, permiso por miembro, no revelación prematura, nueva
  ronda con todas las entregas reiniciadas y acceso al historial.
- Migración de aportes que existían previamente en una sala de pintura.
- Avance autorizado exclusivamente al anfitrión, reintento idempotente,
  rechazo de envíos de una ronda anterior y límite de diez rondas.
- Anfitrión autenticado con invitado: cupo real sellado al empezar.
- Cliente: parámetros con ronda explícita y rechazo de respuestas corruptas
  (historial incompleto o aportes desordenados).

## Pendiente de aceptación

La prueba de base de datos local no sustituye una sesión real en el entorno
Amplify con varios navegadores/dispositivos. Los borradores de trabajo todavía
son locales, las entregas son selladas y la actualización de estado usa
polling; el transporte de borradores privados en tiempo real es otro alcance.
El resultado histórico se recompone de los originales sellados, no se
almacena como una malla/mezcla versionada cada vez que se consulta. Una
actualización del algoritmo de composición podría cambiar esa representación.
No se garantiza persistencia del resultado si se elimina una cuenta/miembro.
