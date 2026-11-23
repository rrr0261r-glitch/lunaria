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
