# Arquitectura — Avenor Social

## Vista general

```
┌─────────────────────────────────────────────────────────────────┐
│  Next.js App (App Router) — Vercel                                │
│  Dashboard · Onboarding · Brand DNA · Content Studio · Creative    │
│  Studio · Calendar · Campaigns · Media Library · Analytics ·       │
│  Activity Center · Settings · Super Admin                         │
└───────────────┬─────────────────────────────────────┬─────────────┘
                │ Server Actions / Route Handlers       │ Realtime
                ▼                                       ▼
┌─────────────────────────────┐          ┌──────────────────────────┐
│  Supabase                    │          │  Worker service (Node,   │
│  - Postgres + RLS            │◄────────►│  siempre corriendo,      │
│  - Auth                      │  BullMQ  │  Docker)                 │
│  - Storage (solo originales   │  jobs    │  - Orquestador de        │
│    subidos por el usuario;   │          │    agentes               │
│    el resto va a R2)         │          │  - Render de diseños     │
│  - pgvector (Brand Memory)   │          │    (Satori + Sharp)      │
└───────────────┬──────────────┘          │  - Render de video       │
                │                          │    (Remotion + FFmpeg)   │
                │                          │  - Publicador (Meta API) │
                ▼                          │  - Workflows cron        │
┌─────────────────────────────┐          │    (semanal/mensual)      │
│  Redis (colas BullMQ +       │◄─────────┤                          │
│  rate limiting + caché de    │          └──────────┬───────────────┘
│  AI Gateway)                 │                     │
└───────────────────────────────┘                     ▼
                                           ┌──────────────────────────┐
                                           │  Proveedores externos     │
                                           │  - Anthropic / OpenAI /   │
                                           │    Gemini (AI Gateway)    │
                                           │  - fal.ai (Kling, Nano    │
                                           │    Banana Pro)            │
                                           │  - ElevenLabs (voz)       │
                                           │  - Meta Graph API         │
                                           │  - Cloudflare R2 (CDN)    │
                                           │  - Proveedor de pagos     │
                                           │    (a definir por         │
                                           │    jurisdicción)          │
                                           └──────────────────────────┘
```

## Por qué dos "backends" (Supabase + Worker service) y no solo Edge Functions

`avenor-ai` resuelve todo con Edge Functions porque su pipeline es corto y lineal. Avenor Social necesita:

1. **Orquestación multi-paso con estado** (el Director planea → delega a 5-6 agentes → junta resultados → corre QC → pide aprobación) — no entra en el timeout de una Edge Function, y necesita poder pausarse/reanudarse.
2. **Cron real** (workflow semanal/mensual por marca) con reintentos e idempotencia — BullMQ + un scheduler (`bullmq`'s repeatable jobs) resuelve esto de forma estándar.
3. **Rendering pesado** (Remotion + FFmpeg) que ya sabemos, por experiencia directa con `render-service` de avenor-ai, que necesita un proceso Node persistente con CPU dedicada, no una función serverless de 150s.

Por eso: Next.js para todo lo interactivo (lee/escribe directo a Postgres vía Supabase, con RLS como última línea de defensa — igual que avenor-ai), y un Worker service separado, con su propia cola, para todo lo que es "el agente trabajando en segundo plano". Next.js encola el trabajo (`enqueue job`) y se entera del resultado por Supabase Realtime (el worker escribe el resultado en Postgres, el cliente ya está suscripto a esa fila).

## Módulo AI Gateway

Interfaz única (`generateText`, `generateImage`, `generateVideo`, `embed`) detrás de la cual hay adaptadores por proveedor (Anthropic, OpenAI, Gemini, fal.ai). Cada llamada:

1. Resuelve qué modelo usar según una tabla de reglas (tarea × plan del cliente × presupuesto restante) — código versionado, ver `docs/COST_MODEL.md`.
2. Antes de ejecutar, calcula el costo estimado contra `provider_prices` y verifica presupuesto (`docs/COST_MODEL.md` § Hard caps). Si no alcanza, no ejecuta — devuelve un error tipado que la UI traduce en "necesitás más créditos".
3. Ejecuta, mide tokens/segundos/costo real, escribe un `cost_event`.
4. Nunca expone la lógica de negocio (qué agente, qué cliente) al proveedor — los prompts del lado del adaptador son agnósticos de marca salvo el contenido mismo del prompt.

Esto es el mecanismo real de "independencia de proveedores" — cambiar de Anthropic a Gemini para una tarea es cambiar una fila de la tabla de reglas, no tocar los agentes.

## Motor de diseño (resumen — detalle completo en `DESIGN_ENGINE.md`)

`AvenorDesignDocument` (JSON) → `DesignRenderer` (Satori → SVG → Sharp → PNG/JPEG). Las plantillas son componentes React server-only que reciben el `DesignDocument` y los tokens de marca (`BrandDNA.visual`) como props — "familias de composición" en el lenguaje del spec, no imágenes estáticas.

## Pipeline de video (reutiliza y extiende el trabajo de avenor-ai)

Mismo patrón que `render-service/PropertyReel.tsx` de avenor-ai: una composición Remotion arma el reel a partir de clips/imágenes ya generados, con audio y subtítulos superpuestos, y FFmpeg hace el encode final. Lo nuevo en Avenor Social es el **Video Producer agent**, que genera el guion/shot-list y los prompts para fal.ai (Nano Banana Pro para stills, Kling v3 Pro para image-to-video) reutilizando directamente el vocabulario de cinematografía (lighting, movimiento de cámara con nombre, preservación de geometría/marca) que se desarrolló para `animate-room` en avenor-ai esta misma semana — ver `docs/DESIGN_ENGINE.md` § Video Producer para el detalle y por qué ese trabajo se traslada casi 1:1 (la necesidad de "no alucinar" aplica igual de fuerte a un logo o a un producto que a la arquitectura de una propiedad).

## Multi-tenancy y aislamiento

`organizations` (el cliente que paga) → `brands` (1 a N según plan) → todo lo demás cuelga de `brand_id`. RLS en cada tabla filtra por `brand_id IN (SELECT brand_id FROM memberships WHERE user_id = auth.uid())` — mismo patrón de "verificar con el cliente `authed` antes de escribir con service role" que ya está probado en los Edge Functions de avenor-ai, aplicado ahora también a las Route Handlers de Next.js y a los jobs del worker (el worker usa service role para todo, así que cada job valida `brand_id` contra el `organization_id` del usuario que lo encoló antes de tocar nada).

## Despliegue

- Next.js → Vercel (igual que el landing de avenor-ai).
- Worker + Redis → mismo VPS/Docker host que ya corre `render-service` de avenor-ai, como un proyecto Docker Compose separado (contenedores propios, red propia) — no comparte proceso ni código con avenor-ai, solo infraestructura física/VPS.
- Supabase → **self-hosted en el mismo EasyPanel/VPS que ya corre `render-service` de avenor-ai** (no Supabase Cloud, ver `docs/DECISIONS.md`), en su propia red Docker/proyecto dentro de EasyPanel. **Requiere la API key de EasyPanel** — bloqueante para desplegar el stack (ver `docs/PROGRESS.md`).
