-- Fase 4 ítem 1: "Suscripciones y créditos" — hasta ahora, una organización
-- recién creada quedaba con plan_id null, sin fila en `subscriptions`, y
-- sin crédito ninguno: el schema existía (plans, subscriptions,
-- credit_transactions) desde el esquema inicial pero nada lo poblaba. Esto
-- hace que handle_new_user() deje a cada organización con un trial real:
-- plan Essential asignado, una fila de `subscriptions` en trialing (14
-- días), y un crédito de bienvenida real para poder probar agentes sin
-- pagar — sin activar cobro real todavía (eso espera a elegir proveedor de
-- pago con el usuario, ver docs/ROADMAP.md).
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org_id uuid;
  essential_plan_id uuid;
  trial_credit_usd numeric(10,2) := 20.00;
begin
  select id into essential_plan_id from plans where key = 'essential' limit 1;

  insert into organizations (name, plan_id, billing_status)
  values (coalesce(new.raw_user_meta_data->>'company_name', split_part(new.email, '@', 1)), essential_plan_id, 'trialing')
  returning id into new_org_id;

  insert into memberships (organization_id, user_id, role)
  values (new_org_id, new.id, 'owner');

  insert into brands (organization_id, name)
  values (new_org_id, coalesce(new.raw_user_meta_data->>'company_name', split_part(new.email, '@', 1)));

  if essential_plan_id is not null then
    insert into subscriptions (organization_id, plan_id, status, current_period_end)
    values (new_org_id, essential_plan_id, 'trialing', now() + interval '14 days');
  end if;

  insert into credit_transactions (organization_id, amount, reason, balance_after)
  values (new_org_id, trial_credit_usd, 'plan_grant', trial_credit_usd);

  return new;
end;
$$;
