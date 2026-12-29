-- Video de propiedad completo (varios ambientes -> un solo video): para
-- poder ordenar los clips y variar el movimiento de cámara de forma
-- sensata (living primero, no al azar), cada foto necesita saber de qué
-- ambiente es. Nullable — no rompe las fotos ya cargadas sin etiqueta.
alter table brand_item_media
  add column label text;
