-- Bug real encontrado en vivo (scripts/test-credits.mjs, 2026-12-24): igual
-- que pasó con cost_events el 2026-12-23, credit_transactions solo tenía
-- policy de SELECT — el descuento real de créditos que hace
-- src/lib/billing/credits.ts (recordUsage) después de cada llamada de IA se
-- bloqueaba por RLS en silencio (el insert fallaba pero el código no
-- revisaba el error), dejando el saldo mostrado desincronizado del gasto
-- real en cost_events.
--
-- A diferencia de cost_events (donde cualquier insert de un miembro vale),
-- acá se restringe el INSERT a reason = 'consumption' únicamente — un
-- miembro puede registrar el descuento de su propio uso real, pero otorgar
-- crédito ('plan_grant'/'purchase'/'refund') sigue siendo exclusivo del
-- service role (vía Super Admin o un futuro webhook de pago real).
create policy "members can record their own credit consumption" on credit_transactions
  for insert
  with check (reason = 'consumption' and user_can_access_organization(organization_id));
