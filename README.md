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

En **Pintura**, dibuja A y B o carga el ejemplo. Pulsa **Juntar pinturas** para ver la composición. En **Escultura**, genera la pieza, alterna las luces y compara las reproyecciones. Si la superficie pasa las comprobaciones, indica la altura física en milímetros y descarga el STL.

La configuración de Amplify Gen 3 instala con `npm ci`, ejecuta `npm run build` y publica `dist`. Esta versión se ejecuta en el navegador y usa un proyecto en memoria.

## Licencia

[MIT](LICENSE).
