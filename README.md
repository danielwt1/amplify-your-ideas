# AWS Amplify Your Ideas

Repositorio de trabajo para el hackathon [AWS Amplify Your Ideas](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas).

| Campo | Estado |
| --- | --- |
| Aplicación y categoría | Shadowverse · Personal Expression |
| Ejecución local y pruebas | Node.js 24, npm y un navegador con WebGL |
| App pública en Amplify | Pendiente |
| Video y artículo en AWS Builder Center | Pendientes |
| Meta interna | 14 de enero de 2027, hora de Bogotá |

## Documentación

- [Especificación funcional y técnica](docs/SPEC.md)
- [Instalación y uso de la skill de Amplify](docs/AMPLIFY.md)
- [Requisitos, checklist y plantillas de entrega](docs/SUBMISSION.md)
- [Estimación y medición de costos](docs/COSTS.md)

## Ejecución local

Con Node.js 24 o posterior:

```bash
npm ci
npm run dev
npm test
npm run build
```

## Probar el taller

- **Pintura**. Dibuja A y B y pulsa **Juntar pinturas** para ver la composición 2D.
- **Escultura**. Abre **Escultor A** o **Escultor B**, añade figuras, selecciónalas y usa los controles de transformación o el pincel de arcilla. Cada taller mantiene sus propias piezas.
- **Juntar esculturas**. Reúne las dos obras, ajusta la separación y descarga un STL cuando el conjunto forme un sólido válido.
- **Intercambiar**. Los talleres guardan borradores 3D en el navegador. También puedes enviar a otro participante el archivo editable descargado e importarlo en su taller A o B. La colaboración de este prototipo es por turnos o archivos.

La configuración de Amplify Gen 3 instala con `npm ci`, ejecuta `npm run build` y publica `dist`.

## Licencia

[MIT](LICENSE).
