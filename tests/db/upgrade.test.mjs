// 本番相当の「既存データがある DB」に 0001 → 0002 → 0003 を順に適用し、既存データが壊れないことを確かめる。
//   node tests/db/upgrade.test.mjs
// 既存のアプリのテーブル(profiles / readings / daily_energy)は migration の外で作られているため、ここで似た形を作る。
// あわせて、よくある名前の関数 public.set_updated_at() が既にある場合も再現する(上書きしないことの確認)。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, as, A, B } from './harness.mjs';

const read = f => readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8').replace(/create extension if not exists pgcrypto;/g, '');
const status = readFileSync(new URL('../../supabase/checks/status.sql', import.meta.url), 'utf8');
const db = await makeDb({ migrations: false });
const run = async f => { try { await db.exec(read(f)); return null; } catch (e) { await db.exec('rollback;').catch(() => {}); return String(e.message); } };
const check = async () => Object.fromEntries((await db.query(status)).rows.map(r => [r['確認項目'], r]));

// ── 既存の本番を再現 ──
await db.exec(`
  create or replace function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
  create table public.profiles (id uuid primary key references auth.users(id), birthday date, main_star text, updated_at timestamptz default now());
  create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
  create table public.readings (user_id uuid, year_month text, main_star text, content jsonb, primary key (user_id, year_month));
  create table public.daily_energy (date date primary key, content jsonb);
  alter table public.profiles enable row level security;
  create policy profiles_own on public.profiles for all using (id = auth.uid());
  insert into public.profiles (id, birthday, main_star) values ('${A}', '1995-04-01', 'star_a'), ('${B}', '1990-01-01', 'star_b');
  insert into public.readings values ('${A}', '2026-11', 'star_a', '{"text":"既存の鑑定"}');
  insert into public.daily_energy values ('2026-11-15', '{"text":"今日"}');
`);
const legacy = async () => JSON.stringify([
  (await db.query(`select id, birthday, main_star from profiles order by id`)).rows,
  (await db.query(`select * from readings`)).rows,
  (await db.query(`select * from daily_energy`)).rows,
]);
const before = await legacy();

// 適用前の確認(読み取り専用)
let c = await check();
assert.equal(c['auth.users がある(Supabase Auth)']['結果'], 'OK');
assert.equal(c['0001 の状態']['結果'], 'OK'); assert.match(c['0001 の状態']['詳細'], /未適用/);
assert.match(c['参考: 既存の public テーブル(LUNARIA の migration 以外)']['詳細'], /daily_energy, profiles, readings/);
assert.equal(await legacy(), before, 'status.sql は何も変えない');

// 0001
assert.equal(await run('0001_mvp_core.sql'), null);
c = await check();
assert.equal(c['0001 の状態']['結果'], 'INFO'); assert.match(c['0001 の状態']['詳細'], /適用済み/);
assert.match(c['0002 の状態']['詳細'], /未適用/);
// 0001 と 0002 の間にアプリが使い始めた場合のデータ(旧 ID の possibility を含む)
const jid = (await as(db, A, `insert into journeys(idempotency_key, goal) values ('j1','A の目標') returning id`)).rows[0].id;
await as(db, A, `insert into discovery_items(idempotency_key, journey_id, kind, content, origin) values ('d1',$1,'possibility','旧カード','ai_hypothesis'), ('d2',$1,'hesitation','迷い','statement')`, [jid]);
await as(db, A, `insert into ai_usage(action, model, ok) values ('mvp_explore_turn','m',true)`);

// 0002
assert.equal(await run('0002_scope_references.sql'), null);
assert.match((await check())['0002 の状態']['詳細'], /適用済み/);

// 0003
assert.equal(await run('0003_history_sync.sql'), null);
c = await check();
assert.match(c['0003 の状態']['詳細'], /適用済み/);
for (const k of ['RLS が有効(作成済みのテーブルすべて)', 'DELETE ポリシーがない(削除は status で表す)', '関数名の衝突がない']) assert.equal(c[k]['結果'], 'OK', k);
assert.ok(!Object.values(c).some(r => r['結果'] === 'NG'), 'NG なし');

// 既存データ・既存の仕組みが壊れていない
assert.equal(await legacy(), before, '既存テーブルのデータは変わらない');
await db.exec(`update profiles set main_star = 'star_a2' where id = '${A}'`); // 既存の set_updated_at() はそのまま動く(上書きされていない)
assert.equal((await db.query(`select main_star from profiles where id = '${A}'`)).rows[0].main_star, 'star_a2');
assert.match((await db.query(`select prosrc from pg_proc where proname = 'set_updated_at'`)).rows[0].prosrc, /new.updated_at = now\(\); return new;/);
const kinds = (await as(db, A, `select kind from discovery_items order by idempotency_key`)).rows.map(r => r.kind);
assert.deepEqual(kinds, ['possibility', 'hesitation'], '0001〜0002 の間のデータが残る(旧 ID も有効)');
await as(db, A, `insert into discovery_items(idempotency_key, journey_id, kind, content, origin) values ('d3',$1,'tradeoff','天秤','ai_hypothesis')`, [jid]);
assert.equal((await as(db, A, `select count(*)::int n from ai_usage`)).rows[0].n, 1);
await as(db, A, `update journeys set goal='更新' where id=$1`, [jid]); // 0001 のトリガー(名前を変えた関数)が動く
assert.equal((await as(db, A, `select version from journeys`)).rows[0].version, 2);

// 二重に実行しても壊れない(エラーで止まり、そのファイルの変更はすべて取り消される)
const snap = async () => JSON.stringify([(await db.query(`select count(*)::int n from pg_tables where schemaname='public'`)).rows, (await db.query(`select count(*)::int n from pg_policies`)).rows, await legacy(), (await as(db, A, `select idempotency_key, kind from discovery_items order by 1`)).rows]);
const s0 = await snap();
for (const f of ['0001_mvp_core.sql', '0002_scope_references.sql', '0003_history_sync.sql']) {
  const e = await run(f);
  // 0001 / 0003 はテーブル作成で止まる。0002 はポリシーを作り直すだけなので通るが、結果は同じ
  if (f === '0002_scope_references.sql') assert.equal(e, null); else assert.ok(e, `${f} の再実行はエラーで止まる`);
  assert.equal(await snap(), s0, `${f} の再実行で何も変わらない`);
}

// 順番を間違えた場合(0001 なしで 0003): エラーで止まり、何も作られない
const db2 = await makeDb({ migrations: false });
let err = null; try { await db2.exec(read('0003_history_sync.sql')); } catch (e) { err = e; await db2.exec('rollback;').catch(() => {}); }
assert.ok(err);
assert.equal((await db2.query(`select count(*)::int n from pg_tables where schemaname='public'`)).rows[0].n, 0, '途中まで作られたテーブルが残らない');

console.log('upgrade (0001→0002→0003 on existing data) tests passed');
