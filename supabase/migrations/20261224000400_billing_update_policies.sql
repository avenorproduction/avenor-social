-- Fase 4 ítem 1: la pantalla de Billing (Settings) necesita poder "cambiar
-- de plan" — sin cobro real todavía (docs/ROADMAP.md), pero el cambio de
-- organizations.plan_id/subscriptions.plan_id sí tiene que persistir de
-- verdad. Ninguna de las dos tablas tenía policy de UPDATE (solo SELECT,
-- a propósito — billing no debía ser editable por cualquier miembro). Se
-- restringe a 'owner' únicamente, no a cualquier miembro con acceso de
-- lectura — cambiar el plan de facturación es una decisión de owner, no de
-- un editor/viewer cualquiera.
create or replace function user_is_organization_owner(check_org_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from memberships m
    where m.organization_id = check_org_id and m.user_id = auth.uid() and m.role = 'owner'
  );
$$;

create policy "owners can update their organization" on organizations
  for update using (user_is_organization_owner(id));

create policy "owners can update their subscription" on subscriptions
  for update using (user_is_organization_owner(organization_id));
