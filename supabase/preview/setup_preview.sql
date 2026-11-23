-- LUNARIA — プレビュー専用 Supabase の初期設定(この1ファイルを SQL Editor に貼り付けて1回 Run)
-- ※ 本番には実行しない。自動生成: node supabase/preview/build.mjs(直接編集しない)
-- 中身: legacy_tables.sql → 0001_mvp_core.sql → 0002_scope_references.sql → 0003_history_sync.sql → 0004_journey_keep_newer.sql → grants.sql

-- ════════ legacy_tables.sql ════════
-- LUNARIA — プレビュー専用: migration の外で作られていた既存アプリのテーブル(profiles / readings / daily_energy)
-- ※ 本番には実行しない(本番には同じ名前のテーブルがすでにある)。
-- 本番の正確な定義は手元に無いため、アプリのコード(lib/auth.ts, app/api/reading, app/api/daily, app/reflection)が
-- 使う列から作っている。プレビューで既存の画面(星読み・今日・月の振り返り)が動けばよい、という目的のもの。
begin;

-- プロフィール(本人の行だけ読み書きできる)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  birthday date,
  main_star text, sub_star text, hidden_star text,
  destiny_number int, soul_age text, element text,
  engine_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_select on public.profiles for select using (id = auth.uid());
create policy profiles_insert on public.profiles for insert with check (id = auth.uid());
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- 月ごとの星読みのキャッシュ。サーバーの API が匿名キー(ログイン情報なし)で読み書きするため、プレビューでは制限しない
create table if not exists public.readings (
  user_id uuid not null,
  year_month text not null,
  main_star text,
  content jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, year_month)
);
alter table public.readings enable row level security;
drop policy if exists readings_preview_all on public.readings;
create policy readings_preview_all on public.readings for all to anon, authenticated using (true) with check (true);

-- 今日のキャッシュ(全員共通・1日1件)。サーバーの API が匿名キーで読み書きする
create table if not exists public.daily_energy (
  date date primary key,
  content jsonb,
  created_at timestamptz not null default now()
);
alter table public.daily_energy enable row level security;
drop policy if exists daily_energy_preview_all on public.daily_energy;
create policy daily_energy_preview_all on public.daily_energy for all to anon, authenticated using (true) with check (true);

commit;

-- ════════ 0001_mvp_core.sql ════════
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

-- ════════ 0002_scope_references.sql ════════
-- LUNARIA MVP v1.0 — 0002: 他人の行を参照する行を作れないようにする(REVIEW BEFORE APPLYING; not applied by Claude)
-- 0001 では user_id の一致だけを確認していたため、他人の journey_id などを指定した行を自分名義で作れた。
-- insert / update の WITH CHECK で、参照先(journey_id と各親テーブル)が「自分の行」であることも確認する。
-- 参照先の存在確認は RLS の下で実行されるため、他人の行は見えず、条件を満たさない。
-- 0001 適用後に1回だけ実行する。ポリシーを作り直すだけで、データは変わらない。
-- 全体を1つのトランザクションで実行する。途中で失敗したら、このファイルの変更はすべて取り消される。
begin;
drop policy explore_sessions_insert on public.explore_sessions;
drop policy explore_sessions_update on public.explore_sessions;
create policy explore_sessions_insert on public.explore_sessions for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy explore_sessions_update on public.explore_sessions for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy conversation_messages_insert on public.conversation_messages;
drop policy conversation_messages_update on public.conversation_messages;
create policy conversation_messages_insert on public.conversation_messages for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (session_id is null or exists (select 1 from public.explore_sessions p where p.id = session_id)));
create policy conversation_messages_update on public.conversation_messages for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (session_id is null or exists (select 1 from public.explore_sessions p where p.id = session_id)));

drop policy discovery_items_insert on public.discovery_items;
drop policy discovery_items_update on public.discovery_items;
create policy discovery_items_insert on public.discovery_items for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy discovery_items_update on public.discovery_items for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy future_visions_insert on public.future_visions;
drop policy future_visions_update on public.future_visions;
create policy future_visions_insert on public.future_visions for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy future_visions_update on public.future_visions for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy strategy_routes_insert on public.strategy_routes;
drop policy strategy_routes_update on public.strategy_routes;
create policy strategy_routes_insert on public.strategy_routes for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (vision_id is null or exists (select 1 from public.future_visions p where p.id = vision_id)));
create policy strategy_routes_update on public.strategy_routes for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (vision_id is null or exists (select 1 from public.future_visions p where p.id = vision_id)));

drop policy action_plans_insert on public.action_plans;
drop policy action_plans_update on public.action_plans;
create policy action_plans_insert on public.action_plans for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (route_id is null or exists (select 1 from public.strategy_routes p where p.id = route_id)));
create policy action_plans_update on public.action_plans for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (route_id is null or exists (select 1 from public.strategy_routes p where p.id = route_id)));

drop policy milestones_insert on public.milestones;
drop policy milestones_update on public.milestones;
create policy milestones_insert on public.milestones for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));
create policy milestones_update on public.milestones for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));

drop policy action_tasks_insert on public.action_tasks;
drop policy action_tasks_update on public.action_tasks;
create policy action_tasks_insert on public.action_tasks for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id))
    and (milestone_id is null or exists (select 1 from public.milestones p where p.id = milestone_id)));
create policy action_tasks_update on public.action_tasks for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id))
    and (milestone_id is null or exists (select 1 from public.milestones p where p.id = milestone_id)));

drop policy reflections_insert on public.reflections;
drop policy reflections_update on public.reflections;
create policy reflections_insert on public.reflections for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (task_id is null or exists (select 1 from public.action_tasks p where p.id = task_id)));
create policy reflections_update on public.reflections for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (task_id is null or exists (select 1 from public.action_tasks p where p.id = task_id)));

drop policy insight_candidates_insert on public.insight_candidates;
drop policy insight_candidates_update on public.insight_candidates;
create policy insight_candidates_insert on public.insight_candidates for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy insight_candidates_update on public.insight_candidates for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy confirmed_insights_insert on public.confirmed_insights;
drop policy confirmed_insights_update on public.confirmed_insights;
create policy confirmed_insights_insert on public.confirmed_insights for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (candidate_id is null or exists (select 1 from public.insight_candidates p where p.id = candidate_id)));
create policy confirmed_insights_update on public.confirmed_insights for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (candidate_id is null or exists (select 1 from public.insight_candidates p where p.id = candidate_id)));

drop policy plan_revisions_insert on public.plan_revisions;
drop policy plan_revisions_update on public.plan_revisions;
create policy plan_revisions_insert on public.plan_revisions for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));
create policy plan_revisions_update on public.plan_revisions for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));

drop policy activity_events_insert on public.activity_events;
drop policy activity_events_update on public.activity_events;
create policy activity_events_insert on public.activity_events for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy activity_events_update on public.activity_events for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

commit;

-- ════════ 0003_history_sync.sql ════════
-- LUNARIA — 0003: Journal / Reflect / 仮説 / 保留への考え のクラウド同期 + Discovery の5分類(REVIEW BEFORE APPLYING; not applied by Claude)
-- 0001 → 0002 → 0003 の順に1回だけ実行する。既存の行は変更しない(制約とポリシーの追加のみ)。
--
-- 方針(0001 と同じ)
-- ・全テーブルで RLS。自分の行だけ SELECT / INSERT / UPDATE できる。DELETE ポリシーは作らない(削除は status='deleted')。
-- ・idempotency_key = 端末側の安定した id。(user_id, idempotency_key) が一意なので、再送しても重複しない。
-- ・client_updated_at = 端末でその版が作られた時刻。古い版で新しい版を上書きしない(keep_newer トリガー)。
--   これにより、別端末の古いデータや再送で「訂正・削除」が巻き戻らない。
-- ・journal_revisions は追記専用(UPDATE ポリシーなし)。訂正前の版を消さない。
-- 全体を1つのトランザクションで実行する。途中で失敗したら、このファイルの変更はすべて取り消される。
begin;
-- 更新時刻を進める関数(新しい版の 0001 と同じ。古い版の 0001 が適用された本番にはこの名前が無いため、ここでも用意する)
create or replace function public.lunaria_set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); new.version = old.version + 1; return new; end $$;
-- ── Discovery: 天秤(tradeoff)を追加。旧 ID(possibility)は過去の行のために残す ──
alter table public.discovery_items drop constraint if exists discovery_items_kind_check;
alter table public.discovery_items add constraint discovery_items_kind_check
  check (kind in ('wish','constraint','hesitation','tradeoff','unconfirmed','possibility'));

-- ── 古い版で上書きしない ──
create or replace function public.lunaria_keep_newer_client_version() returns trigger language plpgsql as $$
begin
  if old.client_updated_at is not null and new.client_updated_at is not null and new.client_updated_at < old.client_updated_at then
    return null; -- この行の更新を取りやめる(新しい版を守る)
  end if;
  return new;
end $$;

-- ── Journal(1日 = 1行。idempotency_key = 'journal:YYYY-MM-DD') ──
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'confirmed' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text default 'user_statement' check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz,
  entry_date date not null,
  content jsonb not null default '{}'::jsonb,
  unique (user_id, idempotency_key)
);

-- ── Journal の変更履歴(追記専用) ──
create table public.journal_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'archived' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text default 'user_statement' check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz,
  entry_date date not null,
  unique (user_id, idempotency_key)
);

-- ── Reflect(本人の自由記述) ──
create table public.reflect_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'confirmed' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text default 'user_statement' check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz,
  content text not null,
  unique (user_id, idempotency_key)
);

-- ── 仮説(Reflect / Discovery)。AIの文(content)と本人の書き直し(user_text)を分けて持つ ──
create table public.history_hypotheses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'draft' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text default 'ai_hypothesis' check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz,
  hyp_key text not null,
  kind text not null check (kind in ('theme','tension','reflect')),
  content text not null,
  user_text text,
  hyp_status text not null check (hyp_status in ('proposed','confirmed','held','rejected')),
  evidence jsonb not null default '[]'::jsonb,
  unique (user_id, idempotency_key)
);

-- ── 保留したことへの「いまの考え」(追記) ──
create table public.held_revisits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'confirmed' check (status in ('draft','confirmed','held','deleted','archived')),
  source_type text default 'user_statement' check (source_type in ('user_statement','ai_summary','ai_hypothesis','external_unverified','external_verified')),
  source_reference jsonb,
  confirmed_at timestamptz,
  version int not null default 1,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz,
  target_id text not null,
  content text not null,
  unique (user_id, idempotency_key)
);

-- ── 共通: インデックス・トリガー・RLS ──
create index on public.journal_entries (user_id);
create index on public.journal_revisions (user_id);
create index on public.reflect_entries (user_id);
create index on public.history_hypotheses (user_id);
create index on public.held_revisits (user_id);

-- keep_newer を先に(トリガーは名前順に動く)。取りやめた更新では version も上がらない
create trigger trg_journal_entries_a_keep_newer before update on public.journal_entries for each row execute function public.lunaria_keep_newer_client_version();
create trigger trg_reflect_entries_a_keep_newer before update on public.reflect_entries for each row execute function public.lunaria_keep_newer_client_version();
create trigger trg_history_hypotheses_a_keep_newer before update on public.history_hypotheses for each row execute function public.lunaria_keep_newer_client_version();
create trigger trg_held_revisits_a_keep_newer before update on public.held_revisits for each row execute function public.lunaria_keep_newer_client_version();
create trigger trg_journal_entries_updated before update on public.journal_entries for each row execute function public.lunaria_set_updated_at();
create trigger trg_reflect_entries_updated before update on public.reflect_entries for each row execute function public.lunaria_set_updated_at();
create trigger trg_history_hypotheses_updated before update on public.history_hypotheses for each row execute function public.lunaria_set_updated_at();
create trigger trg_held_revisits_updated before update on public.held_revisits for each row execute function public.lunaria_set_updated_at();

alter table public.journal_entries enable row level security;
create policy journal_entries_select on public.journal_entries for select using (user_id = auth.uid());
create policy journal_entries_insert on public.journal_entries for insert with check (user_id = auth.uid());
create policy journal_entries_update on public.journal_entries for update using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.journal_revisions enable row level security;
create policy journal_revisions_select on public.journal_revisions for select using (user_id = auth.uid());
create policy journal_revisions_insert on public.journal_revisions for insert with check (user_id = auth.uid());
-- UPDATE ポリシーなし: 訂正前の版は書き換えられない

alter table public.reflect_entries enable row level security;
create policy reflect_entries_select on public.reflect_entries for select using (user_id = auth.uid());
create policy reflect_entries_insert on public.reflect_entries for insert with check (user_id = auth.uid());
create policy reflect_entries_update on public.reflect_entries for update using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.history_hypotheses enable row level security;
create policy history_hypotheses_select on public.history_hypotheses for select using (user_id = auth.uid());
create policy history_hypotheses_insert on public.history_hypotheses for insert with check (user_id = auth.uid());
create policy history_hypotheses_update on public.history_hypotheses for update using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.held_revisits enable row level security;
create policy held_revisits_select on public.held_revisits for select using (user_id = auth.uid());
create policy held_revisits_insert on public.held_revisits for insert with check (user_id = auth.uid());
create policy held_revisits_update on public.held_revisits for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── AI 回数制限のための数え上げを速くする ──
create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at);

commit;

-- ════════ 0004_journey_keep_newer.sql ════════
-- LUNARIA — 0004: Journey を古い版で上書きしない(REVIEW BEFORE APPLYING; not applied by Claude)
-- 0001 → 0002 → 0003 → 0004 の順に1回だけ実行する。既存の行・列・ポリシーは変更しない(関数とトリガーの追加のみ)。
--
-- 背景
-- ・My Journey(別の端末で過去の Journey を見る・再開する)のため、端末は journeys.payload に
--   summary(一覧用)・snapshot(全体)・client_updated_at(端末でその版が作られた時刻)を入れて送る。
-- ・古い端末や再送が、別の端末で進めた新しい版を上書きしないよう、client_updated_at が古い更新は取りやめる。
--   (0003 の keep_newer と同じ考え方。列は増やさず payload の値で比べる)
-- ・更新を取りやめたとき、アプリには0行が返る → アプリはクラウドの新しい版を取り込む(どちらの版も消さない)。
-- ・client_updated_at が無い行(この変更より前の同期)や、無い更新は、今まで通り更新する。
-- 全体を1つのトランザクションで実行する。途中で失敗したら、このファイルの変更はすべて取り消される。
begin;

create or replace function public.lunaria_keep_newer_journey() returns trigger language plpgsql as $$
declare
  old_at timestamptz;
  new_at timestamptz;
begin
  begin
    old_at := nullif(old.payload ->> 'client_updated_at', '')::timestamptz;
    new_at := nullif(new.payload ->> 'client_updated_at', '')::timestamptz;
  exception when others then
    return new; -- 時刻として読めない値なら比べない(今まで通り更新)
  end;
  if old_at is not null and new_at is not null and new_at < old_at then
    return null; -- この行の更新を取りやめる(新しい版を守る)
  end if;
  return new;
end $$;

-- 名前の順にトリガーが動くため、updated_at / version を進める trg_journeys_updated より先(_a_)に置く
drop trigger if exists trg_journeys_a_keep_newer on public.journeys;
create trigger trg_journeys_a_keep_newer before update on public.journeys
  for each row execute function public.lunaria_keep_newer_journey();

commit;

-- ════════ grants.sql ════════
-- LUNARIA — プレビュー専用: アプリ(anon キー / ログイン中のユーザー)がテーブルを使えるようにする許可(GRANT)
-- 新しく作った Supabase プロジェクトでは、SQL で作ったテーブルにこの許可が自動で付かないことがある
-- (付いていないと、アプリからの読み書きが「permission denied」(42501)になる)。
-- ・読む / 作る / 更新する だけを許可する(削除は許可しない。LUNARIA は削除を status で表す)
-- ・だれの行を読めるか・書けるかは、これまでどおり RLS のポリシーが決める(許可を付けても他人の行は見えない)
-- ・何度実行しても同じ
begin;
grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to anon, authenticated;
-- これから SQL で足すテーブルにも同じ許可を付ける
alter default privileges in schema public grant select, insert, update on tables to anon, authenticated;
commit;
