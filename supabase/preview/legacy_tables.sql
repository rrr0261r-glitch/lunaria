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
