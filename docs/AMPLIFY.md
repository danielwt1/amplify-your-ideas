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

### Validación local de AWS (siguiente paso)

En una máquina con AWS CLI actualizada y Docker/Finch:
```bash
aws --version
sh scripts/install-amplify-skill.sh
npm ci
npm test
aws amplifygen3 local run
# En otra terminal, si hay migraciones pendientes:
aws amplifygen3 local migration apply
```

Para conectar el cliente, pasar al constructor SDK únicamente los valores públicos `AMPLIFY_BACKEND_URL` y `AMPLIFY_BACKEND_PUBLISHABLE_KEY` que el servicio entrega al build. Vite debe exponer exclusivamente esas dos variables, nunca un prefijo amplio ni credenciales de AWS. El SDK se ocupa de la sesión del usuario. No se han habilitado todavía los botones online.

Antes de desplegar a preview, verificar el perfil/cuenta AWS, el nombre de la aplicación existente y el plan aplicable. Si la aplicación ya está vinculada a Git, revisar las restricciones de backend y despliegues desde forks siguiendo la guía oficial. No crear otra aplicación por accidente. Con autorización y después de validar localmente:

```bash
aws amplifygen3 app get --app shadowverse --output json
aws amplifygen3 deploy --env preview
aws amplifygen3 migration list --env preview
```

Confirmar identidad y permisos con dos usuarios separados, no solo consultas como administrador. No introducir claves o IDs privados en Git. Registrar URL y commit tras verificar la ejecución real. No se incurrió en costos AWS en este incremento. La migración pasó cinco pruebas usando PostgreSQL 17.5 embebido; la prueba con el servicio administrado continúa pendiente.
