-- Bug sistémico encontrado en vivo (2026-12-23): varias policies (incluida
-- la de memberships sobre sí misma) filtran con el patrón crudo
-- `organization_id in (select organization_id from memberships where
-- user_id = auth.uid())`. Esto funciona cuando Postgres puede resolverlo
-- como un simple semi-join (por eso brand_profiles/agent_runs —que ya usan
-- la función user_can_access_brand— y algunas lecturas directas a
-- memberships no mostraron el problema antes), pero dispara "infinite
-- recursion detected in policy for relation memberships" (42P17) en otros
-- casos — se vio recién al intentar insertar en cost_events.
--
-- Fix sistémico: una función user_can_access_organization() SECURITY
-- DEFINER (mismo patrón que user_can_access_brand, que nunca tuvo este
-- problema) para que ninguna policy vuelva a referenciar memberships cruda
-- desde otra tabla. Se reemplaza en todas las tablas que lo hacían.

create or replace function user_can_access_organization(check_org_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from memberships m
    where m.organization_id = check_org_id and m.user_id = auth.uid()
  );
$$;

-- memberships: la policy de SELECT se referenciaba a sí misma — la raíz del
-- problema. Ahora pasa por la función (que sí puede leer memberships sin
-- volver a aplicar RLS, por ser SECURITY DEFINER).
drop policy if exists "members can read memberships of their org" on memberships;
create policy "members can read memberships of their org" on memberships
  for select using (user_can_access_organization(organization_id));

drop policy if exists "members can read their organization" on organizations;
create policy "members can read their organization" on organizations
  for select using (user_can_access_organization(id));

drop policy if exists "members can access their brands" on brands;
create policy "members can access their brands" on brands
  for all using (user_can_access_organization(organization_id));

drop policy if exists "members can read cost_events" on cost_events;
drop policy if exists "members can insert their own cost_events" on cost_events;
create policy "members can read cost_events" on cost_events
  for select using (user_can_access_organization(organization_id));
create policy "members can insert their own cost_events" on cost_events
  for insert with check (user_can_access_organization(organization_id));

drop policy if exists "members can read credit_transactions" on credit_transactions;
create policy "members can read credit_transactions" on credit_transactions
  for select using (user_can_access_organization(organization_id));

drop policy if exists "members can read usage_events" on usage_events;
create policy "members can read usage_events" on usage_events
  for select using (user_can_access_organization(organization_id));

drop policy if exists "members can read subscriptions" on subscriptions;
create policy "members can read subscriptions" on subscriptions
  for select using (user_can_access_organization(organization_id));

drop policy if exists "members can read audit_logs" on audit_logs;
create policy "members can read audit_logs" on audit_logs
  for select using (user_can_access_organization(organization_id));
