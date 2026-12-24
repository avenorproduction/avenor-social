-- Bug real encontrado en vivo (scripts/test-credits.mjs, 2026-12-24):
-- credit_transactions.amount/balance_after eran numeric(10,2) — 2 decimales
-- — pero el costo real de una sola llamada de IA suele ser sub-centavo
-- (ej: $0.0022). Cada descuento real se redondeaba a $0.00 antes de
-- guardarse, así que el saldo mostrado nunca bajaba aunque cost_events sí
-- registrara el gasto real — el ledger de créditos quedaba completamente
-- desincronizado del gasto real, no solo con un error de redondeo chico.
-- Se iguala a la precisión que ya usa cost_events.cost_usd (numeric(10,4)).
alter table credit_transactions
  alter column amount type numeric(10,4),
  alter column balance_after type numeric(10,4);
