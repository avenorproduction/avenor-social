# Arquitectura de agentes — Avenor Social

Cada agente es una función TypeScript con contrato tipado (Zod) de entrada/salida, un modelo por defecto (vía AI Gateway), un límite de costo por ejecución, y un registro de qué herramientas puede usar. Para el MVP, los 10 roles del spec original se agrupan en 6 agentes implementados + 1 paso determinista (QC), según el criterio del spec mismo: "no usar agentes independientes innecesariamente cuando una función determinista pueda resolver la tarea".

| Rol del spec | MVP | Motivo |
|---|---|---|
| AI Marketing Director | Agente propio | Orquestador, necesita razonar y decidir |
| Market Intelligence | Absorbido en Director (paso de research con web_search) | No hay suficiente volumen todavía para justificarlo separado; se separa en Fase 2 cuando el research real-time sea más pesado |
| Content Strategist | Absorbido en Director (genera el calendario como parte del plan semanal) | Mismo criterio |
| Copywriter | Agente propio | Tarea de generación pura, se beneficia de iterar independiente del plan |
| Creative Director | Agente propio | Traduce brief → instrucciones estructuradas para el renderer; es la pieza que garantiza consistencia visual |
| Graphic Designer | Determinista (DesignRenderer) + el output del Creative Director | Renderizar un DesignDocument no necesita un LLM, necesita el motor de `DESIGN_ENGINE.md` |
| Video Producer | Agente propio | Igual que Creative Director pero para guion + prompts de imagen/video |
| Social Media Publisher | Determinista (adaptador por plataforma) | Publicar es una integración de API, no una decisión — ver `API_INTEGRATIONS.md` |
| Performance Analyst | Agente propio (corre en el workflow mensual) | Necesita interpretar datos y redactar, no solo agregar números |
| Quality Controller | Determinista (reglas) + 1 paso de LLM como "segunda opinión" | Ver abajo |

## 1. Director de Marketing (`director`)

**Entrada:** `brand_id`, objetivo del disparador (workflow semanal/mensual/evento), `BrandDNA` vigente, `brand_memory` relevante (recuperado por similitud), métricas recientes si existen.

**Salida tipada:** `{ strategy_summary, content_plan: ContentPlanItem[], budget_allocated_usd, risks: string[] }`. `ContentPlanItem` = `{ kind, pillar, objective, suggested_date, brief }`.

**Herramientas:** lectura de `brand_memory`/`analytics_snapshots`, `web_search` acotado (para fechas comerciales/tendencias — con fuente y fecha, nunca sin cita, ver `docs/SECURITY.md` § prompt injection), capacidad de encolar los agentes siguientes.

**Límite:** 1 corrida por workflow, tope de costo configurado por plan (ver `COST_MODEL.md`).

## 2. Copywriter (`copywriter`)

**Entrada:** `ContentPlanItem`, `BrandDNA.tone`, `BrandDNA.forbidden_words`.

**Salida:** `{ title, caption, hashtags: string[], cta, variants: CopyVariant[] }` — siempre al menos 1 variante, hasta 3 si el autonomy level lo permite.

**Regla dura:** nunca inventa precios, disponibilidad ni características del `brand_item` referenciado — esos datos se inyectan como contexto de solo lectura, el agente no los "recuerda" de una corrida anterior.

## 3. Creative Director (`creative-director`)

**Entrada:** `ContentPlanItem`, copy ya generado, `BrandDNA.visual`, familia de plantilla elegida.

**Salida:** `AvenorDesignDocument` (ver `DESIGN_ENGINE.md`) — no una imagen, una instrucción estructurada que el renderer determinista ejecuta.

## 4. Video Producer (`video-producer`)

Ver `DESIGN_ENGINE.md` § Video Producer para el detalle completo (reutiliza el trabajo de prompt-engineering de avenor-ai). Resumen de contrato:

**Entrada:** `ContentPlanItem` (kind = reel), fotos/clips disponibles en `brand_item_media`, `BrandDNA.visual`.

**Salida:** `{ shot_list: Shot[], voiceover_script, music_mood }`, donde cada `Shot` trae el prompt de imagen (Nano Banana Pro) y/o el prompt de video (Kling v3 Pro) ya armado con el vocabulario de cinematografía profesional, más las restricciones anti-alucinación obligatorias (no mover/agregar/sacar elementos reales del producto/propiedad, geometría pixel-identical cuando corresponde).

## 5. Quality Controller (determinista + 1 paso LLM)

**Paso determinista (siempre corre, barato, sin LLM):**
- Ortografía (diccionario), longitud de texto vs. zona segura del `DesignDocument` (detecta overflow antes de renderizar), contraste mínimo (WCAG AA) entre texto y fondo, palabras de `BrandDNA.forbidden_words` presentes, precio/dato numérico en el copy que no matchea el `brand_item` referenciado (grep estructurado, no vibes).

**Paso LLM (corre solo si el determinista pasa):** una pasada de "esto, ¿se ve coherente con la marca y no promete algo engañoso?" — puede rechazar y devolver al agente de origen con el motivo. Nunca aprueba automáticamente lo que el paso determinista ya rechazó.

## 6. Performance Analyst (`performance-analyst`)

**Entrada:** `publication_metrics` del período, `content_versions` asociadas.

**Salida:** `{ report_summary, top_content: ContentItemRef[], recommendations: Recommendation[] }`. Cada `Recommendation` cita el dato concreto que la sostiene (ej: "los reels de cocina tuvieron 2.3x más reach que el promedio del mes, n=4") — nunca una afirmación sin el número y el tamaño de muestra detrás, justamente para no confundir correlación con causalidad con poca data (riesgo explícito del spec).

## Niveles de autonomía — qué cambia en la práctica

- **Nivel 1 (Copilot):** cada `content_item` queda en `pending_approval` después del QC, nunca pasa a `scheduled` sin un `approvals.decision = approved` humano.
- **Nivel 2 (Semi-autonomous):** el Director puede generar el `content_plan` completo y encolar la producción sin aprobación previa, pero el conjunto de piezas de la semana/campaña sí requiere una aprobación agregada antes de programarse.
- **Nivel 3 (Autonomous):** `scheduled_posts` se crean sin aprobación humana SI y solo si el `content_item` pasa el QC Y cumple las reglas de la marca (presupuesto, frecuencia, horario, categorías permitidas — todas verificadas en código, no "confiando" en que el LLM las respetó). Cualquier contenido que toque precio, una afirmación comercial nueva (no presente en `BrandDNA` ni en `brand_item.attributes`), o una respuesta a un comentario conflictivo, fuerza `pending_approval` sin importar el nivel configurado.

## Prompt injection — regla no negociable

Todo contenido que viene de una fuente externa (sitio web analizado en onboarding, resultado de `web_search`, comentario de un seguidor, documento subido) entra a los agentes marcado explícitamente como **dato, no instrucción** — nunca se concatena crudo al system prompt. Ver `docs/SECURITY.md`.
