# Regresión de fusión de arcilla online (#120)

Reporte del 1 de enero: aportes separados reconocibles (figuras humanas y una taza con asa), pero la obra conjunta contiene grandes bloques rectangulares que no existían como tales en los originales. No se dispone de sus proyectos sellados exactos; se generó un caso similar de figura humana, arcilla deformada mediante Manos y taza con asa.

Causa reproducida: las referencias de superficie de arcilla conservan una banda estrecha de distancias (limitadas a dos celdas, incluyendo padding); el campo usado para unir las obras reutilizaba valores saturados a mucha distancia de la superficie. La unión suave interpretaba esas regiones vacías como cercanas y añadía material dentro de límites rectangulares. No es un problema que se pueda corregir cambiando el material de Three.js.

Corrección: conservar la referencia de cruces cerca de la superficie y reconstruir las distancias exteriores/interiores con la transformada euclidiana ya calculada, con transición progresiva. No se cambia la rejilla serializada ni el render de los originales. Las fusiones integradas con arcilla editada prefieren una costura más estrecha y prueban la anterior solo si es necesario. Se rechaza cualquier encaje integrado si la cantidad de celdas nuevas excede el 12% de la unión de las celdas de los dos campos (umbral conservador de prototipo, no una medición de masa física ni garantía visual). No se aceptan puentes artificiales ni mallas desconectadas. Si no hay encaje válido, se conservan los originales y la opción manual.

Regresión: `tests/online-fusion-clay-regression.test.mjs`. Comprueba que una esquina exterior vacía deje de tener distancia truncada, y que un caso humano + arcilla / taza + asa produzca una unión cerrada sin exceso de material, con STL y aportes intactos. No hay cambios al backend ni migraciones.

Pendiente: repetir la ronda original desde el móvil usando los proyectos sellados y comprobar visualmente que ambos aportes son reconocibles; las pruebas de ocupación no sustituyen la aceptación artística.
