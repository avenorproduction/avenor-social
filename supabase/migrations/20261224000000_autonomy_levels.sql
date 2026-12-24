-- Fase 3 ítem 4: Niveles de autonomía 2 y 3 (docs/AI_AGENTS.md § "Niveles de
-- autonomía"). Dos cambios de schema necesarios:
--
-- 1) content_items.workflow_run_id — Nivel 2 ("el Director puede generar el
--    content_plan completo y encolar la producción sin aprobación previa,
--    pero el conjunto de piezas... requiere una aprobación agregada") necesita
--    poder agrupar los content_items que salieron de una misma corrida del
--    Director para aprobarlos/rechazarlos juntos.
alter table content_items
  add column workflow_run_id uuid references workflow_runs(id) on delete set null;
create index on content_items (workflow_run_id);

-- 2) approvals.reviewer_id nullable — Nivel 3 ("scheduled_posts se crean sin
--    aprobación humana SI...") sigue dejando un registro auditable en
--    `approvals` incluso cuando no hubo un humano real decidiendo: reviewer_id
--    null distingue una aprobación del sistema (gate determinista pasó) de
--    una aprobación humana real.
alter table approvals
  alter column reviewer_id drop not null;
