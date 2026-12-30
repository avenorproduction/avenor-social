# Roadmap — Avenor Social

## Fase 0 — Auditoría, arquitectura y documentación ✅ (este commit)

Ver `docs/PROGRESS.md` para el detalle de qué quedó escrito. Sin código de producto todavía — es la base de decisiones para no rehacer trabajo en Fase 1.

## Fase 1 — Esqueleto funcional (en curso)

1. Inicialización del proyecto Next.js (App Router, TS estricto, Tailwind, shadcn/ui).
2. Design system: tokens de marca (`docs/PRODUCT_SPEC.md`), componentes base, dark/light mode.
3. Supabase: proyecto nuevo, schema inicial (`docs/DATABASE.md`), RLS, Auth.
4. Layout principal + navegación de los módulos listados en el spec.
5. Onboarding conversacional (sin análisis de sitio web todavía — eso es research real, se agrega cuando el AI Gateway esté armado).
6. Brand DNA — formulario + versión mínima editable, sin research automático todavío.

**Bloqueante real para pasar de "esqueleto" a "funciona de punta a punta":** un proyecto de Supabase nuevo (URL + llaves) — no se puede avanzar la capa de datos sin esto. Se pide al usuario apenas arranque la Fase 1 en código.

## Fase 2 — Flujo de punta a punta (criterio de aceptación del spec) ✅ completa (2026-12-23, ver `docs/PROGRESS.md`)

1. AI Gateway (Anthropic primero, adaptadores de OpenAI/Gemini listos pero no activos). ✅
2. Director + Copywriter + Creative Director (agentes reales, no mocks). ✅
3. Motor de diseño (Satori + Sharp) con 3-4 familias de plantillas (no las 10-15 completas todavía). ✅ (3: announcement, quote-minimal, cta-banner — el Creative Director elige)
4. Generación real de un post: copy + diseño, a partir de un `brand_item` real cargado por el usuario. ✅ (`/catalog`)
5. Sistema de aprobación (Nivel 1 de autonomía primero). ✅
6. Calendario + programación interna (sin publicar a una red real todavía). ✅ (`/calendar`, status `pending_integration` hasta Fase 3)
7. Registro de costos end-to-end (`cost_events` poblado desde la primera llamada de IA). ✅
8. Dashboard básico + Super Admin básico. ✅ (`/dashboard`, `/activity`, `/super-admin`)

Al completar esta fase, el flujo de 15 pasos de "criterios de aceptación" del spec original corre con datos reales (salvo publicación externa real, que depende de la aprobación de Meta).

## Fase 3 — Publicación real y video

1. Adaptador de Meta (Instagram/Facebook) en modo sandbox mientras se tramita la aprobación de producción. ⚠️ código completo, sin verificar end-to-end todavía (2026-12-29, ver `docs/PROGRESS.md`): app real creada en Meta for Developers, 5 permisos reales confirmados con un post real publicado a mano, adaptador (`src/lib/social/meta.ts`) + pipeline de publicación + cron del worker + UI de conexión en Settings, todo escrito y verde (typecheck/lint/build/tests). Falta la prueba real de "programar y que el worker publique solo" — pendiente para la próxima sesión por pedido del usuario. El conector automático "Conectar con Facebook" (sin pegar tokens a mano) necesita que la app pase App Review de Meta, todavía no se hizo — hoy la conexión es manual, funciona para el dueño del negocio y clientes piloto agregados como Testers, no para autoservicio público.
2. Video Producer + pipeline Remotion/Kling/Nano Banana Pro (`docs/DESIGN_ENGINE.md` § 2) — formatos reel completos. ✅ completo y verificado con dinero real (2026-12-28, ver `docs/PROGRESS.md`): amoblado virtual (Nano Banana Pro) + un video completo por propiedad a partir de una foto real por ambiente, con movimiento de cámara por ambiente elegido según tendencias reales de video inmobiliario investigadas (nunca repetido entre ambientes consecutivos), concatenado por FFmpeg en un solo MP4. Costo real confirmado: ~$1 para una propiedad de 2 ambientes. Decisión de alcance consciente, no un pendiente: FFmpeg en vez de Remotion (sin voiceover/música todavía, igual que avenor-ai), y todo ambiente pasa por amoblado virtual (no se replicó el pipeline de parallax con mapa de profundidad de avenor-ai para animar un ambiente ya amueblado sin agregarle muebles de IA).
3. Analytics con métricas reales de Meta. ⏸️ depende del ítem 1.
4. Niveles de autonomía 2 y 3. ✅ completo (2026-12-24, ver `docs/PROGRESS.md`) — no dependía de credenciales nuevas, se adelantó mientras los ítems 1/2/3 esperan al usuario.
5. Workflows semanal/mensual corriendo en cron real (BullMQ repeatable jobs). ✅ completo (2026-12-24) — workflow semanal del Director corriendo de verdad; el repeatable mensual queda para cuando haya un segundo workflow real que lo necesite (hoy solo hay uno).

## Fase 4 — Negocio

1. Suscripciones y créditos (sin cobro real activado hasta decidir proveedor de pago con el usuario). ✅ completo (2026-12-24) — sin cobro real activado, como está planeado.
2. Super Admin completo (MRR, ARR, churn, simulador financiero). ✅ completo (2026-12-24).
3. Segundo Industry Pack (candidatos: gastronomía o e-commerce, a definir con el usuario según demanda real). 🔄 replanteado (2026-12-24): decisión del usuario fue vender esto como SaaS genérico por rubro, no construir "Industry Packs" completos uno por uno — ver `docs/PROGRESS.md`. El enum cerrado de `industry` ya se sacó (cualquier rubro puede usar el producto hoy); lo que queda como pulido futuro opcional (no bloqueante) son sugerencias de catálogo/pillars por rubro.

## Fase 5 — Concierge (UX conversacional)

1. Chat full-screen como única UI, reemplazando el sidebar/navegación multi-pantalla — pedido directo del usuario ("como si fuera una AGI"). ✅ completo y verificado con dinero real (2026-12-29, ver `docs/PROGRESS.md`): soporte de tool-calling nuevo en el AI Gateway, orquestador con 11 herramientas reales (cada una llama a la misma función que ya usaba la UI vieja, mismo gate de QC/autonomía/presupuesto, sin bypass), saludo proactivo grounded en datos reales, UI de chat con resultados ricos (imagen/video) inline. Las 11 páginas viejas no se borraron, solo dejaron de estar linkeadas — siguen siendo la puerta manual para conectar Instagram/cambiar de plan/cambiar autonomía (excluidas del chat a propósito, por seguridad/riesgo).
2. Hallazgo real durante la verificación, no bloqueante: el QC real (`qc.ts`) rechazó con su fail-safe documentado ("el LLM no parseó, rechazar por las dudas") en 2 de 3 corridas de prueba con un brief genérico — vale la pena revisar ese prompt para bajar la tasa de fallos de parseo, pero es un ítem separado del Concierge en sí.

## Explícitamente diferido (preparado con feature flags/interfaces, no código muerto)

Publicidad paga, atención autónoma de mensajes, CRM, redes adicionales (TikTok/LinkedIn/YouTube), white label, analítica avanzada/GEO, integraciones externas adicionales — cada uno queda como interfaz TypeScript + feature flag apagado, nunca como UI que simula funcionar.
