// アプリが実際に送った保存データ(画面の通しテストで記録: /tmp/mvp_posts.json)を、
// 本物のスキーマ+RLSに「ユーザーA」として流し込み、列名・制約・FK順・RLS が合っていることを確認する。
// 先に tests/mvp-phase6.e2e.py を実行して /tmp/mvp_posts.json を作る。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeDb, as, A, B } from './harness.mjs';

const posts = JSON.parse(readFileSync(join(tmpdir(), 'mvp_posts.json'), 'utf8'));
const ORDER = ['journeys', 'explore_sessions', 'conversation_messages', 'discovery_items', 'future_visions', 'strategy_routes', 'action_plans', 'milestones', 'action_tasks', 'plan_revisions', 'reflections', 'insight_candidates', 'confirmed_insights', 'activity_events'];
const JSONB = new Set(['payload', 'source_reference']);
const db = await makeDb();
let total = 0;
for (const t of ORDER) {
  for (const row of posts[t] ?? []) {
    const cols = Object.keys(row);
    const vals = cols.map(c => (JSONB.has(c) ? JSON.stringify(row[c]) : row[c]));
    const ph = cols.map((c, i) => `$${i + 1}${JSONB.has(c) ? '::jsonb' : ''}`);
    // アプリの upsert と同じ形(同じ idempotency_key なら更新)
    const sql = `insert into ${t}(${cols.join(',')}) values (${ph.join(',')}) on conflict (user_id, idempotency_key) do update set ${cols.filter(c => c !== 'id').map(c => `${c}=excluded.${c}`).join(',')}`;
    try { await as(db, A, sql, vals); total++; } catch (e) { assert.fail(`${t}: ${e.message}\n${JSON.stringify(row).slice(0, 300)}`); }
  }
}
// 2回目(再同期)でも失敗せず、行が増えない
const count = async (t) => Number((await as(db, A, `select count(*)::int n from ${t}`)).rows[0].n);
const before = {}; for (const t of ORDER) before[t] = await count(t);
for (const t of ORDER) for (const row of posts[t] ?? []) {
  const cols = Object.keys(row); const vals = cols.map(c => (JSONB.has(c) ? JSON.stringify(row[c]) : row[c]));
  await as(db, A, `insert into ${t}(${cols.join(',')}) values (${cols.map((c, i) => `$${i + 1}${JSONB.has(c) ? '::jsonb' : ''}`).join(',')}) on conflict (user_id, idempotency_key) do update set ${cols.filter(c => c !== 'id').map(c => `${c}=excluded.${c}`).join(',')}`, vals);
}
for (const t of ORDER) assert.equal(await count(t), before[t], `${t} unchanged after re-sync`);
// Bからは何も見えない
for (const t of ORDER) assert.equal(Number((await as(db, B, `select count(*)::int n from ${t}`)).rows[0].n), 0, `${t} hidden from B`);
// 内容の整合: 承認前のAI仮説が confirmed になっていない / 計画の確定時刻が入っている
const bad = (await as(db, A, `select count(*)::int n from discovery_items where source_type='ai_hypothesis' and status='confirmed'`)).rows[0].n;
assert.equal(Number(bad), 0, 'no AI hypothesis auto-confirmed (discovery)');
assert.equal(Number((await as(db, A, `select count(*)::int n from action_plans where confirmed_at is not null`)).rows[0].n), 1);
console.log(`replay tests passed (${total} rows, ${ORDER.filter(t => before[t] > 0).length} tables)`);
