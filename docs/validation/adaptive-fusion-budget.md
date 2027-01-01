# Presupuesto adaptativo de costura integrada (#120)

La fusión integrada automática limita el material generado al **0,9% de la unión de las celdas ocupadas de los aportes alineados** (no de la suma, que cuenta dos veces las zonas compartidas). El campo de distancia utiliza la misma resolución que el motor y conserva el mínimo duro de ambos aportes en toda posición ocupada. No se recortan celdas arbitrariamente: para cada posición exterior se calcula el ancho de transición a partir del cual el mínimo suave pasa a ser negativo. El orden de esos umbrales permite elegir un ancho continuo compatible con el presupuesto, con un margen numérico. Se verifica de nuevo el límite después de evaluar el campo.

Se conservan los requisitos de solapamiento real y conectividad. Si ningún encaje cumple todos los criterios, la aplicación conserva los originales y permite el ajuste manual; no se aumenta el presupuesto ni se inventan puentes. En rondas de 3–4 autores, se reparte el 0,9% entre las operaciones de fusión por pares y se registran sus ratios. Los ratios por etapa no miden el volumen físico final (hay remuestreo entre etapas).

## Regresión reproducible

Caso sintético parecido al reporte móvil: figura humana + arcilla editada y taza con asa (no se dispone de los proyectos originales).

- Antes de corregir las distancias: material generado / suma de ocupaciones = 48,25%.
- Corrección anterior: 1.207 celdas nuevas / 28.784 celdas de aportes = 4,19%.
- Costura adaptativa: 222 celdas nuevas / 28.784 celdas de aportes = 0,771%; respecto a la unión sin contar solapamientos dos veces = **0,877%**.
- Se conservan las celdas ocupadas de los campos de origen; resultado conectado y exportable a STL en la prueba.
- Pruebas adicionales comprueban el umbral matemático, empates de activación, presupuesto y rondas de 2–4 autores.

No se modifica la infraestructura Amplify ni el esquema de datos. El límite es una métrica discreta del motor, no una garantía de conservación exacta del 99% de masa, de identidad visual ni de impresión física. Falta repetir el caso original en un móvil y comprobar el acabado y la respuesta de la interfaz.
