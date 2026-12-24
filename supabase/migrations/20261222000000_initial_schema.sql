-- Schema inicial de Avenor Social — espejo de docs/DATABASE.md.
-- Multi-tenant: organizations -> brands -> todo lo demás cuelga de brand_id.
-- RLS: toda tabla filtra por membership del usuario autenticado (ver patrón
-- al final de este archivo), igual que ya está probado en avenor-ai.

create extension if not exists "pgcrypto";
create extension if not exists "vector";

-- =========================================================================
-- Identidad y cuentas
-- =========================================================================

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan_id uuid,
  billing_status text not null default 'trialing' check (billing_status in ('trialing','active','past_due','canceled')),
  created_at timestamptz not null default now()
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index on memberships (user_id);

create table brands (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  industry text not null default 'real_estate' check (industry in ('real_estate')),
  autonomy_level smallint not null default 1 check (autonomy_level in (1,2,3)),
  timezone text not null default 'America/Argentina/Buenos_Aires',
  locale text not null default 'es',
  created_at timestamptz not null default now()
);
create index on brands (organization_id);

-- =========================================================================
-- Brand DNA
-- =========================================================================

create table brand_profiles (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null unique references brands(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table brand_profile_versions (
  id uuid primary key default gen_random_uuid(),
  brand_profile_id uuid not null references brand_profiles(id) on delete cascade,
  data jsonb not null,
  created_by uuid references auth.users(id),
  reason text,
  created_at timestamptz not null default now()
);
create index on brand_profile_versions (brand_profile_id);

create table brand_assets (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('logo','font','photo','video','reference')),
  storage_key text not null,
  rights_notes text,
  created_at timestamptz not null default now()
);
create index on brand_assets (brand_id);

create table brand_memory (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('decision','preference','fact')),
  content text not null,
  embedding vector(1536),
  created_at timestamptz not null default now()
);
create index on brand_memory (brand_id);

-- =========================================================================
-- Catálogo de marca (products + real_estate_properties unificados)
-- =========================================================================

create table brand_items (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  item_type text not null check (item_type in ('product','property')),
  title text not null,
  attributes jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','sold','unavailable')),
  created_at timestamptz not null default now()
);
create index on brand_items (brand_id);

create table brand_item_media (
  id uuid primary key default gen_random_uuid(),
  brand_item_id uuid not null references brand_items(id) on delete cascade,
  kind text not null check (kind in ('photo','video')),
  storage_key text not null,
  created_at timestamptz not null default now()
);
create index on brand_item_media (brand_item_id);

-- =========================================================================
-- Agentes y workflows
-- =========================================================================

create table agent_runs (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  agent_key text not null,
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  cost_usd numeric(10,4),
  model_used text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index on agent_runs (brand_id);

create table workflow_runs (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  workflow_key text not null,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  trigger text not null check (trigger in ('cron','event','manual')),
  context jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index on workflow_runs (brand_id);

-- =========================================================================
-- Contenido
-- =========================================================================

create table campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  name text not null,
  objective text,
  starts_at timestamptz,
  ends_at timestamptz,
  budget_usd numeric(10,2),
  status text not null default 'draft' check (status in ('draft','active','completed','canceled')),
  created_at timestamptz not null default now()
);
create index on campaigns (brand_id);

create table content_items (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  campaign_id uuid references campaigns(id) on delete set null,
  kind text not null check (kind in ('post','story','carousel','reel')),
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','rejected','scheduled','published')),
  created_by_agent_run_id uuid references agent_runs(id),
  created_at timestamptz not null default now()
);
create index on content_items (brand_id);

create table content_versions (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references content_items(id) on delete cascade,
  version_number int not null,
  copy jsonb not null default '{}'::jsonb,
  design_document jsonb,
  created_at timestamptz not null default now(),
  unique (content_item_id, version_number)
);

create table content_assets (
  id uuid primary key default gen_random_uuid(),
  content_version_id uuid not null references content_versions(id) on delete cascade,
  kind text not null check (kind in ('image','video')),
  storage_key text not null,
  width int,
  height int,
  created_at timestamptz not null default now()
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references content_items(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id),
  decision text not null check (decision in ('approved','rejected')),
  comment text,
  created_at timestamptz not null default now()
);

-- =========================================================================
-- Publicación
-- =========================================================================

create table social_accounts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  platform text not null check (platform in ('instagram','facebook','linkedin','tiktok','youtube')),
  external_account_id text not null,
  access_token_encrypted text,
  refresh_token_encrypted text,
  status text not null default 'connected' check (status in ('connected','expired','revoked')),
  connected_at timestamptz not null default now()
);
create index on social_accounts (brand_id);

create table scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references content_items(id) on delete cascade,
  social_account_id uuid not null references social_accounts(id) on delete cascade,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','publishing','published','failed','canceled','pending_integration'))
);

create table publication_attempts (
  id uuid primary key default gen_random_uuid(),
  scheduled_post_id uuid not null references scheduled_posts(id) on delete cascade,
  attempt_number int not null,
  status text not null check (status in ('pending','succeeded','failed')),
  external_post_id text,
  error text,
  created_at timestamptz not null default now(),
  unique (scheduled_post_id, attempt_number)
);

-- Idempotencia real: un unique(scheduled_post_id, status) hubiera bloqueado
-- también múltiples intentos "failed" (que sí tienen que poder repetirse en
-- cada reintento) — un índice único parcial es lo que efectivamente impide
-- más de un intento "succeeded" por publicación sin tocar los demás estados.
create unique index publication_attempts_one_success_per_post
  on publication_attempts (scheduled_post_id)
  where (status = 'succeeded');

create table publication_metrics (
  id uuid primary key default gen_random_uuid(),
  scheduled_post_id uuid not null references scheduled_posts(id) on delete cascade,
  fetched_at timestamptz not null default now(),
  reach int, impressions int, likes int, comments int, shares int, saves int, plays int, clicks int
);

-- =========================================================================
-- Analítica y recomendaciones
-- =========================================================================

create table analytics_snapshots (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  data jsonb not null default '{}'::jsonb
);
create index on analytics_snapshots (brand_id);

create table recommendations (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null,
  rationale text not null,
  status text not null default 'open' check (status in ('open','applied','dismissed')),
  source_agent_run_id uuid references agent_runs(id),
  created_at timestamptz not null default now()
);
create index on recommendations (brand_id);

-- =========================================================================
-- Costos
-- =========================================================================

create table provider_prices (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  model text not null,
  unit text not null check (unit in ('token_in','token_out','image','video_second')),
  price_usd numeric(14,8) not null,
  effective_from date not null
);
create index on provider_prices (provider, model, unit, effective_from desc);

create table cost_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  brand_id uuid references brands(id) on delete cascade,
  agent_run_id uuid references agent_runs(id),
  workflow_run_id uuid references workflow_runs(id),
  provider text not null,
  model text not null,
  units numeric(14,4) not null,
  unit_type text not null,
  cost_usd numeric(10,4) not null,
  created_at timestamptz not null default now()
);
create index on cost_events (organization_id);
create index on cost_events (brand_id);

create table credit_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  amount numeric(10,2) not null,
  reason text not null check (reason in ('plan_grant','purchase','consumption','refund')),
  balance_after numeric(10,2) not null,
  created_at timestamptz not null default now()
);
create index on credit_transactions (organization_id);

create table usage_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  brand_id uuid references brands(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
create index on usage_events (organization_id);

-- =========================================================================
-- Suscripciones y planes
-- =========================================================================

create table plans (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  price_usd numeric(10,2) not null,
  limits jsonb not null default '{}'::jsonb
);

alter table organizations
  add constraint organizations_plan_id_fkey foreign key (plan_id) references plans(id);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references organizations(id) on delete cascade,
  plan_id uuid not null references plans(id),
  status text not null default 'trialing' check (status in ('trialing','active','past_due','canceled')),
  current_period_end timestamptz
);

-- =========================================================================
-- Operación
-- =========================================================================

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  actor text not null,
  action text not null,
  target_table text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on audit_logs (organization_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (user_id);

create table feature_flags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete cascade, -- null = default global
  key text not null,
  enabled boolean not null default false,
  unique (organization_id, key)
);

-- =========================================================================
-- RLS — patrón estándar: ver docs/DATABASE.md § RLS
-- =========================================================================

alter table organizations enable row level security;
alter table memberships enable row level security;
alter table brands enable row level security;
alter table brand_profiles enable row level security;
alter table brand_profile_versions enable row level security;
alter table brand_assets enable row level security;
alter table brand_memory enable row level security;
alter table brand_items enable row level security;
alter table brand_item_media enable row level security;
alter table agent_runs enable row level security;
alter table workflow_runs enable row level security;
alter table campaigns enable row level security;
alter table content_items enable row level security;
alter table content_versions enable row level security;
alter table content_assets enable row level security;
alter table approvals enable row level security;
alter table social_accounts enable row level security;
alter table scheduled_posts enable row level security;
alter table publication_attempts enable row level security;
alter table publication_metrics enable row level security;
alter table analytics_snapshots enable row level security;
alter table recommendations enable row level security;
alter table cost_events enable row level security;
alter table credit_transactions enable row level security;
alter table usage_events enable row level security;
alter table subscriptions enable row level security;
alter table audit_logs enable row level security;
alter table notifications enable row level security;

-- organizations / memberships: caso base, acceso directo por membership.
create policy "members can read their organization" on organizations
  for select using (id in (select organization_id from memberships where user_id = auth.uid()));

create policy "members can read memberships of their org" on memberships
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));

-- brands y todo lo que cuelga de brand_id: misma condición repetida
-- (brand_id -> organization_id -> membership). Se define como función para
-- no repetir el subquery en cada policy.
create or replace function user_can_access_brand(check_brand_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from brands b
    join memberships m on m.organization_id = b.organization_id
    where b.id = check_brand_id and m.user_id = auth.uid()
  );
$$;

create policy "members can access their brands" on brands
  for all using (organization_id in (select organization_id from memberships where user_id = auth.uid()));

create policy "members can access brand_profiles" on brand_profiles for all using (user_can_access_brand(brand_id));
create policy "members can access brand_assets" on brand_assets for all using (user_can_access_brand(brand_id));
create policy "members can access brand_memory" on brand_memory for all using (user_can_access_brand(brand_id));
create policy "members can access brand_items" on brand_items for all using (user_can_access_brand(brand_id));
create policy "members can access agent_runs" on agent_runs for all using (user_can_access_brand(brand_id));
create policy "members can access workflow_runs" on workflow_runs for all using (user_can_access_brand(brand_id));
create policy "members can access campaigns" on campaigns for all using (user_can_access_brand(brand_id));
create policy "members can access content_items" on content_items for all using (user_can_access_brand(brand_id));
create policy "members can access social_accounts" on social_accounts for all using (user_can_access_brand(brand_id));
create policy "members can access analytics_snapshots" on analytics_snapshots for all using (user_can_access_brand(brand_id));
create policy "members can access recommendations" on recommendations for all using (user_can_access_brand(brand_id));

-- Tablas hijas de content_items / brand_profiles / brand_items / scheduled_posts:
-- se resuelven vía join a la tabla padre en vez de duplicar brand_id.
create policy "members can access brand_profile_versions" on brand_profile_versions
  for all using (brand_profile_id in (
    select id from brand_profiles where user_can_access_brand(brand_id)
  ));

create policy "members can access brand_item_media" on brand_item_media
  for all using (brand_item_id in (
    select id from brand_items where user_can_access_brand(brand_id)
  ));

create policy "members can access content_versions" on content_versions
  for all using (content_item_id in (
    select id from content_items where user_can_access_brand(brand_id)
  ));

create policy "members can access content_assets" on content_assets
  for all using (content_version_id in (
    select cv.id from content_versions cv
    join content_items ci on ci.id = cv.content_item_id
    where user_can_access_brand(ci.brand_id)
  ));

create policy "members can access approvals" on approvals
  for all using (content_item_id in (
    select id from content_items where user_can_access_brand(brand_id)
  ));

create policy "members can access scheduled_posts" on scheduled_posts
  for all using (content_item_id in (
    select id from content_items where user_can_access_brand(brand_id)
  ));

create policy "members can access publication_attempts" on publication_attempts
  for all using (scheduled_post_id in (
    select sp.id from scheduled_posts sp
    join content_items ci on ci.id = sp.content_item_id
    where user_can_access_brand(ci.brand_id)
  ));

create policy "members can access publication_metrics" on publication_metrics
  for all using (scheduled_post_id in (
    select sp.id from scheduled_posts sp
    join content_items ci on ci.id = sp.content_item_id
    where user_can_access_brand(ci.brand_id)
  ));

-- Nivel organización (no brand): costos, créditos, uso, auditoría, suscripción.
create policy "members can read cost_events" on cost_events
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));
create policy "members can read credit_transactions" on credit_transactions
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));
create policy "members can read usage_events" on usage_events
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));
create policy "members can read subscriptions" on subscriptions
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));
create policy "members can read audit_logs" on audit_logs
  for select using (organization_id in (select organization_id from memberships where user_id = auth.uid()));

-- notifications: estrictamente por usuario, no por organización.
create policy "users can access their own notifications" on notifications
  for all using (user_id = auth.uid());

-- Nota: todas las policies de arriba son de lectura/acceso para miembros.
-- Las escrituras desde el cliente (crear campaña, editar Brand DNA, etc.)
-- se acotan más por rol (owner/admin/editor vs. viewer) en Fase 2, cuando
-- haya Server Actions reales escribiendo — el worker (service role) bypasea
-- esto por completo y es responsable de su propia validación de
-- brand_id/organization_id antes de escribir (docs/SECURITY.md).
