# Avenor Social

Community Manager autónomo impulsado por IA — un departamento de marketing digital que trabaja de forma continua para pequeñas y medianas empresas. Producto hermano de `avenor-ai` (video inmobiliario), misma identidad de marca.

**Tagline:** Your brand. Your AI marketing team. / Tu empresa necesita marketing. No más trabajo.

## Estado

Fase 0 (arquitectura y documentación) completa. Sin código de producto todavía — ver `docs/PROGRESS.md` para el estado exacto y `docs/ROADMAP.md` para las fases siguientes.

## Documentación

| Archivo | Contenido |
|---|---|
| `CLAUDE.md` | Instrucciones persistentes para trabajar en este repo |
| `docs/PRODUCT_SPEC.md` | Visión de producto e identidad de marca |
| `docs/ARCHITECTURE.md` | Arquitectura técnica y por qué |
| `docs/DATABASE.md` | Modelo de datos |
| `docs/AI_AGENTS.md` | Arquitectura de agentes |
| `docs/DESIGN_ENGINE.md` | Motor gráfico + pipeline de video |
| `docs/SECURITY.md` | Seguridad |
| `docs/API_INTEGRATIONS.md` | Integraciones externas |
| `docs/COST_MODEL.md` | Modelo de costos de IA |
| `docs/ROADMAP.md` | Fases de implementación |
| `docs/TESTING.md` | Estrategia de testing |
| `docs/DECISIONS.md` | Decisiones de arquitectura y su justificación |
| `docs/PROGRESS.md` | Progreso real, bloqueantes, próxima tarea |

## Stack (ver `docs/ARCHITECTURE.md` para el detalle y las justificaciones)

Next.js + React + TypeScript + Tailwind + shadcn/ui · Supabase (Postgres + Auth + RLS + pgvector) · Redis + BullMQ · Worker Node (Remotion + FFmpeg + Satori/Sharp) · AI Gateway (Anthropic/OpenAI/Gemini/fal.ai) · Cloudflare R2.
