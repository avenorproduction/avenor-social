-- Fase 2 ítem 4: generación real de un post a partir de un brand_item real
-- cargado por el usuario. content_items necesita poder referenciar de qué
-- ítem del catálogo salió (nullable: sigue existiendo la generación libre
-- por objective/brief sin ítem de catálogo).
alter table content_items
  add column brand_item_id uuid references brand_items(id) on delete set null;

create index on content_items (brand_item_id);
