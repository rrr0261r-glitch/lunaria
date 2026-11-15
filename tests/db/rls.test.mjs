import assert from 'node:assert/strict';
import { makeDb, as, asErr, A, B } from './harness.mjs';

const db = await makeDb();
const TABLES = (await db.query(`select tablename from pg_tables where schemaname='public' order by 1`)).rows.map(r => r.tablename);
assert.equal(TABLES.length, 20, '20 tables (0001: 15 + 0003: 5)');
// 全テーブルで RLS 有効
const rls = (await db.query(`select tablename, rowsecurity from pg_tables where schemaname='public'`)).rows;
assert.ok(rls.every(r => r.rowsecurity), 'RLS on all');
// DELETE ポリシーは存在しない
const del = (await db.query(`select tablename from pg_policies where schemaname='public' and cmd in ('DELETE','ALL')`)).rows;
assert.equal(del.length, 0, 'no delete/all policy');

// Aが journey を作る(user_id は auth.uid() が自動で入る)
const j = (await as(db, A, `insert into journeys(idempotency_key, goal) values ('k1','A の目標') returning id, user_id`)).rows[0];
assert.equal(j.user_id, A);
// Bからは見えない / 更新できない / 削除できない
assert.equal((await as(db, B, `select * from journeys`)).rows.length, 0, 'B cannot read A');
assert.equal((await as(db, B, `update journeys set goal='x' where id=$1 returning id`, [j.id])).rows.length, 0, 'B cannot update A');
await as(db, B, `delete from journeys where id=$1`, [j.id]);
await as(db, A, `delete from journeys where id=$1`, [j.id]);
assert.equal((await as(db, A, `select * from journeys`)).rows.length, 1, 'nobody can delete (no policy)');
// Bは A 名義の行を作れない
const e1 = await asErr(db, B, `insert into journeys(user_id, idempotency_key) values ($1,'k2')`, [A]);
assert.match(e1 ?? '', /row-level security/, 'B cannot insert as A');
// Aは自分の行を B に付け替えられない
const e2 = await asErr(db, A, `update journeys set user_id=$1 where id=$2`, [B, j.id]);
assert.match(e2 ?? '', /row-level security/, 'cannot reassign owner');
// 未ログイン(anon, uid なし)は何も見えず、書けない
await db.exec(`set role anon; select set_config('request.jwt.claim.sub','',false);`);
assert.equal((await db.query(`select * from journeys`)).rows.length, 0);
let anonErr = null; try { await db.query(`insert into journeys(idempotency_key) values ('k3')`); } catch (e) { anonErr = String(e.message); }
await db.exec('reset role;');
assert.ok(anonErr, 'anon cannot insert');
// 冪等: 同じキーの upsert は1行のまま(更新される)・version が増える
for (const goal of ['v1', 'v2']) await as(db, A, `insert into journeys(idempotency_key, goal) values ('k1',$1) on conflict (user_id, idempotency_key) do update set goal=excluded.goal`, [goal]);
const rows = (await as(db, A, `select goal, version from journeys`)).rows;
assert.equal(rows.length, 1); assert.equal(rows[0].goal, 'v2'); assert.ok(rows[0].version >= 2, 'version bumps');
// 別ユーザーが同じ idempotency_key を使っても衝突しない
await as(db, B, `insert into journeys(idempotency_key) values ('k1')`);
assert.equal((await as(db, B, `select * from journeys`)).rows.length, 1);
// ai_usage も本人だけ
await as(db, A, `insert into ai_usage(action, model, ok) values ('x','m',true)`);
assert.equal((await as(db, B, `select * from ai_usage`)).rows.length, 0);
// 他人の journey_id を指定した行の作成(0001 の時点では通ってしまうことの確認 → 0002 で塞ぐ)
const jid = (await as(db, A, `select id from journeys`)).rows[0].id;
const cross = await asErr(db, B, `insert into discovery_items(journey_id, kind, content, origin, idempotency_key) values ($1,'wish','x','statement','c1')`, [jid]);
console.log('cross-user journey_id insert:', cross ? 'BLOCKED' : 'ALLOWED');
assert.ok(cross, 'cross-user journey_id must be blocked (0002)');
console.log('RLS tests passed');
