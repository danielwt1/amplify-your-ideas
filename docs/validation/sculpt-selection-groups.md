# Selección y agrupación visible en el taller

Avance para #28 y #34. Seleccionar (V) permite elegir piezas sin alterar la arcilla ni mover la cámara con el botón izquierdo. Varias permite sumar/quitar piezas o grupos con toques sucesivos; en escritorio Mayús/Ctrl/Cmd también alternan selección. Todas (Ctrl/Cmd+A) selecciona solo el taller activo; Esc o el botón de limpiar deseleccionan.

Agrupar (Ctrl/Cmd+G) conserva ids, material y pose de cada pieza; Desagrupar (Ctrl/Cmd+Mayús+G) elimina el vínculo sin cambiar la geometría. Cada grupo se selecciona desde cualquiera de sus miembros. El gizmo transforma el conjunto; la escala de conjunto es uniforme para evitar cizalla. Mover también admite coordenadas del centro del conjunto. Un pincel edita una sola superficie; al volver a seleccionar o transformar se recupera su grupo. Copiar y duplicar crean datos independientes y nuevos ids de grupo; las copias múltiples se ubican al costado de la escena usando límites transformados (la copia individual conserva el desplazamiento anterior).

Las herramientas aparecen junto al visor, con contador y cajas de selección no exportables. En móvil el visor pasa antes de la barra, para que las herramientas nuevas no empujen la obra por debajo del primer desplazamiento. En Chromium 390×844 el visor mide 366×380 px y empieza aproximadamente en y=247; escritorio 1440×980, visor 1156×720 px aproximadamente. Se conserva la lista de piezas en el inspector.

## Verificación

```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4196
# segunda terminal
python scripts/verify-sculpt-workshop.py --suite groups
python scripts/verify-sculpt-workshop.py --suite advanced
python scripts/verify-sculpt-workshop.py --suite quick
python scripts/verify-sculpt-workshop.py --suite mobile
```

53 pruebas de dominio. Las suites de grupos en escritorio y móvil verifican selección por raycast con clic/toque, selección múltiple, conteo, agrupación no destructiva, recolocación por centro, duplicación separada, independencia, deshacer/rehacer, desagrupar y persistencia. Las suites advanced, quick y mobile verifican regresiones de pinceles, cortes, cámara y menú de herramientas. No se implementa jerarquía anidada, selección de área 3D, permisos de sesión remota ni validación del jarrón completo; #28 y #34 siguen abiertas.
