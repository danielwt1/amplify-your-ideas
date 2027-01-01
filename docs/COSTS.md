# Costo de operación

Estado — estimación para el preview del PR #74. Uso real y plan de la cuenta pendientes de confirmar.

- **Región de referencia** — `us-east-1`, según el perfil local. Tarifas públicas consultadas el 21 de diciembre de 2026.
- **Escenario de prueba mensual** — un preview con una rama de backend activa, hasta 10 compilaciones, 20 usuarios de prueba, 5.000 solicitudes y 5 GB de transferencia. Son supuestos de planificación.
- **Consumo y capacidad disponibles** — consultar el plan de la cuenta y su uso actual antes de desplegar. Cada build de preview comparte las cuotas de hosting de la cuenta.

| Servicio y unidad de cobro | Uso mensual | Tarifa y fuente oficial | Costo estimado |
| --- | --- | --- | --- |
| Amplify Gen 3 Basic | Hosting estático Vite, PostgreSQL administrado, autenticación y Data API | USD 0/mes. El plan incluye hasta 25 apps, 2 backends y 10 ramas de backend en total. Incluye 5 vCPU-h y 400 GB-h de hosting, 100 BCU-h y 1 GB por backend, 100 GB de transferencia y 1 millón de solicitudes. [Tarifas oficiales](https://aws.amazon.com/amplify/pricing/) | USD 0/mes si la cuenta usa Basic y hay cupo para este preview. El recurso afectado se pausa al agotar una cuota. |
| Servicios externos | El lobby usa únicamente el stack administrado de Amplify | Sin integraciones externas en esta configuración | USD 0 en el escenario descrito |

Pro y Pro Plus tienen precios base de USD 20 y USD 45 al mes por cuenta. Los excedentes son opcionales en esos planes. Este escenario presupone Basic y no contempla un cambio de plan. [Tarifas y límites](https://aws.amazon.com/amplify/pricing/).

La prueba de este PR corrió en Docker local. Tras el primer preview, registrar el uso de compilación, capacidad de base de datos, almacenamiento, solicitudes y transferencia para reemplazar los supuestos. Enlazar los costos observados en [el artículo](SUBMISSION.md#artículo).


## Evidencia de cuenta antes de la entrega

Completar desde la consola real, sin publicar datos de facturación sensibles ni identificadores de cuenta. No extrapolar los supuestos del preview a consumo observado.

| Dato | Valor observado |
| --- | --- |
| Fecha y región | Pendiente |
| Plan Basic/free tier confirmado | Pendiente |
| Consumo de hosting/build | Pendiente |
| Capacidad y almacenamiento de backend | Pendiente |
| Solicitudes y transferencia | Pendiente |
| Costo equivalente mensual y cargos reales acumulados | Pendiente |
| Cuotas restantes durante evaluación | Pendiente |

Si se confirma el escenario Basic y sus cuotas, reportar el costo observado por separado de la estimación USD 0/mes. Si hubo cargos, incluirlos con explicación. No activar recortes automáticos de obras para el concurso.
