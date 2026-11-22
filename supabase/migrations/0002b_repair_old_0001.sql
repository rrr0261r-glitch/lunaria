-- LUNARIA — 0002b: 古い版の 0001 が適用された本番の修復(REVIEW BEFORE APPLYING; not applied by Claude)
-- 0001 → 0002 → 0002b → 0003 → 0004 の順。0002 のあと、0003 の前に1回実行する。何度実行しても結果は同じ。
--
-- 背景
-- ・古い版の 0001(コミット 7471841)は、更新時刻を進める関数を public.set_updated_at() という一般的な名前で作っていた。
--   この名前の関数を既存のアプリ(profiles 等)がすでに使っていた場合、中身が「version 列を +1 する」処理に置き換わり、
--   version 列の無いテーブル(profiles 等)の更新がエラーになる。
-- ・新しい版の 0001 は関数名を public.lunaria_set_updated_at() に変えてある。0003 もこの名前を使う。
--
-- このファイルがすること(古い版の 0001 の跡があるときだけ)
-- 1) public.lunaria_set_updated_at() を作る(新しい版の 0001 と同じ中身。すでにあれば同じ内容で置き換えるだけ)
-- 2) LUNARIA の14テーブルの更新トリガーを、public.set_updated_at() から public.lunaria_set_updated_at() に付け替える
-- 3) public.set_updated_at() の中身が「古い版の 0001 が書いたもの」と完全に同じときだけ、
--    よく使われる形(updated_at だけを進める)に戻す。別の中身(アプリ独自のもの)なら何もしない。
-- 全体を1つのトランザクションで実行する。途中で失敗したら、このファイルの変更はすべて取り消される。
begin;

create or replace function public.lunaria_set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); new.version = old.version + 1; return new; end $$;

do $$
declare
  t text;
  old_fn oid := to_regprocedure('public.set_updated_at()');
begin
  -- 2) LUNARIA のテーブルのトリガーを付け替える(古い関数を使っているものだけ)
  if old_fn is not null then
    foreach t in array array['journeys','explore_sessions','conversation_messages','discovery_items','future_visions','strategy_routes',
                             'action_plans','milestones','action_tasks','reflections','insight_candidates','confirmed_insights',
                             'plan_revisions','activity_events'] loop
      if to_regclass('public.' || t) is not null and exists (
           select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_' || t || '_updated' and tgfoid = old_fn) then
        execute format('drop trigger trg_%1$s_updated on public.%1$I', t);
        execute format('create trigger trg_%1$s_updated before update on public.%1$I for each row execute function public.lunaria_set_updated_at()', t);
      end if;
    end loop;
  end if;

  -- 3) 古い版の 0001 が書いた中身のときだけ、updated_at だけを進める形に戻す
  if old_fn is not null and exists (
       select 1 from pg_proc where oid = old_fn
       and btrim(regexp_replace(prosrc, '\s+', ' ', 'g')) = 'begin new.updated_at = now(); new.version = old.version + 1; return new; end') then
    execute 'create or replace function public.set_updated_at() returns trigger language plpgsql as $f$ begin new.updated_at = now(); return new; end $f$';
  end if;
end $$;

commit;
