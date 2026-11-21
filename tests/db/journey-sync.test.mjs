// 0004(Journey を古い版で上書きしない)を PGlite で検証する。
//   node tests/db/journey-sync.test.mjs
// アプリの同期と同じ形(upsert = insert ... on conflict do update ... returning)で確かめる。
import assert from 'node:assert/strict';
import { makeDb, as, A, B } from './harness.mjs';

const db = await makeDb();
const up = (uid, key, payload, status = 'draft') => as(db, uid,
  `insert into journeys(idempotency_key, status, payload) values ($1, $2, $3)
   on conflict (user_id, idempotency_key) do update set status = excluded.status, payload = excluded.payload returning id, payload`,
  [key, status, JSON.stringify(payload)]);
const read = async (uid, key) => (await as(db, uid, `select payload, version from journeys where idempotency_key = $1`, [key])).rows[0];

// 新しい版は反映される(重複しない: 同じキーは1行)
assert.equal((await up(A, 'j1', { client_updated_at: '2026-11-20T10:00:00.000Z', summary: { title: '一回目' } })).rows.length, 1);
assert.equal((await up(A, 'j1', { client_updated_at: '2026-11-21T10:00:00.000Z', summary: { title: '新しい版' } })).rows.length, 1);
assert.equal((await read(A, 'j1')).payload.summary.title, '新しい版');
assert.equal((await as(db, A, `select count(*)::int n from journeys`)).rows[0].n, 1, 'no duplicate rows');

// 古い版は取りやめ: 0行が返り(アプリは stale と判断)、新しい版が残る。version も進まない
const v0 = (await read(A, 'j1')).version;
const stale = await up(A, 'j1', { client_updated_at: '2026-11-20T12:00:00.000Z', summary: { title: '古い端末の版' } });
assert.equal(stale.rows.length, 0, 'stale write returns no row');
assert.equal((await read(A, 'j1')).payload.summary.title, '新しい版', 'older client version does not overwrite');
assert.equal((await read(A, 'j1')).version, v0, 'version unchanged on skipped update');

// 同じ版の再送は反映(冪等)
assert.equal((await up(A, 'j1', { client_updated_at: '2026-11-21T10:00:00.000Z', summary: { title: '新しい版' } })).rows.length, 1);

// client_updated_at が無い行(0004 より前の同期)・無い更新は今まで通り更新
await up(A, 'j_old', { stage: 'explore' });
assert.equal((await up(A, 'j_old', { stage: 'future' })).rows.length, 1);
assert.equal((await up(A, 'j_old', { stage: 'plan', client_updated_at: '2026-11-21T00:00:00Z' })).rows.length, 1);
assert.equal((await up(A, 'j_old', { stage: 'reflect' })).rows.length, 1, 'update without client_updated_at still allowed');
assert.equal((await read(A, 'j_old')).payload.stage, 'reflect');

// 時刻として読めない値でも壊れない(比べずに更新)
await up(A, 'j_bad', { client_updated_at: '2026-11-21T00:00:00Z' });
assert.equal((await up(A, 'j_bad', { client_updated_at: 'not-a-date' })).rows.length, 1);

// アカウント分離: B は A の Journey を読めない・上書きできない。同じキーでも B は自分の行を持てる
assert.equal((await as(db, B, `select * from journeys`)).rows.length, 0, 'B cannot read A');
assert.equal((await up(B, 'j1', { client_updated_at: '2027-01-01T00:00:00Z', summary: { title: 'B の旅' } })).rows.length, 1);
assert.equal((await read(A, 'j1')).payload.summary.title, '新しい版', 'B does not touch A');
assert.equal((await read(B, 'j1')).payload.summary.title, 'B の旅');

// 一覧の読み方(アプリと同じ JSON の取り出し)
const list = (await as(db, A, `select idempotency_key, payload->'summary' summary, payload->>'client_updated_at' client_updated_at from journeys order by idempotency_key`)).rows;
assert.equal(list.find(r => r.idempotency_key === 'j1').summary.title, '新しい版');

// 再実行しても壊れない(トリガーは1つ)
const { readFileSync } = await import('node:fs');
await db.exec(readFileSync(new URL('../../supabase/migrations/0004_journey_keep_newer.sql', import.meta.url), 'utf8'));
const trg = (await db.query(`select tgname from pg_trigger where tgrelid = 'public.journeys'::regclass and not tgisinternal order by tgname`)).rows.map(r => r.tgname);
assert.deepEqual(trg, ['trg_journeys_a_keep_newer', 'trg_journeys_updated'], 'keep_newer runs before updated_at trigger');

console.log('journey sync (0004) tests passed');
