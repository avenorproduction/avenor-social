# Modelo de costos — Avenor Social

## AI Cost Intelligence

Cada llamada a un proveedor de IA pasa por el AI Gateway (`docs/ARCHITECTURE.md`), que antes de ejecutar:

1. Calcula el costo estimado contra `provider_prices` (precio vigente por unidad: token in/out, imagen, segundo de audio/video).
2. Verifica presupuesto disponible: límite del plan (`plans.limits`), presupuesto diario/mensual de la organización, y que no se haya disparado un hard cap.
3. Si no alcanza, no ejecuta — devuelve un error tipado (`insufficient_budget`) que la UI traduce en una propuesta clara ("esto cuesta ~$X, te quedan $Y este mes").

Después de ejecutar, registra el costo real (puede diferir levemente del estimado) en `cost_events`, siempre atado a `organization_id`, `brand_id`, `agent_run_id` y `workflow_run_id` para poder calcular costo por pieza, por campaña, por cliente y por mes.

## Objetivo económico de referencia (plan Professional)

| Concepto | Valor |
|---|---|
| Precio al cliente | USD 79/mes |
| Costo directo máximo objetivo | USD 29/cliente/mes |
| Margen de contribución objetivo | USD 50/cliente/mes |

Estos son objetivos de diseño, no garantías — se verifican con datos reales de `cost_events` apenas haya clientes reales corriendo, y el simulador de Super Admin (`docs/PROGRESS.md`) permite ajustar supuestos sin tocar código.

## Límites y control de gasto

- **Hard caps** por organización (tope absoluto mensual, configurable, pausa toda generación de IA al llegar — no solo alerta).
- **Presupuestos diarios** además del mensual, para que un bug no queme el mes entero en un día.
- **Caché:** resultados de research (Market Intelligence) y de renders de diseño (si el `DesignDocument` no cambió) se cachean — nunca se le vuelve a cobrar al cliente por algo que no cambió.
- **Selección eficiente de modelo:** tareas de bajo riesgo/alto volumen (ej. describir una foto en una frase) usan el modelo más barato que cumple la tarea, no el más caro por defecto — igual que `animate-room` en avenor-ai ya usa Claude Haiku (no Sonnet/Opus) para describir una foto en una frase.
- **Prevención de ciclos infinitos entre agentes:** cada `agent_run` lleva un `depth`/`parent_run_id`; un agente no puede encolar a otro más allá de una profundidad máxima configurada, y el Director tiene un tope de "vueltas de replanificación" por workflow.

## Escenario de simulación (Super Admin, Fase 1 tardía)

5.000 clientes × USD 79 − USD 29 costo directo − USD 3.000 costos fijos − 5% marketing − 15% reinversión, con 2 socios. Marcado explícitamente en la UI del simulador como **hipotético**, nunca mezclado en la misma pantalla que las métricas reales de `cost_events`/`subscriptions`.
