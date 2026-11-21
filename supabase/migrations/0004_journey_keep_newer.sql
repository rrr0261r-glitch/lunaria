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
