-- LUNARIA MVP v1.0 — Phase 1: core tables (REVIEW BEFORE APPLYING; not applied by Claude)
-- ・全テーブルで RLS を有効化し、自分の行だけ SELECT/INSERT/UPDATE 可。
-- ・DELETE ポリシーは作らない(取り消しは status で表す。履歴は消さない)。
-- ・idempotency_key で同一操作の二重保存を防ぐ。
-- ・status は 'draft'(未確定) / 'confirmed'(確定) / 'held'(保留) / 'deleted'(本人が削除済み・行は残す) / 'archived'
-- 全体を1つのトランザクションで実行する。途中で失敗したら、このファイルの変更はすべて取り消される。
begin;
create extension if not exists pgcrypto;

create or replace function public.lunaria_set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); new.version = old.version + 1; return new; end $$;

create table public.journeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  goal text, deadline date, challenge_level text check (challenge_level in ('own_pace','steady','serious')), weekly_hours numeric, observation_days int not null default 14, chosen_route_id uuid, next_reflection_on date,
  unique (user_id, idempotency_key)
);
create index on public.journeys (user_id);
create trigger trg_journeys_updated before update on public.journeys for each row execute function public.lunaria_set_updated_at();
alter table public.journeys enable row level security;
create policy journeys_select on public.journeys for select using (user_id = auth.uid());
create policy journeys_insert on public.journeys for insert with check (user_id = auth.uid());
create policy journeys_update on public.journeys for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.explore_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  theme text,
  unique (user_id, idempotency_key)
);
create index on public.explore_sessions (user_id);
create trigger trg_explore_sessions_updated before update on public.explore_sessions for each row execute function public.lunaria_set_updated_at();
alter table public.explore_sessions enable row level security;
create policy explore_sessions_select on public.explore_sessions for select using (user_id = auth.uid());
create policy explore_sessions_insert on public.explore_sessions for insert with check (user_id = auth.uid());
create policy explore_sessions_update on public.explore_sessions for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  session_id uuid references explore_sessions(id), role text not null check (role in ('user','ai')), content text not null,
  unique (user_id, idempotency_key)
);
create index on public.conversation_messages (user_id);
create trigger trg_conversation_messages_updated before update on public.conversation_messages for each row execute function public.lunaria_set_updated_at();
alter table public.conversation_messages enable row level security;
create policy conversation_messages_select on public.conversation_messages for select using (user_id = auth.uid());
create policy conversation_messages_insert on public.conversation_messages for insert with check (user_id = auth.uid());
create policy conversation_messages_update on public.conversation_messages for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.discovery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  kind text not null check (kind in ('wish','constraint','hesitation','unconfirmed','possibility')), content text not null, origin text not null check (origin in ('statement','summary','ai_hypothesis')),
  unique (user_id, idempotency_key)
);
create index on public.discovery_items (user_id);
create trigger trg_discovery_items_updated before update on public.discovery_items for each row execute function public.lunaria_set_updated_at();
alter table public.discovery_items enable row level security;
create policy discovery_items_select on public.discovery_items for select using (user_id = auth.uid());
create policy discovery_items_insert on public.discovery_items for insert with check (user_id = auth.uid());
create policy discovery_items_update on public.discovery_items for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.future_visions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  content text not null,
  unique (user_id, idempotency_key)
);
create index on public.future_visions (user_id);
create trigger trg_future_visions_updated before update on public.future_visions for each row execute function public.lunaria_set_updated_at();
alter table public.future_visions enable row level security;
create policy future_visions_select on public.future_visions for select using (user_id = auth.uid());
create policy future_visions_insert on public.future_visions for insert with check (user_id = auth.uid());
create policy future_visions_update on public.future_visions for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.strategy_routes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  vision_id uuid references future_visions(id), position int,
  unique (user_id, idempotency_key)
);
create index on public.strategy_routes (user_id);
create trigger trg_strategy_routes_updated before update on public.strategy_routes for each row execute function public.lunaria_set_updated_at();
alter table public.strategy_routes enable row level security;
create policy strategy_routes_select on public.strategy_routes for select using (user_id = auth.uid());
create policy strategy_routes_insert on public.strategy_routes for insert with check (user_id = auth.uid());
create policy strategy_routes_update on public.strategy_routes for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.action_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  route_id uuid references strategy_routes(id),
  unique (user_id, idempotency_key)
);
create index on public.action_plans (user_id);
create trigger trg_action_plans_updated before update on public.action_plans for each row execute function public.lunaria_set_updated_at();
alter table public.action_plans enable row level security;
create policy action_plans_select on public.action_plans for select using (user_id = auth.uid());
create policy action_plans_insert on public.action_plans for insert with check (user_id = auth.uid());
create policy action_plans_update on public.action_plans for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  plan_id uuid references action_plans(id), title text not null, due_on date, position int,
  unique (user_id, idempotency_key)
);
create index on public.milestones (user_id);
create trigger trg_milestones_updated before update on public.milestones for each row execute function public.lunaria_set_updated_at();
alter table public.milestones enable row level security;
create policy milestones_select on public.milestones for select using (user_id = auth.uid());
create policy milestones_insert on public.milestones for insert with check (user_id = auth.uid());
create policy milestones_update on public.milestones for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.action_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  plan_id uuid references action_plans(id), milestone_id uuid references milestones(id), title text not null, due_on date, priority int, position int, is_first_action boolean not null default false,
  unique (user_id, idempotency_key)
);
create index on public.action_tasks (user_id);
create trigger trg_action_tasks_updated before update on public.action_tasks for each row execute function public.lunaria_set_updated_at();
alter table public.action_tasks enable row level security;
create policy action_tasks_select on public.action_tasks for select using (user_id = auth.uid());
create policy action_tasks_insert on public.action_tasks for insert with check (user_id = auth.uid());
create policy action_tasks_update on public.action_tasks for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  task_id uuid references action_tasks(id), execution text check (execution in ('done','partial','not_started','other_action')), note text,
  unique (user_id, idempotency_key)
);
create index on public.reflections (user_id);
create trigger trg_reflections_updated before update on public.reflections for each row execute function public.lunaria_set_updated_at();
alter table public.reflections enable row level security;
create policy reflections_select on public.reflections for select using (user_id = auth.uid());
create policy reflections_insert on public.reflections for insert with check (user_id = auth.uid());
create policy reflections_update on public.reflections for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.insight_candidates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  content text not null,
  unique (user_id, idempotency_key)
);
create index on public.insight_candidates (user_id);
create trigger trg_insight_candidates_updated before update on public.insight_candidates for each row execute function public.lunaria_set_updated_at();
alter table public.insight_candidates enable row level security;
create policy insight_candidates_select on public.insight_candidates for select using (user_id = auth.uid());
create policy insight_candidates_insert on public.insight_candidates for insert with check (user_id = auth.uid());
create policy insight_candidates_update on public.insight_candidates for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.confirmed_insights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  candidate_id uuid references insight_candidates(id), content text not null,
  unique (user_id, idempotency_key)
);
create index on public.confirmed_insights (user_id);
create trigger trg_confirmed_insights_updated before update on public.confirmed_insights for each row execute function public.lunaria_set_updated_at();
alter table public.confirmed_insights enable row level security;
create policy confirmed_insights_select on public.confirmed_insights for select using (user_id = auth.uid());
create policy confirmed_insights_insert on public.confirmed_insights for insert with check (user_id = auth.uid());
create policy confirmed_insights_update on public.confirmed_insights for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.plan_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  plan_id uuid references action_plans(id), reason text,
  unique (user_id, idempotency_key)
);
create index on public.plan_revisions (user_id);
create trigger trg_plan_revisions_updated before update on public.plan_revisions for each row execute function public.lunaria_set_updated_at();
alter table public.plan_revisions enable row level security;
create policy plan_revisions_select on public.plan_revisions for select using (user_id = auth.uid());
create policy plan_revisions_insert on public.plan_revisions for insert with check (user_id = auth.uid());
create policy plan_revisions_update on public.plan_revisions for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  journey_id uuid references public.journeys(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  event_type text not null,
  unique (user_id, idempotency_key)
);
create index on public.activity_events (user_id);
create trigger trg_activity_events_updated before update on public.activity_events for each row execute function public.lunaria_set_updated_at();
alter table public.activity_events enable row level security;
create policy activity_events_select on public.activity_events for select using (user_id = auth.uid());
create policy activity_events_insert on public.activity_events for insert with check (user_id = auth.uid());
create policy activity_events_update on public.activity_events for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- AI 使用量(費用の観測用)。本人の行だけ見える。書き込みはサーバー(ユーザーのセッション)から。
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  action text not null,
  model text not null,
  input_tokens int,
  output_tokens int,
  ok boolean not null,
  error_kind text
);
alter table public.ai_usage enable row level security;
create policy ai_usage_select on public.ai_usage for select using (user_id = auth.uid());
create policy ai_usage_insert on public.ai_usage for insert with check (user_id = auth.uid());

commit;
