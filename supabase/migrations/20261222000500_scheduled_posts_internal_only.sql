-- Fase 2 ítem 6: Calendario + programación interna, "sin publicar a una red
-- real todavía" (docs/ROADMAP.md). scheduled_posts.social_account_id era
-- NOT NULL, lo que forzaba a tener una cuenta social conectada (adaptador
-- de Meta real, Fase 3) para programar nada — pero el status
-- 'pending_integration' ya existía en el check constraint original,
-- previendo exactamente este caso: una fila programada internamente, sin
-- cuenta social real todavía. Se corrige el constraint para que coincida
-- con lo que el propio schema ya anticipaba, no se inventa un estado nuevo.
alter table scheduled_posts
  alter column social_account_id drop not null;

alter table scheduled_posts
  add constraint scheduled_posts_account_required_unless_pending
  check (status = 'pending_integration' or social_account_id is not null);
