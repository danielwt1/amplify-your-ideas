# AWS Agent Toolkit y Amplify

## Preparación

La skill oficial para este proyecto es `aws-amplify` de AWS Agent Toolkit. Instala la última AWS CLI v2 y ejecuta el script desde la raíz para instalar en Codex la versión `v3` del catálogo de AWS.

```bash
sh scripts/install-amplify-skill.sh
```

Reinicia el agente para que detecte la skill en sesiones nuevas. Configura credenciales con acceso a Amplify cuando vayas a crear recursos o desplegar. [Guía de Amplify](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html) · [Referencia de instalación](https://docs.aws.amazon.com/cli/latest/reference/agent-toolkit/add-skill.html)

## Evidencia de instalación y uso

| Evidencia | Registro |
| --- | --- |
| Fecha, agente y versión de AWS CLI | 17 de diciembre de 2026, Codex, AWS CLI 2.44.3 |
| Comando y resultado de instalación | AWS Agent Toolkit confirmó `Installed aws-amplify (v3) to Codex`. SHA-256 del SKILL.md instalado: `14ff3d0279a0b3cd783ef6f13881cd97fbfe05a9ff7fe2bf0679a6974cfff551` |
| Tarea real de construcción realizada con la skill | Preparar el frontend Vite de Shadowverse con la configuración de compilación de Amplify Gen 3. |
| Prompt, extracto del trabajo y commit o diff resultante | Solicitud: implementar las primeras issues e integrar la skill oficial. Tras consultar las referencias instaladas, `aws amplifygen3 local init --app shadowverse` devolvió `ok: true`, `type: frontend-only` y generó `amplify.jsonc`. El prototipo pasa `npm run build` y deja los archivos en `dist`. [Diff del prototipo](https://github.com/danielwt1/amplify-your-ideas/pull/11/files) |
| URL pública verificada y commit desplegado | Pendiente |

Guarda registros o capturas con credenciales, identificadores sensibles y datos privados ocultos. Registra cómo la skill participó en la construcción de la app.

## Despliegue

Cuando exista una aplicación, sigue la documentación oficial para configurar y desplegar el frontend en AWS Amplify dentro del nivel gratuito aplicable. Versiona `amplify.jsonc` si lo genera el flujo de Amplify utilizado. Asocia la URL de entrega al commit que se desplegó. Verifica en una sesión limpia que el flujo principal se pueda usar en móvil y que el jurado pueda acceder durante toda la evaluación.

## Incremento multiplayer — 21 de diciembre de 2026

La instalación oficial de la skill y la configuración frontend quedaron registradas arriba. Para este incremento se consultaron las guías oficiales de [backend](https://docs.aws.amazon.com/amplify/latest/userguide/backend-add-remove.html), [autenticación](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-password.html) y [RPC](https://docs.aws.amazon.com/amplify/latest/userguide/backend-data-api-rpc.html). En el ejecutor actual no están disponibles AWS CLI, Docker/Finch ni credenciales AWS verificadas; no se repitió la instalación ni se crearon recursos cloud.

Se preparó el bloque backend/auth de `amplify.jsonc`, una migración SQL de lobby y el puerto cliente con `@aws-amplifygen3/backend-client-js` (versión fijada en package-lock). El taller y el menú siguen funcionando localmente; el SDK todavía no está conectado a sus botones. No desplegar a producción hasta validar permisos y pruebas e2e.

### Validación local en el equipo (21 de diciembre de 2026)

Con Node.js 26.13.0, npm 12.2.2 y Docker Engine 29.9.3 en WSL, se usó una instalación temporal de AWS CLI 2.44.5 para conservar la CLI del sistema (2.34.26). AWS Agent Toolkit confirmó `Installed aws-amplify (v3) to Codex`. Con las instrucciones de la skill se arrancó el backend oficial (imagen 1.2.1), se aplicaron y listaron las migraciones, y se verificaron los permisos mediante el SDK oficial.

Desde la raíz, con una AWS CLI compatible con Gen 3 y Docker/Finch:

```bash
aws --version
sh scripts/install-amplify-skill.sh
npm ci
npm test
npm run build
aws amplifygen3 local run
```

El arranque aplica las migraciones pendientes. En otra terminal:

```bash
aws amplifygen3 local migration list
aws amplifygen3 local db lint --schema public,shadowverse_private --level performance
node scripts/verify-amplify-lobby.mjs
```

Las dos migraciones quedaron aplicadas, sin cambios de checksum ni pendientes. El lint detectó una clave foránea sin índice en `members.actor_id`. La migración `20261221173725_index_members_actor.sql` la indexa para la eliminación en cascada de cuentas y preserva el historial aplicado. El lint final conserva dos avisos `no_api_grant`, esperados para las tablas privadas.

La suite pasó 129 pruebas individuales con `node --test --test-isolation=none tests/*.test.mjs`. `npm test` pasó los 31 archivos y `npm run build` generó `dist` con el aviso de Vite por el tamaño del chunk del visor 3D.

`scripts/verify-match-flow.py` pasó en Chromium con anchos de 1440, 390 y 320 píxeles. Verificó la configuración local, la preparación del lobby, la entrada mediante enlace, la persistencia de borradores y el retorno al taller.

La verificación crea tres cuentas desechables por ejecución en el backend local. Usa sesiones independientes para comprobar registro, inicio y cierre de sesión, acceso anónimo denegado, aislamiento de salas, carrera por la última plaza, recuperación de membresía, rotación de invitaciones y arranque exclusivo del anfitrión. Las cuentas quedan en la base local. Se verificó la API de lobby y el arranque de Vite. Los botones del menú y los editores todavía carecen de integración con las salas.

Para conectar el cliente, pasar al constructor SDK únicamente los valores públicos `AMPLIFY_BACKEND_URL` y `AMPLIFY_BACKEND_PUBLISHABLE_KEY` que el servicio entrega al build. Vite debe exponer exclusivamente esas dos variables. El SDK se ocupa de la sesión del usuario.

### Preparación de preview

La sesión del perfil `default` en `us-east-1` expiró. STS y el inventario Gen 3 requieren renovar el acceso. Queda pendiente confirmar la aplicación existente, los disparadores de despliegue y el plan real de la cuenta.

```bash
aws login --profile default
aws amplifygen3 app list --profile default --region us-east-1
aws amplifygen3 app get --app shadowverse --profile default --region us-east-1
```

Si el inventario no muestra Shadowverse, confirmar la región de creación y la cuenta antes de aprovisionar. Si la app aparece, comprobar el repositorio y la rama de producción, y consultar `env get --env preview`, `branch list --env preview` y `migration list --env preview` sobre esa app. Revisar el plan y el cupo en la consola con los supuestos de [COSTS.md](COSTS.md). Una app vinculada a Git puede requerir su flujo de PR preview. El commit de validación usa `[skip amplify]` para evitar el despliegue automático de Gen 3 mientras se verifica la cuenta. [Previews de PR](https://docs.aws.amazon.com/amplify/latest/userguide/pr-previews.html) · [Omitir despliegues automáticos](https://docs.aws.amazon.com/amplify/latest/userguide/continuous-deployment.html#skip-a-deployment).

Con la app y el entorno verificados, desplegar explícitamente a `preview` según la conexión Git de la app. Para un despliegue por CLI desde un checkout limpio, usar `aws amplifygen3 deploy --env preview --profile default --region us-east-1`. Registrar commit, URL devuelta y migraciones aplicadas. Validar el taller y la API con sesiones independientes. Durante esta revisión se ejecutó únicamente el stack local.

### Salas públicas y privadas

El flujo de Vite de la skill inyecta los dos valores públicos de Gen 3 en `vite.config.ts`. Con el backend oficial local se aplicaron tres migraciones. La prueba del SDK verificó el aislamiento de las salas privadas, el listado autenticado y dos ingresos simultáneos por el último cupo. La prueba de Chromium validó las dos modalidades con sesiones independientes en escritorio y móvil. [Arquitectura y comandos](ROOMS-ARCHITECTURE.md#salas-públicas-y-privadas-en-el-menú).

## Cierre de ronda y publicación de escultura (29 de diciembre)

La migración `20261229090000_shadowverse_sculpt_autopublication.sql` añade dos RPC:
- `shadowverse_sculpt_submit_public`: autorización opcional, explícita y vinculada a la entrega sellada. Un reintento no cambia esta decisión.
- `shadowverse_publication_finalize`: el anfitrión confirma la malla final validada y un título automático. Si todos autorizaron, se vuelve pública en la misma transacción; los restantes deben aprobar la propuesta exacta. La publicación es idempotente y se puede retirar. No publica borradores ni originales.

La migración habilita la aprobación anticipada, pero a partir del arreglo de compatibilidad ya no es obligatoria para servir el frontend actualizado. Sin ella, cada autor aprueba explícitamente la propuesta final. Confirmar con `aws amplifygen3 local migration list` localmente y el listado de migraciones del entorno de preview al desplegar. Probar desde dos navegadores independientes: elegir apodos, autorizar al entregar, fusionar, comparar, finalizar y abrir la obra en Obras recientes; votar con una tercera cuenta. Repetir con un autor que no autorizó y comprobar que no se hace pública hasta su aprobación. La opción de personalizar título, historia y presentación conserva el flujo de consentimiento exacto.

### Corrección de publicación del museo

La migración opcional `20261229100000_shadowverse_publication_reliability.sql` ya forma parte del historial versionado; la compatibilidad del frontend permite publicar sin aplicarla. No se debe modificar el historial de migraciones ya aplicadas. Optimiza la validación binaria de mallas sin reducir los controles de límites, y agrega publicación personalizada y recuperación de propuestas pendientes por el anfitrión. Al entregar, seleccionar «Entregar para el museo» autoriza explícitamente la exposición de la obra y del apodo. «Entregar en privado» no concede autorización. La dedicatoria sigue requiriendo revisión de los demás autores. Probar el listado de Obras recientes sin sesión tras publicar; para incidencias reportar el código de error mostrado junto al mensaje, sin compartir credenciales.

**Despliegue sin migraciones nuevas:** en el entorno donde se quiera conservar el esquema existente, comprobar que el despliegue elegido solo actualiza el frontend y no ejecuta las migraciones SQL pendientes del historial. Este PR no crea ni modifica migraciones. La prueba PGlite del esquema anterior a 29/12 confirma publicación con consentimiento de todos los autores, pero no sustituye la comprobación en el entorno real de Amplify.


## Estado de entrega (1 de enero de 2027)

La [preview pública](https://preview-brky--shadowverse.amplify.app/#menu) abrió el menú de Escultura. Fue posible abrir una obra de la galería pública sin iniciar sesión; el museo 3D cayó a la galería alternativa en el navegador remoto. No se verificó todavía el commit desplegado, el plan de la cuenta, una publicación nueva ni el rendimiento GPU real. Registrar esos datos con el protocolo de [release](RELEASE-CHECKLIST.md). Los cambios de esta etapa no requieren migraciones nuevas; el despliegue frontend queda a cargo del propietario.
