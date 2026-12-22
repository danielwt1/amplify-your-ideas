# Encaje manual de 2 a 4 aportes (#20)

Tras la revelación, **Ajustar encaje** permite trasladar cada grupo sellado
en X/Y/Z. El montaje usa posiciones relativas intactas; se previsualiza sin
presentarlo como fusión. El botón **Fusionar encaje** ejecuta el trabajo en
el worker. El campo continuo de cada original se muestrea directamente
en un espacio común: mínimo de N campos, sin remallar pares intermedios,
sin transiciones inventadas ni cambios de escala. Las aristas se refinan
sobre el campo original. Si las piezas quedan separadas, el resultado
indica qué grupos no están conectados al de A (o advierte fragmentos
internos). Un aporte totalmente oculto tampoco es aceptable.

El STL utiliza exclusivamente el resultado cerrado validado; si se modifica
una posición se invalida la exportación anterior. Restablecer recupera
el encaje inicial; volver a automático recupera el resultado determinista.
El encaje manual es una variante **local**: no modifica la ronda sellada
ni se propaga a los demás participantes. La variante se puede proponer
para publicación con consentimiento sobre la instantánea exacta, en lugar
de cambiar la obra compartida sin autorización.

Pruebas: `node --test tests/sculpt-round-composition.test.mjs`. Casos N=2,3,4,
orden determinista, preservación de originales, límites y rechazo de
encajes inválidos. No sustituye una aceptación en navegador real o impresión.
