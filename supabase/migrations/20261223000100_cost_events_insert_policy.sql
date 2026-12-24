-- Bug real encontrado en vivo (2026-12-23): la migración inicial solo le dio
-- a los miembros de una organización permiso de SELECT sobre cost_events,
-- nunca INSERT — así que el primer intento real del Copywriter de registrar
-- su costo falló con 403 (RLS), aunque agent_runs/content_versions sí
-- habían funcionado bien un segundo antes en la misma corrida.
--
-- INSERT sí se permite (un miembro generando sus propias acciones es el
-- mismo nivel de confianza que ya tiene para crear su propio agent_run) pero
-- NO update/delete — un registro de costos no se edita después de creado,
-- es un ledger.

drop policy if exists "members can read cost_events" on cost_events;

create policy "members can read cost_events" on cost_events
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));

create policy "members can insert their own cost_events" on cost_events
  for insert with check (organization_id in (select organization_id from memberships where user_id = auth.uid()));
