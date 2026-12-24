-- Fase 4 — generalizar el producto a cualquier rubro, no solo inmobiliarias
-- (decisión del usuario 2026-12-24: vender esto como SaaS genérico, no
-- atado a un "Industry Pack" por vez). `brands.industry` tenía un check
-- constraint que solo permitía 'real_estate' — nada en los agentes reales
-- (Copywriter/QC/Creative Director/Director) depende de un valor fijo acá,
-- así que no hay lógica específica de inmobiliaria que romper al sacarlo.
-- Queda como texto libre con el mismo default de siempre (compatibilidad
-- con las marcas ya creadas), sin una lista cerrada de valores válidos.
alter table brands
  drop constraint brands_industry_check;
