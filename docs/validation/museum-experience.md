# Museo: experiencia ampliada (#109)

## Comportamiento

- Galería de luz, Sala de sombras, Pabellón de arcilla y Salón de honor.
  Distintos acabados, luminarias y arquitectura interior. En automático,
  las exposiciones semanales abren el Salón de honor; la colección, el
  Pabellón. Las obras conservan su geometría y los píxeles originales.
- El ranking reproduce el orden de la exposición semanal del backend,
  incluyendo el desempate existente. Se destacan las tres primeras posiciones;
  no se inventan obras ni votos.
- Mi colección: obras públicas de una cuenta en distintas salas mediante
  cursor (12 por página). Invitados: obras públicas de su propia sala actual
  (hasta 50, límite de la consulta existente). El estado de propuestas sigue
  en Mis publicaciones. No se vinculan autores por nombre ni se migran obras
  históricas de invitado al iniciar sesión.
- En el detalle público de una escultura WebGL, el visitante puede seleccionar
  luz original, cálida, fría o lateral, ajustar ángulo e intensidad y restaurar.
  No se guarda sobre la obra ni altera los bytes aprobados, videos o STL.
  La vista raster conserva el giro existente sin controles de luz WebGL.
- Visitar en grupo es voluntario, para participantes de una misma partida.
  Solo en exposiciones públicas con idéntico orden de IDs (no la colección
  personal). Posiciones y orientación viajan por RPC, nunca el historial de
  movimiento ni proyectos; se muestran avatares por asiento A–D. Poll de
  1,2 s más latencia real, interpolación visual breve, expiración a los 8 s.
  No equivale a WebSocket ni a seguimiento por fotograma. No se consulta en
  pestaña oculta, al salir se borra la posición si la red responde. Las
  filas vencidas no se muestran y se sobrescriben por miembro, o borran en
  cascada con la membresía. Dos pestañas del mismo miembro comparten posición.

## Validación local

```sh
npm run build
npm test
node --test tests/amplify-publications.test.mjs tests/museum-room.test.mjs tests/museum-refresh.test.mjs
```

Prueba PGlite de las migraciones y restricciones de cuenta/partida,
paginación, retirada, exclusión de propuestas, expiración y salida de
presencia, y validación de respuestas. No certifica el servicio remoto.
Las pruebas DOM no renderizan WebGL.

## Aceptación con despliegue (pendiente #100)

1. Desplegar frontend y las dos migraciones en Amplify. Publicar al menos
   una pintura y una escultura con consentimiento de todos.
2. En escritorio y móvil, recorrer los cuatro ambientes; cargar una obra
   próxima, abrir detalle y volver. Comprobar que las pinturas y esculturas
   retienen proporciones y color y comprobar navegación y colisiones.
3. Votar con una cuenta ajena a los autores; seleccionar semana actual y
   anterior. Validar ranking, ausencia de inventados y estados vacíos.
4. Publicar en dos salas como la misma cuenta, abrir Mi colección, verificar
   las dos, retirar una y actualizar. Como invitado, comprobar que no aparecen
   pendientes ni obras ajenas al ámbito.
5. En detalle de escultura cambiar temperatura, intensidad y dirección.
   Restablecer y volver a entrar; la iluminación aprobada debe recuperarse.
6. Dos sesiones de la misma partida: entrar en el museo reciente, seleccionar
   la misma página y pulsar Visitar en grupo en ambas. Caminar y observar el
   avatar del otro; salir en una, comprobar desaparición. Interrumpir la red
   y verificar expiración/reconexión; cambiar exposición y probar aislamiento.
   Una partida distinta no debe ver a los participantes.
7. Comprobar este flujo con WebGL real y móvil. El ejecutor actual no tiene
   navegador Chromium disponible; no se declara aceptación visual completa.
