-- Chat concierge full-screen (reemplaza la navegación multi-pantalla como
-- UI principal, docs/PROGRESS.md 2026-12-29) — un hilo continuo por marca,
-- no una lista de conversaciones: el usuario pidió simpleza, no un
-- selector de chats. brand_id directo, sin tabla "conversations"
-- intermedia, mismo criterio que brand_profiles.
create table concierge_messages (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  -- Bloques tool_use/tool_result de este turno (mismo formato que
  -- GenerateTextContentBlock) — permite reconstruir el historial exacto
  -- que se le re-manda a Anthropic en el próximo turno.
  tool_blocks jsonb,
  -- Resultados "ricos" (imagen/video generado) — nunca la URL firmada
  -- (expira), se guarda storage_key y se re-firma al leer, mismo patrón
  -- que content_assets/brand_item_media.
  rich_results jsonb,
  cost_usd numeric(10,4),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index on concierge_messages (brand_id, created_at);

alter table concierge_messages enable row level security;
create policy "members can access concierge_messages" on concierge_messages for all using (user_can_access_brand(brand_id));
