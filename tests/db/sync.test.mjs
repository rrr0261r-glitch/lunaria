// 0003(Journal / Reflect / 仮説 / 保留への考え の同期)を PGlite で検証する。
//   node tests/db/sync.test.mjs
import assert from 'node:assert/strict';
import { makeDb, as, asErr, A, B } from './harness.mjs';

const db = await makeDb();
const NEW = ['journal_entries', 'journal_revisions', 'reflect_entries', 'history_hypotheses', 'held_revisits'];
const rls = (await db.query(`select tablename, rowsecurity from pg_tables where schemaname='public'`)).rows;
for (const t of NEW) assert.ok(rls.find(r => r.tablename === t)?.rowsecurity, `RLS on ${t}`);
const del = (await db.query(`select tablename from pg_policies where schemaname='public' and cmd in ('DELETE','ALL')`)).rows;
assert.equal(del.length, 0, 'no delete policy');

const upJournal = (uid, date, content, at) => as(db, uid,
  `insert into journal_entries(idempotency_key, entry_date, content, client_updated_at) values ($1,$2,$3,$4)
   on conflict (user_id, idempotency_key) do update set content=excluded.content, client_updated_at=excluded.client_updated_at, status=excluded.status returning id`,
  [`journal:${date}`, date, JSON.stringify(content), at]);

// アカウント分離: B は A の Journal を読めない・書き換えられない・A 名義で作れない
await upJournal(A, '2026-11-10', { kidzuki: 'A の記録' }, '2026-11-10T10:00:00Z');
assert.equal((await as(db, B, `select * from journal_entries`)).rows.length, 0, 'B cannot read A');
assert.equal((await as(db, B, `update journal_entries set content='{}' returning id`)).rows.length, 0, 'B cannot update A');
assert.match(await asErr(db, B, `insert into journal_entries(user_id, idempotency_key, entry_date) values ($1,'x','2026-11-01')`, [A]) ?? '', /row-level security/);
// 同じ日付キーでも B は自分の行として持てる(衝突しない)
await upJournal(B, '2026-11-10', { kidzuki: 'B の記録' }, '2026-11-10T11:00:00Z');
assert.equal((await as(db, A, `select content->>'kidzuki' k from journal_entries`)).rows[0].k, 'A の記録');

// 重複しない(同じキーの再送は1行)・新しい版は反映・古い版は無視(訂正が巻き戻らない)
await upJournal(A, '2026-11-10', { kidzuki: 'A の訂正' }, '2026-11-10T12:00:00Z');
await upJournal(A, '2026-11-10', { kidzuki: '古い端末の版' }, '2026-11-10T09:00:00Z');
await upJournal(A, '2026-11-10', { kidzuki: 'A の訂正' }, '2026-11-10T12:00:00Z');
const ja = (await as(db, A, `select content->>'kidzuki' k, version from journal_entries`)).rows;
assert.equal(ja.length, 1); assert.equal(ja[0].k, 'A の訂正', 'older client version does not overwrite');

// 削除(status)も古い版で巻き戻らない
await as(db, A, `insert into reflect_entries(idempotency_key, content, status, client_updated_at) values ('rs1','気持ち','confirmed','2026-11-11T00:00:00Z')`);
await as(db, A, `insert into reflect_entries(idempotency_key, content, status, client_updated_at) values ('rs1','気持ち','deleted','2026-11-12T00:00:00Z') on conflict (user_id, idempotency_key) do update set status=excluded.status, client_updated_at=excluded.client_updated_at`);
await as(db, A, `insert into reflect_entries(idempotency_key, content, status, client_updated_at) values ('rs1','気持ち','confirmed','2026-11-11T00:00:00Z') on conflict (user_id, idempotency_key) do update set status=excluded.status, client_updated_at=excluded.client_updated_at`);
assert.equal((await as(db, A, `select status from reflect_entries`)).rows[0].status, 'deleted', 'deletion is not resurrected by a stale write');

// 変更履歴は追記専用: 書き換えできない・再送は1行
const rev = `insert into journal_revisions(idempotency_key, entry_date, payload) values ('2026-11-10:2026-11-10T12:00:00Z','2026-11-10','{"source":"calendar"}') on conflict (user_id, idempotency_key) do nothing`;
await as(db, A, rev); await as(db, A, rev);
assert.equal((await as(db, A, `select * from journal_revisions`)).rows.length, 1);
assert.equal((await as(db, A, `update journal_revisions set payload='{}' returning id`)).rows.length, 0, 'revisions immutable');

// 仮説: 種類と状態の制約・RLS
await as(db, A, `insert into history_hypotheses(idempotency_key, hyp_key, kind, content, hyp_status, client_updated_at) values ('h1','theme:仕事','theme','「仕事」が出てきます','rejected','2026-11-12T00:00:00Z')`);
assert.match(await asErr(db, A, `insert into history_hypotheses(idempotency_key, hyp_key, kind, content, hyp_status) values ('h2','x','insight','x','proposed')`) ?? '', /check/);
assert.match(await asErr(db, A, `insert into history_hypotheses(idempotency_key, hyp_key, kind, content, hyp_status) values ('h3','x','theme','x','maybe')`) ?? '', /check/);
assert.equal((await as(db, B, `select * from history_hypotheses`)).rows.length, 0);
await as(db, A, `insert into held_revisits(idempotency_key, target_id, content) values ('rv1','card:d1','いまの考え')`);
assert.equal((await as(db, B, `select * from held_revisits`)).rows.length, 0);

// Discovery: 天秤(tradeoff)を受け付け、旧 ID(possibility)も読める
const jid = (await as(db, A, `insert into journeys(idempotency_key) values ('j1') returning id`)).rows[0].id;
for (const k of ['tradeoff', 'possibility', 'hesitation', 'unconfirmed'])
  await as(db, A, `insert into discovery_items(idempotency_key, journey_id, kind, content, origin) values ($1,$2,$3,'x','statement')`, [`d_${k}`, jid, k]);
assert.match(await asErr(db, A, `insert into discovery_items(idempotency_key, journey_id, kind, content, origin) values ('d_bad',$1,'stuck','x','statement')`, [jid]) ?? '', /check/);

// 未ログイン(anon)は何も読めない
await db.exec(`set role anon; select set_config('request.jwt.claim.sub','',false);`);
for (const t of NEW) assert.equal((await db.query(`select * from ${t}`)).rows.length, 0);
await db.exec('reset role;');

console.log('sync (0003) tests passed');
