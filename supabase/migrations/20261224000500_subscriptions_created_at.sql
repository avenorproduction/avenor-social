-- Fase 4 ítem 2 (Super Admin completo — churn real): `subscriptions` no
-- tenía ningún timestamp (ni created_at) — imposible calcular una tasa de
-- cancelación real ("de las suscripciones con más de 30 días, cuántas están
-- canceladas") sin saber cuándo se creó cada una. Se agrega con default
-- `now()` para que las filas ya existentes (todas de hoy) queden con un
-- valor real, no inventado retroactivamente.
alter table subscriptions
  add column created_at timestamptz not null default now();
