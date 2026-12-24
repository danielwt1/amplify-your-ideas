# Diferenciadores P1 · museo y fabricación

- #91: votos reversibles de una cuenta autenticada por obra y semana UTC
  (lunes a domingo). Sin voto anónimo, sin voto de un autor identificado
  por la misma cuenta. Los invitados históricos no se pueden vincular a
  cuentas posteriores: no es un sistema antifraude completo. En exposición
  se muestran hasta 12 obras con votos de la semana elegida, ordenadas
  por votos, fecha de publicación e ID; se consultan semana actual/anterior
  sin cron. Retirar obra o perder consentimiento la elimina de ambos listados.
  No se publican identidades de votantes.
- #92: historia opcional de hasta 500 caracteres, texto plano; se incluye
  en el digest del artefacto que todos aceptan. La propuesta de una obra
  ya creada no se puede editar. Los clientes antiguos siguen usando
  la misma lógica con historia vacía y los mismos digests.
- #93: exportación local de seis segundos, 720 × 720, con créditos.
  Pintura: acercamiento suave. Escultura: órbita con luz neutra sobre
  la malla pública exacta. Usa formatos que ofrece MediaRecorder; no
  garantiza compatibilidad MP4 ni WebGL. No hay audio ni subida automática.
  Cancela al cambiar de página, ocultar la pestaña o pulsar cancelar.
  Los archivos descargados no se pueden revocar retroactivamente.
- #94: análisis opcional en worker desde Comprobar STL. El centro de masa
  supone densidad uniforme, el casco convexo de puntos a menos de 0,2 mm
  de la cama estima apoyo (no adhesión ni área de contacto real).
  Hasta 147 rayos sobre tres ejes muestrean tramos sólidos; se descartan
  paridades ambiguas, se omite espesores por encima de 250.000 triángulos o al superar 200.000 intersecciones.
  El mínimo muestreado **no garantiza** el mínimo real de pared. El umbral
  orientativo de 0,8 mm no sustituye el perfil de boquilla. No bloquea
  exportaciones por estas advertencias; el laminador y prueba física
  siguen siendo necesarios.

## Pruebas

```sh
node --test tests/amplify-publications.test.mjs tests/gallery-p1.test.mjs tests/print-analysis.test.mjs
npm test
npm run build
npm run dev -- --port 4196
SCULPT_BROWSER=/usr/bin/chromium python scripts/verify-gallery-video.py
```

9 pruebas enfocadas (7 nuevas) cubren cartas de consentimiento, permisos
de cuenta, voto idempotente, solicitudes concurrentes en PGlite, semanas,
retiro, cliente, formato/cancelación y geometría analítica. PGlite ejecuta
todas las migraciones, no acredita el runtime remoto de Amplify.
El script de navegador cubre captura real y cancelación, pendiente de ejecutar
porque el binario Chromium no está en este entorno. La interfaz responsive de
museo, la captura WebGL/Canvas, el análisis worker en navegador y las pruebas
de rendimiento en dispositivos deberán validarse con el despliegue.

## Despliegue

Aplicar la migración 20261222060000 después de las anteriores, usando el
runtime oficial y los comandos de AMPLIFY.md; no reescribir migraciones
aplicadas. En preview probar votación desde una cuenta que no sea autora,
consentimiento de historia por todos los participantes, retirada, listado
actual/anterior y video. La votación no requiere modelo de IA ni un scheduler;
el video se calcula en el cliente. El almacenamiento de votos añade una
fila por cuenta, obra y semana. Moderación y límites de uso a gran escala
siguen pendientes de revisión antes de una apertura pública masiva.

## Museo 3D recorrible

- Vista 3D por defecto: hasta doce obras por sala en orden del filtro público
  (recientes o exposición semanal), pinturas enmarcadas y esculturas sobre bases.
  La miniatura ocupa temporalmente el lugar hasta cargar el artefacto original
  cercano. La geometría se valida en un worker y se muestra a escala uniforme,
  sin recomponer la obra ni modificar sus proporciones.
- Navegación: WASD/flechas para caminar, arrastrar para mirar, clic/tap en una
  obra, botones de obra anterior/siguiente para aproximación y Entrada para
  regresar al inicio. Controles táctiles en pantalla y vista Galería sin WebGL.
- La lista y el museo comparten el mismo listado público y paginación; no se
  solicitan artefactos privados. Se libera el renderer, texturas y worker al salir.
- Publicar: la propuesta no se muestra hasta que todos los autores (incluido el
  anfitrión) consientan. El panel de la sala consulta estado cada cuatro segundos
  mientras esté pendiente; el enlace directo aparece al publicarse. Mis
  publicaciones muestra aprobación pendiente o enlace a la obra pública de la
  sala activa/guardada. Se mantiene la política actual de retiro y consentimiento.

Pruebas de navegador (requiere Vite dev):
```sh
npm run dev -- --port 4196
python scripts/verify-museum-room.py
```
Valida pintura y escultura original con fixtures locales públicos, movimiento,
detalle, vista de lista y dimensiones escritorio/móvil. Prueba complementaria en
Amplify: dos participantes proponen, aprueban desde dos perfiles, el anfitrión
observa el estado sin recargar, abre la obra pública y después Obras recientes.
Comprobar que una propuesta pendiente nunca aparece en el recorrido 3D.
