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
