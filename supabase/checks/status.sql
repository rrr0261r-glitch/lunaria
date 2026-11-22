-- LUNARIA: 適用前の確認・適用状況の確認(読み取り専用。何も変更しない)
-- Supabase の SQL Editor に貼り付けて Run。結果は1つの表で出る。
--   result: OK = 問題なし / NG = 止まって確認が必要 / INFO = 参考情報
-- 適用前・0001 のあと・0002 のあと・0003 のあと・0004 のあと、のそれぞれで実行してよい。

with
expected(name, mig) as (values
  ('journeys','0001'),('explore_sessions','0001'),('conversation_messages','0001'),('discovery_items','0001'),('future_visions','0001'),
  ('strategy_routes','0001'),('action_plans','0001'),('milestones','0001'),('action_tasks','0001'),('reflections','0001'),
  ('insight_candidates','0001'),('confirmed_insights','0001'),('plan_revisions','0001'),('activity_events','0001'),('ai_usage','0001'),
  ('journal_entries','0003'),('journal_revisions','0003'),('reflect_entries','0003'),('history_hypotheses','0003'),('held_revisits','0003')),
present as (select e.name, e.mig, to_regclass('public.' || e.name) is not null as ok from expected e),
s as (
  select
    (select count(*) from present where mig = '0001' and ok) as t1,
    (select count(*) from present where mig = '0003' and ok) as t3,
    exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'explore_sessions' and policyname = 'explore_sessions_insert'
            and coalesce(with_check, '') like '%journeys%') as p2,
    exists (select 1 from pg_constraint where conname = 'discovery_items_kind_check' and pg_get_constraintdef(oid) like '%tradeoff%') as k3
),
checks(ord, item, result, detail) as (
  select 1, 'auth.users がある(Supabase Auth)', case when to_regclass('auth.users') is not null then 'OK' else 'NG' end, ''
  union all
  select 2, 'auth.uid() がある', case when exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth' and p.proname = 'uid') then 'OK' else 'NG' end, ''
  union all
  select 3, 'gen_random_uuid() が使える', case when exists (select 1 from pg_proc where proname = 'gen_random_uuid') then 'OK' else 'NG' end, ''
  union all
  select 4, '0001 の状態', case when t1 = 0 then 'OK' when t1 = 15 then 'INFO' else 'NG' end,
         case when t1 = 0 then '未適用(これから 0001 を実行できる)' when t1 = 15 then '適用済み(0001 は再実行しない)' else '一部のテーブルだけ存在: ' || (select string_agg(name, ', ') from present where mig = '0001' and ok) end
  from s
  union all
  select 5, '0002 の状態', 'INFO', case when p2 then '適用済み' when t1 = 15 then '未適用(0001 のあとに実行)' else '0001 のあとに実行' end from s
  union all
  select 6, '0003 の状態', case when t3 = 0 or (t3 = 5 and k3) then (case when t3 = 5 then 'INFO' else 'OK' end) else 'NG' end,
         case when t3 = 0 then '未適用(0002 のあとに実行)' when t3 = 5 and k3 then '適用済み' else '一部だけ存在: ' || (select string_agg(name, ', ') from present where mig = '0003' and ok) end
  from s
  union all
  select 6.5, '0004 の状態(Journey を古い版で上書きしない)', 'INFO',
         case when exists (select 1 from pg_trigger where tgname = 'trg_journeys_a_keep_newer' and not tgisinternal) then '適用済み'
              when (select t1 from s) = 15 then '未適用(0003 のあとに実行)' else '0003 のあとに実行' end
  union all
  select 7, '関数名の衝突がない', case when (select count(*) from present where ok) = 0
           and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('lunaria_set_updated_at', 'lunaria_keep_newer_client_version'))
         then 'NG' else 'OK' end, '未適用なのに lunaria_ の関数がある場合は NG(別の作業の残り)'
  union all
  select 7.5, '古い版の 0001 の跡がない(set_updated_at の上書き)',
         case when o.found then 'NG' else 'OK' end,
         case when o.found then '0002b_repair_old_0001.sql を実行してください。この関数を使っているテーブル: ' ||
           coalesce((select string_agg(distinct c.relname, ', ') from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
                     where tg.tgfoid = to_regprocedure('public.set_updated_at()') and not tg.tgisinternal), '(なし)')
              else '' end
  from (select exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'set_updated_at'
          and btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g')) = 'begin new.updated_at = now(); new.version = old.version + 1; return new; end') as found) o
  union all
  select 8, 'RLS が有効(作成済みのテーブルすべて)', case when exists (select 1 from present p join pg_tables t on t.schemaname = 'public' and t.tablename = p.name where not t.rowsecurity) then 'NG' else 'OK' end,
         coalesce((select string_agg(p.name, ', ') from present p join pg_tables t on t.schemaname = 'public' and t.tablename = p.name where not t.rowsecurity), '')
  union all
  select 9, 'DELETE ポリシーがない(削除は status で表す)', case when exists (select 1 from pg_policies pp join present p on p.name = pp.tablename where pp.schemaname = 'public' and pp.cmd in ('DELETE', 'ALL')) then 'NG' else 'OK' end, ''
  union all
  select 10, '参考: 既存の public テーブル(LUNARIA の migration 以外)', 'INFO',
         coalesce((select string_agg(tablename, ', ' order by tablename) from pg_tables where schemaname = 'public' and tablename not in (select name from expected)), '(なし)')
  union all
  select 11, '参考: 既存テーブルの行数(変化がないことの確認用)', 'INFO',
         coalesce((select string_agg(relname || '=' || n_live_tup, ', ' order by relname) from pg_stat_user_tables where schemaname = 'public' and relname not in (select name from expected)), '(なし)')
  union all
  select 12, '参考: PostgreSQL のバージョン', 'INFO', current_setting('server_version')
)
select item as "確認項目", result as "結果", detail as "詳細" from checks order by ord;
