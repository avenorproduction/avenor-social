# Modelo de datos — Avenor Social (MVP)

Ver `docs/DECISIONS.md` para qué se simplificó respecto del esquema original de 40 entidades y por qué. Este documento describe el esquema real que implementa el MVP. Todas las tablas (salvo `provider_prices`, `plans`, catálogos globales) tienen `organization_id` o derivan de `brand_id`, y RLS filtra por membresía.

## Identidad y cuentas

- **users** — administrado por Supabase Auth, no se duplica manualmente.
- **organizations**: `id, name, created_at, plan_id, billing_status`.
- **memberships**: `id, organization_id, user_id, role (owner|admin|editor|viewer)`.
- **brands**: `id, organization_id, name, industry (enum: real_estate | ... futuros), autonomy_level (1|2|3), timezone, locale, created_at`.

## Brand DNA

- **brand_profiles**: `id, brand_id, data (jsonb)` — identidad visual, personalidad, tono, propuesta de valor, público objetivo, palabras permitidas/prohibidas, reglas de diseño, referencias visuales. `data` tipado con Zod (`BrandDNASchema`) del lado de la app, no un jsonb libre.
- **brand_profile_versions**: `id, brand_profile_id, data (jsonb), created_by, created_at, reason` — cada edición (manual o aprendida) crea una versión; `brand_profiles.data` siempre refleja la versión vigente.
- **brand_assets**: `id, brand_id, kind (logo|font|photo|video|reference), storage_key, rights_notes, created_at`.
- **brand_memory**: `id, brand_id, kind (decision|preference|fact), content, embedding (vector), created_at` — pgvector, para que el Director recupere "decisiones aprobadas" y "preferencias aprendidas" por similitud antes de proponer algo nuevo.

## Catálogo de marca (unifica products + real_estate_properties, ver DECISIONS.md)

- **brand_items**: `id, brand_id, item_type (product|property), title, attributes (jsonb tipado por pack), status (active|sold|unavailable), created_at`.
- **brand_item_media**: `id, brand_item_id, kind (photo|video), storage_key, created_at`.

## Agentes y workflows

- **agent_runs**: `id, brand_id, agent_key (director|copywriter|creative_director|...), input (jsonb), output (jsonb), status (queued|running|succeeded|failed), cost_usd, model_used, started_at, finished_at`.
- **workflow_runs**: `id, brand_id, workflow_key (weekly|monthly|event:<tipo>), status, trigger (cron|event|manual), context (jsonb), started_at, finished_at`.
- (Los "agentes" en sí — instrucciones, modelo por defecto, límites — viven en código versionado para el MVP, no en tabla; ver DECISIONS.md.)

## Contenido

- **campaigns**: `id, brand_id, name, objective, starts_at, ends_at, budget_usd, status`.
- **content_items**: `id, brand_id, campaign_id (nullable), kind (post|story|carousel|reel), status (draft|pending_approval|approved|rejected|scheduled|published), created_by_agent_run_id`.
- **content_versions**: `id, content_item_id, version_number, copy (jsonb: título/caption/cta), design_document (jsonb, ver DESIGN_ENGINE.md), created_at`.
- **content_assets**: `id, content_version_id, kind (image|video), storage_key, width, height, created_at`.
- **approvals**: `id, content_item_id, reviewer_id, decision (approved|rejected), comment, created_at`.

## Publicación

- **social_accounts**: `id, brand_id, platform (instagram|facebook|linkedin|tiktok|youtube), external_account_id, access_token_encrypted, refresh_token_encrypted, status (connected|expired|revoked), connected_at`.
- **scheduled_posts**: `id, content_item_id, social_account_id, scheduled_at, status (scheduled|publishing|published|failed|canceled)`.
- **publication_attempts**: `id, scheduled_post_id, attempt_number, status, external_post_id, error, created_at` — idempotencia: un `scheduled_post_id` solo tiene un intento "succeeded" posible, reintentos usan backoff y un tope.
- **publication_metrics**: `id, scheduled_post_id, fetched_at, reach, impressions, likes, comments, shares, saves, plays, clicks`.

## Analítica y recomendaciones

- **analytics_snapshots**: `id, brand_id, period_start, period_end, data (jsonb)` — agregados pre-calculados para el dashboard, no se recalculan en cada render.
- **recommendations**: `id, brand_id, kind, rationale, status (open|applied|dismissed), source_agent_run_id, created_at`.

## Costos (igual de crítico que en avenor-ai, no se recorta)

- **provider_prices**: `id, provider, model, unit (token_in|token_out|image|video_second|...), price_usd, effective_from` — versionado, nunca se hace UPDATE, se inserta una fila nueva con `effective_from` más reciente.
- **cost_events**: `id, organization_id, brand_id, agent_run_id, provider, model, units, unit_type, cost_usd, workflow_run_id, created_at`.
- **credit_transactions**: `id, organization_id, amount, reason (plan_grant|purchase|consumption|refund), balance_after, created_at`.
- **usage_events**: `id, organization_id, brand_id, kind (post_generated|reel_generated|...), created_at` — para los contadores de plan (12 publicaciones/mes, etc.).

## Suscripciones y planes

- **plans**: `id, key, name, price_usd, limits (jsonb: posts, stories, reels, brands, social_accounts), editable desde Super Admin sin tocar código`.
- **subscriptions**: `id, organization_id, plan_id, status (trialing|active|past_due|canceled), current_period_end`.
- **entitlements**: vista derivada de `subscriptions.plan_id → plans.limits`, no una tabla separada — evita que limits y entitlements se desincronicen.

## Operación

- **audit_logs**: `id, organization_id, actor (user_id|agent_key), action, target_table, target_id, metadata (jsonb), created_at`.
- **notifications**: `id, user_id, kind, payload (jsonb), read_at, created_at`.
- **feature_flags**: `id, organization_id (nullable = global default), key, enabled`.

## RLS — patrón estándar (todas las tablas de brand/organization)

```sql
create policy "members can read their org data"
on <tabla>
for select
using (
  organization_id in (
    select organization_id from memberships where user_id = auth.uid()
  )
);
```

Escrituras desde Next.js: mismo patrón, columna `role` de `memberships` filtra qué roles pueden insertar/actualizar. Escrituras desde el Worker: el worker usa la service role key (bypassea RLS) PERO cada job valida explícitamente `brand_id`/`organization_id` contra quién encoló el job antes de escribir — mismo principio que ya corrigió el IDOR en los Edge Functions de avenor-ai (`stage-room`, `animate-room`, etc.), aplicado desde el día uno acá en vez de como parche posterior.
