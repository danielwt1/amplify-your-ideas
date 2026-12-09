# AWS Agent Toolkit y Amplify

## Preparación

Instala o actualiza AWS CLI v2 y configura acceso a AWS con permisos para Amplify. En el entorno del agente de código, verifica que el subcomando esté disponible e instala la skill mediante el Toolkit siguiendo la guía oficial.

```bash
aws amplifygen3 help
aws agent-toolkit add-skill --skill-name aws-amplify
```

Reinicia el agente tras instalarla. Adapta las dependencias del proyecto al stack elegido según la guía. [Documentación oficial de AWS](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html)

## Evidencia de instalación y uso

| Evidencia | Registro |
| --- | --- |
| Fecha, agente y versión de AWS CLI | Pendiente |
| Comando y resultado de instalación | Pendiente |
| Tarea real de construcción realizada con la skill | Pendiente |
| Prompt, extracto del trabajo y commit o diff resultante | Pendiente |
| URL pública verificada y commit desplegado | Pendiente |

Guarda registros o capturas con credenciales, identificadores sensibles y datos privados ocultos. Registra cómo la skill participó en la construcción de la app.

## Despliegue

Cuando exista una aplicación, sigue la documentación oficial para configurar y desplegar el frontend en AWS Amplify dentro del nivel gratuito aplicable. Versiona `amplify.jsonc` si lo genera el flujo de Amplify utilizado. Asocia la URL de entrega al commit que se desplegó. Verifica en una sesión limpia que el flujo principal se pueda usar en móvil y que el jurado pueda acceder durante toda la evaluación.
