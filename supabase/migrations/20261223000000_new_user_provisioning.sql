-- Auto-provisioning: cuando un usuario se registra (auth.users insert), le
-- creamos automáticamente una organización, una membership (owner) y una
-- marca default — así nunca hay un usuario "sin marca" y Brand DNA siempre
-- tiene un brand_id válido para escribir. MVP de un solo tenant por usuario;
-- Business plan (hasta 3 marcas) se maneja permitiendo crear marcas
-- adicionales a mano después, esto solo cubre el arranque.

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org_id uuid;
begin
  insert into organizations (name)
  values (coalesce(new.raw_user_meta_data->>'company_name', split_part(new.email, '@', 1)))
  returning id into new_org_id;

  insert into memberships (organization_id, user_id, role)
  values (new_org_id, new.id, 'owner');

  insert into brands (organization_id, name)
  values (new_org_id, coalesce(new.raw_user_meta_data->>'company_name', split_part(new.email, '@', 1)));

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
