# Encaje de escultura compartido (#20)

Después de revelar, el anfitrión puede seleccionar **Ajustar encaje**,
modificar los desplazamientos de cada aporte, calcular la unión y guardar
el encaje válido para todos. Cancelar recupera el resultado confirmado;
compartir la fusión automática restablece el modo original. La vista local
no exporta ni publica mientras se ajusta. Los demás miembros reciben la
revisión de sala por polling y recalculan la geometría con los mismos
originales sellados y posiciones; los participantes no necesitan editar
sus proyectos ni enviar nuevas entregas.

La migración añade una fila por sala/ronda, versión CAS, listas ordenadas
de 2–4 posiciones y límites de ±40. Solo el anfitrión modifica la ronda
revelada actual; el historial es consultable por miembros pero no editable.
La petición repetida con el mismo contenido no incrementa la versión.
El servidor valida parámetros y permisos, no ejecuta el motor geométrico:
cada cliente debe validar cierre/conectividad antes de mostrar la unión
como exportable. Si el cálculo falla, se conservan los originales. Se
mantienen las instantáneas publicadas previamente, que tienen su propio
consentimiento y artefacto inmutable.

```sh
node --test tests/amplify-sculpt-submissions.test.mjs tests/sculpt-round-composition.test.mjs
```

Los casos de PGlite cubren 2/3/4 participantes, bloqueo antes de revelar,
terceros, host exclusivo, validación de coordenadas y slots, CAS, reintento,
lectura compartida y cambio de ronda sin eliminar el encaje histórico.
Pendiente comprobar interacción de varios navegadores y migración en
Amplify real; el polling no es edición simultánea de un mismo encaje.
