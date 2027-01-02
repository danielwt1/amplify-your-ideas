# Revisión de UX: edición de caras y dirección
Base main: 6420ff0155d90c8cb59ffeb08de19f2c6a7c4979 (PR #137).

## Problemas observados en el código
- El arrastre vertical se convertía en pasos aunque el eje local fuese horizontal, diagonal o perpendicular a pantalla. Un arrastre iniciado donde no había selección previa podía modificar material al soltar.
- Extraer/Hundir no desplazaba la guía durante el gesto; normal dominante y ejes no tenían señal visible. El giro Y del motor no seguía el mismo signo de rotación que el visor.
- Los controles del panel tenían nombres genéricos y, en móvil, obligaban a volver al panel inferior para elegir operaciones.

## Interacción
1. Editar caras → tocar una cara o seleccionar vecinas (Mayús/selección múltiple). No modifica material.
2. Seleccionar Extraer (predeterminada), Mover, Estirar, Tamaño o Girar. Flechas y eje/anillo en el visor indican la acción; auto usa eje dominante de la normal local, X/Y/Z son locales. En Extrusión cada cara usa su normal dominante, no toda una región en una sola dirección. Para varias normales se muestran hasta 12 flechas representativas.
3. Tocar +/− para aplicar el paso configurado o arrastrar los mandos de 48 px siguiendo la proyección. Para cámara alineada, borde del visor, rotación, escala y estirado se usa fila horizontal de signos explícitos. Cuando el eje apunta a cámara se indica hacia ti/fondo. El cambio de operación no cambia el volumen.
4. La guía de origen permanece; una previsualización alámbrica indica la transformación aproximada (no es un remallado exacto). Se confirma una única edición al soltar. Cancelar, perder captura o cambiar de herramienta revierte la guía. El arrastre fuera de los mandos no edita la región.
5. Después del remallado se limpia la selección antigua porque las caras cambian de IDs. Se conserva undo/STL y no se modifica el backend.

## Evidencia y limitaciones
- Build correcto; suite Node 286/286 (281 previas + 5 nuevas de dirección, proyección, límites, tamaños táctiles, glosas y pasos). Tests de deformación y conectividad existentes siguen pasando.
- Pruebas puras de layout 1000×600 y 390×440: los controles de 48 px permanecen dentro del visor y separados aun con vista axial o esquina. Son cálculos, no mediciones WebGL.
- El script actualizado `SCULPT_BROWSER=/usr/bin/chromium python scripts/verify-region-tools.py` valida la selección, direcciones, blancos táctiles, previsualización sin guardado hasta soltar, undo y montaje. Intento de ejecución: Chromium está instalado solo como wrapper; falta /usr/lib/chromium/chromium. No hay captura ni medida real del área útil, ni pruebas reales de Safari/iOS.
- QA pendiente con escritorio 1440×980 y móvil 390×844, inmersivo y sala online: tocar caras sin edición; probar vista frontal, lateral y oblicua; probar eje hacia cámara; arrastrar y cancelar; probar extraer/hundir, mover, estirar, tamaño y girar; deshacer y verificar STL. Confirmar legibilidad y ausencia de solapamiento de mandos. En móvil la barra rápida añade 54 px (102 px con ejes); altura objetivo de visor 240–506 px según pantalla, no medición real. Se usa previsualización de guía solamente, no se afirma fluidez medida en móviles.
