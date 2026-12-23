# Revisión de implementación pendiente

Fecha: 22 de diciembre de 2026. Alcance: issues abiertas, no despliegue ni compra de recursos.

## Cambios

- #42: presentación pública Estudio, Contraste o Galería. La configuración inmutable forma parte del digest que aprueban los participantes. El PNG/SV1M conserva exactamente los píxeles o geometría originales; solo cambian el marco, iluminación o material de exhibición. La miniatura, vista interactiva y video usan el mismo preset; la proyección raster de respaldo aproxima la iluminación WebGL. Los enlaces históricos sin preset conservan el estilo Estudio y el digest anterior. No se exponen originales editables.
- #66/#63: captura de inclinación X/Y de lápices compatibles con Pointer Events; lápiz, carbón, pastel, tinta y marcador cambian su huella según el ángulo. Interpolación entre muestras, reflejo de la orientación con simetría, persistencia y validación de ambos ejes. Ratón y borradores antiguos mantienen la huella anterior. No se declara soporte comprobado para un dispositivo físico particular.
- #31: ya existían extracción por caché y agrupación de remallado por requestAnimationFrame, y worker para las manos. Se añade medición optativa de remallado y latencia agregada desde el primer cambio de pincel hasta enviar el render, sin telemetría, junto con un recorrido de diez segundos por esfera y unión.

## Comprobado

```sh
npm test
npm run build
python -m py_compile scripts/benchmark-sculpt-browser.py
```

205 pruebas aprobadas, ninguna fallida. Incluye roles/consentimiento y migraciones en PGlite, persistencia de inclinación, operaciones de arcilla, composición, resoluciones nativas y formatos. Compilación TypeScript y Vite aprobadas. El servidor PostgreSQL local emulado no acredita el entorno Amplify desplegado.

## Validación restante por issue

| Issue | Implementación / acción restante |
|---|---|
| #5 | STL y laminado ya realizados; impresión física y fotos. |
| #18–21 | Salas, borradores privados, encaje multiusuario y rondas implementados; ejecutar flujo real de 2/3/4 sesiones independientes sobre Amplify, reconexión y exportación. |
| #31 | Modelo, expansión, caché regional y agrupación implementados; obtener métricas p50/p95 y FPS reales, optimizar si son insuficientes. |
| #33 | Simetría local, guía de huella transformada, cámara ortográfica/perspectiva, vista y snap persistidos; probar ratón, trackpad y táctil en hardware. |
| #35 | Taller completo implementado; depende del cierre de #5, #20, #31 y #33 y recorrido con usuario. |
| #42–43 | Publicación consentida con configuración y museo implementados; comprobar acceso público, revocación y vistas con Amplify real. |
| #63/#66 | Herramientas funcionales implementadas; validar hardware físico, lápiz y latencia. |
| #93 | Video implementado; verificar decodificación/descarga del video en navegador compatible. |

## Cómo verificar

Primero aplicar las migraciones pendientes en orden, incluyendo `20261222070000_shadowverse_presentation.sql`, usando el flujo del proyecto en [AMPLIFY.md](../AMPLIFY.md). No se ejecutó despliegue en AWS.

Para pruebas locales iniciar `npm run dev -- --port 4196` en otra terminal. Con Python Playwright, Pillow y un binario Chromium instalado:

```sh
python scripts/benchmark-sculpt-browser.py
python scripts/verify-sculpt-precision.py
python scripts/verify-paint-native.py
python scripts/verify-gallery-video.py
```

El benchmark informa tiempo de remallado, latencia CPU hasta envío a WebGL (no tiempo hasta píxel visible), intervalos rAF, FPS estimados durante el gesto, heap JS antes/después si el navegador lo expone, plataforma y versión. Una prueba real debe anotar CPU/GPU y memoria del equipo. No mide memoria GPU ni garantiza 30 FPS. El intento de lanzarlo en el ejecutor falló antes de crear una página porque `/usr/lib/chromium/chromium` no existe. No se inventan mediciones, capturas o resultados físicos.
