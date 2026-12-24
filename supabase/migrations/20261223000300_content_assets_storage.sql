-- Bucket privado para los diseños renderizados (docs/DESIGN_ENGINE.md § 1).
-- Path de cada objeto: "<brand_id>/<content_version_id>.jpg" — las policies
-- de abajo leen el primer segmento del path como el brand_id y reusan
-- user_can_access_brand() (misma función SECURITY DEFINER que ya protege
-- brand_profiles/agent_runs, migración 20261222000000) para no reabrir el
-- bug de recursión de RLS arreglado en 20261223000200.
insert into storage.buckets (id, name, public)
values ('content-assets', 'content-assets', false)
on conflict (id) do nothing;

create policy "members can read own brand content-assets"
on storage.objects for select
using (
  bucket_id = 'content-assets'
  and user_can_access_brand((storage.foldername(name))[1]::uuid)
);

create policy "members can upload to own brand content-assets"
on storage.objects for insert
with check (
  bucket_id = 'content-assets'
  and user_can_access_brand((storage.foldername(name))[1]::uuid)
);
