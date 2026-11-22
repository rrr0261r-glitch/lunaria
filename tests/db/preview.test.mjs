// プレビュー専用 Supabase の初期設定(supabase/preview/setup_preview.sql)を、まっさらな DB に1回で適用できるか確かめる。
//   node tests/db/preview.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, as, A, B } from './harness.mjs';
import { buildPreviewSql } from '../../supabase/preview/build.mjs';

const file = readFileSync(new URL('../../supabase/preview/setup_preview.sql', import.meta.url), 'utf8');
const lf = s => s.replace(/\r\n/g, '\n'); // 改行コードの違い(Windows の取り出し)は無視する
assert.equal(lf(file), lf(buildPreviewSql()), 'setup_preview.sql is stale: run `node supabase/preview/build.mjs`');

const db = await makeDb({ migrations: false });
await db.exec(file.replace(/create extension if not exists pgcrypto;/g, ''));

// status.sql: すべて適用済み・NG なし
const status = readFileSync(new URL('../../supabase/checks/status.sql', import.meta.url), 'utf8');
const c = Object.fromEntries((await db.query(status)).rows.map(r => [r['確認項目'], r]));
assert.ok(!Object.values(c).some(r => r['結果'] === 'NG'), JSON.stringify(Object.values(c).filter(r => r['結果'] === 'NG')));
for (const k of ['0001 の状態', '0002 の状態', '0003 の状態', '0004 の状態(Journey を古い版で上書きしない)']) assert.match(c[k]['詳細'], /適用済み/, k);

// 既存アプリの画面が使う形で読み書きできる
await as(db, A, `insert into profiles(id, birthday, main_star, destiny_number, soul_age, element, engine_version) values ($1, '1995-04-01', 'star', 3, 'young', 'water', 'v1')
                  on conflict (id) do update set main_star = excluded.main_star`, [A]);
await as(db, A, `insert into profiles(id, main_star) values ($1, 'star2') on conflict (id) do update set main_star = excluded.main_star`, [A]);
assert.equal((await as(db, A, `select main_star from profiles`)).rows[0].main_star, 'star2');
assert.equal((await as(db, B, `select * from profiles`)).rows.length, 0, 'profiles: other users cannot read');
await db.exec(`set role anon; select set_config('request.jwt.claim.sub','',false);`);
await db.query(`insert into readings(user_id, year_month, main_star, content) values ($1, '2026-11', 'star', '{"t":1}') on conflict (user_id, year_month) do update set content = excluded.content`, [A]);
await db.query(`insert into daily_energy(date, content) values ('2026-11-22', '{"t":1}') on conflict (date) do update set content = excluded.content`);
assert.equal((await db.query(`select count(*)::int n from daily_energy`)).rows[0].n, 1);
await db.exec('reset role;');

// LUNARIA の同期(Journey の古い版で上書きしない)も動く
const up = (at, title) => as(db, A, `insert into journeys(idempotency_key, payload) values ('j1', $1) on conflict (user_id, idempotency_key) do update set payload = excluded.payload returning id`,
  [JSON.stringify({ client_updated_at: at, summary: { title } })]);
assert.equal((await up('2026-11-22T10:00:00Z', 'new')).rows.length, 1);
assert.equal((await up('2026-11-22T09:00:00Z', 'old')).rows.length, 0);

console.log('preview setup tests passed');
