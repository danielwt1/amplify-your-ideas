# Validación del taller artístico

18 de diciembre de 2026. Rama `feat/canvas-first-studio`, basada en main `fe8b577` (PR #22). Aplicación de [STUDIO-DESIGN.md](../STUDIO-DESIGN.md) para #16.

| Ventana (px CSS) | Lado del papel | Inicio vertical | Observación |
| --- | ---: | ---: | --- |
| 1440 × 980 | 664 | 155 | Ambos aportes visibles. Enfoque A de 825 px. |
| 1366 × 768 | 627 | 155 | Ambos aportes visibles, desplazamiento vertical corto. |
| 390 × 844 | 366 | 131 | Papel antes de herramientas. |
| 320 × 568 | 296 | 137 | Un aporte, sin desbordamiento horizontal. |
| 844 × 390 | 260 | 142 | Un aporte, tira lateral y desplazamiento vertical corto. |

Mediciones en Chromium con borrador vacío. Los objetivos de 1440 y 390 se cumplen. Los ajustes de color y grosor permanecen junto al papel; el selector nativo de color se conserva. Las figuras se abren desde un grupo contextual, con teclado, Escape y cierre al elegir o pulsar fuera. B/E/G/I seleccionan pincel, borrador, bote y cuentagotas.

Pruebas de navegador realizadas:

- Comparación/enfoque, cierre del menú sin pintar, cuatro esquinas y cambio de modo en las cinco resoluciones.
- Pintar figuras sólidas, muestrear color, rellenar región, deshacer/rehacer, cambiar autor, mezclar, recargar y editar.
- Originales y resultado en las galerías de pintura y escultura, relieve interactivo y descarga STL en escritorio y móvil.
- Añadir y unir primitivas, tallar, añadir arcilla, navegar y acercar sin alterar la geometría, editar la unión y recuperar el borrador.
- Recorrido táctil en Chromium a 390 y 320 px. Se mantiene el comportamiento previo de la cámara y los trazos.

Las 17 pruebas de dominio pasaron y la compilación de producción fue exitosa. Vite mantiene su aviso de tamaño del chunk del visor Three.js.

Pendiente de validar con usuarios: descubrimiento de herramientas mediante tooltip nativo, controles en dispositivos físicos y flujo de sala. La barra de color vive en ajustes y no se duplica en la tira de iconos. La escultura conserva el inspector lateral en escritorio e inferior en móvil. No se introducen salas ni sincronización remota. La impresión física sigue pendiente.
