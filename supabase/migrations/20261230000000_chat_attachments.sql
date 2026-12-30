-- Fotos adjuntadas en el chat del Concierge, sin ítem de catálogo asociado —
-- distinta de brand_item_media (que exige un brand_item_id real). Mismo
-- bucket privado "brand-media" ya existente: la RLS de storage.objects ya
-- cubre cualquier path que empiece con brand_id/, cero cambios de policy acá.
create table chat_attachments (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  storage_key text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index on chat_attachments (brand_id, created_at);

alter table chat_attachments enable row level security;
create policy "members can access chat_attachments" on chat_attachments for all using (user_can_access_brand(brand_id));
