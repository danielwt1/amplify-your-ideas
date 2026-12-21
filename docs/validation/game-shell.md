# Menú de juego — validación

Base: PR #69 (feat/immersive-studio). Fase local de #44, seguimiento #71.

- `npm test`: 104 pruebas, 104 aprobadas (incluidas las dos rutas nuevas).
- `npm run build`: TypeScript y Vite; aviso preexistente del tamaño del chunk Three.js.
- `SCULPT_BROWSER=/ruta/chromium SCULPT_URL=http://127.0.0.1:4196/ python scripts/verify-game-shell.py`: Chromium con WebGL SwiftShader. Entrar desde menú, dibujar, volver y continuar conservando borrador exacto; añadir cilindro, volver y continuar conservando borrador exacto; ajustes tras recarga; Escape; navegación táctil y sin overflow horizontal en 390×844 y 320×568. Sin excepciones de página.
- Área útil del lienzo tras entrar desde menú: 745×745 CSS px a 1440×900; 366×366 a 390×844; 296×296 a 320×568. El menú no añade filas en el lienzo.
- Se detectó y corrigió el intervalo en que la interfaz 3D era visible antes de enlazar eventos: queda temporalmente inerte durante la carga.
- No se cambió el motor, la geometría, los formatos de borrador ni la composición. El fondo es una imagen original WebP (147 KiB), no una escena WebGL.
- Dispositivos físicos, contraste exhaustivo dentro de cada editor, HUD final, animación de revelación y colaboración real siguen pendientes.
