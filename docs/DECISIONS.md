# Decisiones de arquitectura — Avenor Social

Registro vivo de decisiones técnicas y por qué se tomaron. Cada entrada nueva va arriba.

---

## 2026-12-21 — Supabase self-hosted en EasyPanel, no Supabase Cloud

**Decisión:** la base de datos/Auth/Storage/Realtime de Avenor Social corre como stack self-hosted (Postgres + GoTrue + PostgREST + Realtime + Storage + Kong, vía el template de Supabase disponible en EasyPanel) dentro del mismo VPS/EasyPanel donde ya corre `render-service` de avenor-ai — no un proyecto de Supabase Cloud nuevo.

**Implicancias que esto trae (y que Supabase Cloud resolvía gratis):**
- **Backups:** pasan a ser responsabilidad nuestra (pg_dump programado + retención), no automáticos como en Cloud. Se agrega a `docs/SECURITY.md`/ROADMAP como tarea explícita de Fase 1, no se puede dar por hecho.
- **Actualizaciones de versión** de Postgres/GoTrue/etc. las gestionamos nosotros vía EasyPanel, no Supabase.
- **Capacidad del VPS:** este stack comparte máquina con `avenor-ai` en producción — antes de desplegar hay que confirmar que el VPS tiene RAM/CPU/disco de sobra (Postgres + Auth + Storage + Realtime + Kong son 5+ contenedores). Si el VPS está justo, puede hacer falta un VPS separado o uno más grande — se verifica con el usuario antes de desplegar, no se asume.
- **Red/aislamiento:** el stack de Avenor Social va en su propia red Docker dentro de EasyPanel, puertos propios, para no interferir con los contenedores de avenor-ai que ya corren ahí.

**Qué NO cambia:** el modelo de datos (`DATABASE.md`), las políticas RLS, y el resto de la arquitectura — self-hosted Supabase expone la misma API (PostgREST + GoTrue + Storage) que Supabase Cloud, el código de la app no se entera de la diferencia.

---

## 2026-12-21 — Proyecto nuevo y separado de avenor-ai

**Decisión:** Avenor Social se construye como repo/proyecto independiente (`avenor-social/`), con su propio proyecto de Supabase, no como una carpeta dentro de `avenor-ai/`.

**Por qué:** el spec define un modelo de datos multi-tenant orientado a agencias (`organizations` → `brands` → contenido/campañas) que no se parece en nada al esquema actual de `avenor-ai` (una sola propiedad/usuario, sin concepto de "marca" ni "organización"). Mezclarlos en el mismo proyecto de Supabase forzaría RLS cruzadas sin necesidad y acoplaría el ciclo de vida de dos productos distintos. `avenor-ai` sigue como producto de real estate standalone; el "Real Estate Industry Pack" de Avenor Social es una reconstrucción liviana de esa misma lógica dentro del nuevo modelo multi-tenant, no una migración del código existente.

**Qué SÍ se reutiliza de avenor-ai** (patrones probados, no código copiado literal):
- Patrón de autorización en Edge Functions: verificar ownership con el cliente `authed` (respeta RLS) ANTES de escribir con el cliente de service role. Ver `docs/SECURITY.md`.
- Pipeline de video con Remotion + FFmpeg corriendo en un servicio Node persistente (no serverless) para evitar los límites de duración de las Edge Functions — mismo patrón que `render-service` de avenor-ai.
- El trabajo de prompt-engineering para edición de imagen (Nano Banana Pro) y generación de video (Kling v3 Pro, vía fal.ai) hecho en avenor-ai esta misma sesión — ver `docs/DESIGN_ENGINE.md` § Video Producer.
- Comparación en tiempo constante para secretos de servicio (`timingSafeEqual` / hash-and-XOR en runtimes sin `node:crypto`).

## 2026-12-21 — Satori + Sharp en vez de Canvas/Playwright para el motor gráfico

**Decisión:** el renderer de diseños (posts, historias, carruseles) usa `@vercel/satori` (JSX/HTML-subset → SVG) + `@resvg/resvg-js` o `sharp` (SVG → PNG/JPEG), no Playwright ni `<canvas>` manual, para el camino principal de renderizado por plantillas.

**Por qué:** el spec pide evaluar si cada dependencia es necesaria para el MVP. Playwright (headless Chrome) renderiza con fidelidad total de CSS pero es pesado: arranca un browser por render o requiere un pool de browsers persistente, con mayor costo de cómputo y más superficie de fallas en producción a miles de clientes simultáneos. Satori ya resuelve el 95% del caso de uso (layouts con flexbox, tipografías reales, gradientes, imágenes) a una fracción del costo y la latencia, sin un browser de por medio — es literalmente el motor que usa Vercel para las OG images de millones de sitios. `<canvas>` manual se descarta por completo: reimplementar flexbox/text-wrapping a mano es trabajo de meses que Satori ya resuelve.

**Cuándo SÍ usar Playwright:** única excepción prevista, no para MVP: si una plantilla futura necesita un efecto CSS que Satori no soporta (p. ej. `backdrop-filter`, ciertas animaciones capturadas como frame estático). Se deja como adaptador alternativo detrás de la misma interfaz `DesignRenderer`, no como dependencia activa del MVP.

**Sharp** se mantiene para todo lo demás: reencode final a JPEG, generación de thumbnails, composición de fotos reales (el "1. Fotografías reales" del motor híbrido) antes de pasarlas a Satori como imagen de fondo/capa.

## 2026-12-21 — BullMQ + Redis sí se justifica (a diferencia de avenor-ai)

**Decisión:** se mantiene BullMQ + Redis para orquestar los workflows (semanal, mensual, por evento), corriendo en el mismo servicio Node persistente que Remotion/FFmpeg.

**Por qué (y por qué es distinto de avenor-ai, que NO usa colas):** avenor-ai es un pipeline lineal corto por propiedad (foto → stage → animate → assemble), disparado por el usuario y tolerable con Edge Functions + reintentos simples. Avenor Social necesita workflows multi-paso, programados (cron semanal/mensual), reentrantes por evento (nuevo producto, cambio de precio), con idempotencia y reintentos — exactamente el problema que una cola resuelve y las Edge Functions (stateless, timeout corto) no. Esto NO es sobreingeniería dado el requisito explícito de "miles de clientes simultáneamente" con agentes que corren de forma asíncrona y pueden reintentar.

## 2026-12-21 — Simplificación del esquema de datos para el MVP

**Decisión:** de las ~40 entidades listadas en el spec original, el MVP implementa un subconjunto consolidado (ver `docs/DATABASE.md`). Cambios principales:
- `industry_packs` **no** es una tabla/sistema de plugins genérico en el MVP — es una columna `industry` (enum) en `brands` más un archivo de configuración versionado en el repo (`packs/real-estate.ts`) con los pilares de contenido, campos y reglas de ese rubro. Construir un verdadero sistema de packs instalables es prematuro con un solo rubro implementado; la interfaz (`IndustryPack` en TypeScript) sí se diseña para que agregar un rubro nuevo sea archivo nuevo, no refactor.
- `agent_configs` y `agents` se consolidan: los "agentes" del MVP son funciones TypeScript con un contrato de entrada/salida tipado (Zod) y un registro declarativo (modelo por defecto, límites, permisos) en código versionado, no filas editables en runtime desde un panel todavía. Separar esto en tablas editables es una mejora de Fase 2, no un requisito para demostrar el flujo completo.
- `real_estate_properties` y `products` se unifican en una sola tabla `brand_items` con una columna `item_type` ("product" | "property") y un JSONB `attributes` tipado por Zod según el pack — evita duplicar CRUD/RLS/Storage idéntico para dos tablas que en el MVP solo difieren en qué campos tiene el JSON.
- `feature_flags` se implementa con una librería existente simple (tabla + columna booleana por organización) en vez de un sistema de flags propio con segmentación — no hay escala que lo justifique todavía.

**Qué NO se recorta:** aislamiento multi-tenant (RLS por organización en cada tabla), versionado de `brand_profiles` y `design_documents`, el registro de costos (`cost_events`), y las tablas de publicación/aprobación — son el corazón del producto, no se simplifican.

## 2026-12-21 — AI Gateway: selección de modelo basada en reglas, no en ML

**Decisión:** la capa `AI Gateway` elige modelo por (tipo de tarea × plan del cliente × presupuesto restante) mediante una tabla de reglas explícita versionada en código + `provider_prices` en DB para el cálculo de costo, no un sistema de scoring/ML.

**Por qué:** es exactamente el tipo de independencia-de-proveedor que pide el spec, sin construir un optimizador que no tiene datos históricos para entrenar todavía. Se revisita en Fase 2 si el volumen justifica un enrutador más sofisticado.
