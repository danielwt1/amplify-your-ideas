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
| URL pública verificada y commit desplegado | [Preview de Shadowverse](https://preview-brky--shadowverse.amplify.app/), `2e70bbe3e4a85222692943390599acd634287558` |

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

### Preview desplegado el 21 de diciembre de 2026

Se renovó el acceso con el perfil `defaulf`. El inventario de las nueve regiones de Gen 3 no encontró una app existente. Se desplegó `2e70bbe3e4a85222692943390599acd634287558` por CLI en `us-east-1`, entorno `preview`, rama de backend `source-upload`. Se conservaron el plan de la cuenta y el despliegue manual. [Preview](https://preview-brky--shadowverse.amplify.app/) · [Despliegue `hk0v156u12`](https://us-east-1.console.aws.amazon.com/amplifygen3/apps/shadowverse/deployments/preview/hk0v156u12).

El sitio y `/health` respondieron HTTP 200. Amplify confirmó las dos migraciones aplicadas y cero pendientes. El flujo de entrada, lobby de preparación, invitaciones y persistencia local pasó en Chromium a 1440, 390 y 320 píxeles. La comprobación de sesiones SDK autenticadas se realizó en el backend local. El preview aún presenta la interfaz del taller local, con el SDK de salas pendiente de integración en el menú.
