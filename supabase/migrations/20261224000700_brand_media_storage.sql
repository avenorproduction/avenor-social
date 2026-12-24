-- Fase 2 ítem 4 (deuda pendiente, cerrada ahora que el Video Producer real
-- la necesita): bucket privado para fotos/videos reales que el usuario
-- carga para un ítem del catálogo (`brand_item_media`) — hasta hoy la
-- tabla existía en el schema pero no había ninguna UI de carga, así que el
-- motor de diseño siempre caía al fondo de gradiente (`usesDefaultPalette`/
-- sin pipeline de fotos, documentado como limitación desde
-- `templates/announcement.ts`). Mismo patrón que `content-assets`: path
-- "<brand_id>/<archivo>", policies vía user_can_access_brand().
insert into storage.buckets (id, name, public)
values ('brand-media', 'brand-media', false)
on conflict (id) do nothing;

create policy "members can read own brand media"
on storage.objects for select
using (
  bucket_id = 'brand-media'
  and user_can_access_brand((storage.foldername(name))[1]::uuid)
);

create policy "members can upload to own brand media"
on storage.objects for insert
with check (
  bucket_id = 'brand-media'
  and user_can_access_brand((storage.foldername(name))[1]::uuid)
);

create policy "members can delete own brand media"
on storage.objects for delete
using (
  bucket_id = 'brand-media'
  and user_can_access_brand((storage.foldername(name))[1]::uuid)
);
