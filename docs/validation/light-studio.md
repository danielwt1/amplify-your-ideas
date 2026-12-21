# Estudio de iluminación · #45

La revelación ofrece «Iluminación y sombras» solo con una malla conectada
y validada. Se abre una escena Three.js independiente, con dos luces
direccionales conmutables, azimut (0–360°), elevación (15–85°) e intensidad
relativa (0–5). El artista puede orbitar o encuadrar una vista de sombra,
elegir suelo/pared y alternar material neutro o mapa de aportes si existe.
La obra se copia a la escena de presentación y se normaliza exclusivamente
para visualización. No se escribe en el volumen editable ni en el STL.

Las luces y presentación se guardan en localStorage
`shadowverse-lighting-v1`, con validación y recuperación de configuración
inválida. No comparten el borrador de geometría. Cerrar el panel libera
el contexto, la geometría y mapas de sombra para evitar acumular WebGL.
Cambiar la unión cierra la presentación anterior.

## Reproducción

`npm run build`, `npm test`, `npm run preview -- --host 127.0.0.1 --port 4196`.
Con Chromium/Playwright:
`SCULPT_BROWSER=/ruta/chromium python scripts/verify-light-studio.py`.

La prueba crea un cilindro y un cono reales desde el taller, genera unión,
descarga STL, modifica dirección, enciende una segunda luz, activa mapa
de aportes y cambia receptor. Verifica diferencias de imagen, restauración
de ajustes después de recargar y SHA-256 idéntico del STL antes/después.
Se ejecuta con viewport de 1440×980 y 390×844 y WebGL por software.

## Límites

Dos mapas de sombra de 1024×1024, sombras PCF aproximadas, escena
normalizada y luz direccional sin unidades fotométricas, ángulo elevado
acotado para evitar sombras extremadamente largas. La iluminación no
predice la intensidad ni la penumbra de una lámpara física real; una luz
detrás de la pared no proyecta sombra frontal sobre esa pared. No se
incluye calibración de lámpara/impresora, reconstrucción de siluetas ni
render artístico en vídeo. No se ha medido el rendimiento en GPU móvil
real. No hay backend ni publicación remota.
