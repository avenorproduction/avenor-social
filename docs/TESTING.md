# Testing — Avenor Social

## Criterio general

Lint, typecheck, tests y build corren antes de dar una fase por terminada (igual que ya se exige en `avenor-ai`). Vitest como framework (mismo elegido en avenor-ai/avenor-mobile por ser liviano para lógica pura sin necesitar un entorno de componente pesado) + Playwright para e2e del flujo crítico.

## Qué se prueba a nivel unitario (lógica determinista, el core del valor)

- `DesignRenderer`: dado un `AvenorDesignDocument` fijo, el PNG resultante es estable (snapshot) y las validaciones (overflow, contraste, zonas seguras) disparan en los casos límite construidos a propósito.
- AI Gateway: selección de modelo por regla (tarea × plan × presupuesto), cálculo de costo contra `provider_prices`, rechazo correcto cuando no alcanza presupuesto — sin llamar a un proveedor real (mockeado).
- Quality Controller determinista: cada regla (ortografía, contraste, overflow, palabras prohibidas, precio no coincide) con un caso que la dispara y uno que no.
- Reglas de autonomía (`docs/AI_AGENTS.md` § niveles): dado un nivel y un tipo de contenido, el resultado esperado (`pending_approval` vs. autopublicable) es una función pura testeable sin IA de por medio.

## Integración

- RLS: un usuario de la organización A nunca puede leer/escribir una fila de la organización B — set de pruebas que corre contra una base de test real (Supabase local o un proyecto de test), no mockeada, porque RLS es SQL real y hay que probarlo como tal.
- Flujo de un `content_item` completo: creado → `content_versions` → QC determinista → (aprobación si corresponde) → `scheduled_posts` → `publication_attempts` (contra el adaptador sandbox) — con los agentes de IA mockeados (fixtures de respuesta), para que el test sea rápido y determinista.
- Idempotencia de `publication_attempts`: reintentar un job no duplica el intento ni publica dos veces.

## End-to-end (Playwright)

Cubre el flujo de 15 pasos de los criterios de aceptación del spec (`docs/PRODUCT_SPEC.md`): crear cuenta → marca → Brand DNA → cargar `brand_item` → estrategia semanal → calendario → post generado → ver → editar diseño → aprobar → programar → descargar → historial → costo. Corre contra un entorno de staging con IA real solo en el pipeline de CI nocturno (costoso); en cada PR corre con los agentes mockeados.

## Qué NO se prueba con IA real en CI

Nada que gaste presupuesto de proveedor en cada push — los tests de PR mockean toda llamada a Anthropic/OpenAI/Gemini/fal.ai. Un suite separado, manual o nocturno, sí corre contra proveedores reales para detectar drift de calidad/formato de respuesta.
