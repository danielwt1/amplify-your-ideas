# Escultura como único modo visible (28/12/2026)

- Menú → Taller libre de escultura abre directamente `#taller/escultura`.
  `#modalidades` (enlace histórico) abre el mismo taller.
- Nueva partida solo pide participantes (2–4) y privacidad, conserva la
  configuración de ronda. El normalizador fuerza Escultura aun con una
  configuración de Pintura persistida de una versión anterior.
- Continuar recupera Escultura, sin presentar Pintura como opción.
- Descubrimiento de salas públicas filtra por Escultura. Las sesiones online
  ya existentes y las invitaciones privadas siguen siendo compatibles.
- El editor de Pintura permanece recuperable mediante su enlace directo;
  no se borran datos ni obras del museo, ni se requiere migración.
- No hay cambios de geometría, cámara, iluminación ni exportación.

Se actualizan los guiones de navegador del menú, lobby y borradores online.
Pruebas Node verifican alias, presencia de editor histórico, ausencia de
selector, normalización de configuración antigua y filtro público.
`npm run build` compila correctamente. La validación visual del nuevo menú
en escritorio y móvil está pendiente: el ejecutor no tiene binario Chromium.
