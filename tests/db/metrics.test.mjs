// 計測クエリ(supabase/queries/mvp_metrics.sql)を、人工データで検証する。期待値は手計算。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb } from './harness.mjs';

const db = await makeDb();
const U = n => `00000000-0000-0000-0000-00000000000${n}`;
await db.exec(`insert into auth.users select ('${U(3)}')::uuid union select '${U(4)}' union select '${U(5)}' union select '${U(6)}' union select '${U(7)}' union select '${U(1)}'::uuid on conflict do nothing;`); // A,B(harness)+ u1,u3..u7 → 後で数える
const total = Number((await db.query('select count(*)::int n from auth.users')).rows[0].n);
await db.exec(`insert into auth.users values ('${U(2)}') on conflict do nothing;`);

const ago = (min) => `now() - interval '${min} minutes'`;
const day = 1440;
let k = 0;
const key = () => `k${++k}`;
// ユーザーごとの設定: [user, 計画確定が何日前か, journey開始は確定の何分前か, 振り返り日]
const cfg = { 1: [20, 60, "current_date - 10"], 2: [20, 120, "current_date - 10"], 3: [20, 180, "current_date - 10"], 4: [3, 240, "current_date + 5"], 7: [30, 300, 'null'] };
for (const [u, [d, before, next]] of Object.entries(cfg)) {
  await db.exec(`
    insert into journeys(user_id, idempotency_key, created_at, observation_days, next_reflection_on) values ('${U(u)}','${key()}', ${ago(d * day + before)}, 14, ${next});
    insert into conversation_messages(user_id, idempotency_key, role, content) values ('${U(u)}','${key()}','user','こんにちは');
    insert into action_plans(user_id, idempotency_key, confirmed_at, status) values ('${U(u)}','${key()}', ${ago(d * day)}, 'confirmed');`);
}
// u5: 発言のみ(計画なし) / u6: journey なし
await db.exec(`insert into journeys(user_id, idempotency_key) values ('${U(5)}','${key()}'); insert into conversation_messages(user_id, idempotency_key, role, content) values ('${U(5)}','${key()}','user','hi');`);
const task = async (u, title, first, state, doneMinAgo) => (await db.query(
  `insert into action_tasks(user_id, idempotency_key, title, is_first_action, payload) values ('${U(u)}','${key()}',$1,${first}, $2::jsonb) returning id`,
  [title, JSON.stringify(state ? { state, done_at: new Date(Date.now() - doneMinAgo * 60000).toISOString() } : { state: 'todo' })])).rows[0].id;
const refl = async (u, exec, minAgo, taskId = null) => db.query(
  `insert into reflections(user_id, idempotency_key, execution, task_id, payload) values ('${U(u)}','${key()}',$1,$2,$3::jsonb)`,
  [exec, taskId, JSON.stringify({ at: new Date(Date.now() - minAgo * 60000).toISOString() })]);
// u1: 確定の5日後に最初の一歩を完了 / 6日後に振り返り(完了) → 期間内に行動あり
const t1 = await task(1, '最初の一歩', true, 'done', (20 - 5) * day);
await refl(1, 'done', (20 - 6) * day, t1);
// u2: 3日後に「未着手」と記録しただけ → 未実行(記録あり)
const t2 = await task(2, '一歩', true, null, 0); await refl(2, 'not_started', (20 - 3) * day, t2);
// u3: 何も記録なし → 記録なし
await task(3, '一歩', true, null, 0);
// u4: 確定の1日後に最初の一歩を完了(まだ観察期間中)
await task(4, '最初の一歩', true, 'done', (3 - 1) * day);
// u7: 確定の20日後(期間外)に完了(最初の一歩ではない)
await task(7, '後から', false, 'done', (30 - 20) * day);
await db.exec(`insert into plan_revisions(user_id, idempotency_key, reason) values ('${U(1)}','${key()}','挑戦レベル・時間・期限などの変更による再調整');`);
for (const [st, ed] of [['confirmed', false], ['confirmed', true], ['held', false], ['deleted', false], ['draft', false]])
  await db.query(`insert into insight_candidates(user_id, idempotency_key, content, status, payload) values ('${U(1)}','${key()}','c',$1,$2::jsonb)`, [st, JSON.stringify({ edited: ed })]);

const m = (await db.query(readFileSync(new URL('../../supabase/queries/mvp_metrics.sql', import.meta.url), 'utf8'))).rows[0];
const n = v => (v === null ? null : Number(v));
const expect = {
  users_total: total + 1, started_users: 6, plan_completed_users: 5, plan_completion_rate: 0.8333,
  median_minutes_to_plan: 180, first_action_users: 2, first_action_rate: 0.4,
  observation_closed_users: 4, observation_open_users: 1, acted_in_window_users: 1, action_rate_main: 0.25,
  closed_no_record_users: 2, closed_recorded_not_executed_users: 1,
  reflection_due_users: 3, reflection_response_rate: 0.6667, reflection_respondents: 2, respondent_action_rate: 0.5,
  replan_rate: 0.2, insight_total: 5, insight_approved_rate: 0.2, insight_edited_rate: 0.2, insight_held_rate: 0.2, insight_deleted_rate: 0.2, insight_undecided: 1,
};
expect.start_rate = Math.round(6 / expect.users_total * 10000) / 10000;
for (const [k2, v] of Object.entries(expect)) assert.equal(n(m[k2]), v, `${k2}: got ${m[k2]}, expected ${v}`);
// 記録なし/未実行/期間外の区別が、主指標の分母・分子と矛盾しない: closed = acted + no_record + not_executed
assert.equal(n(m.observation_closed_users), n(m.acted_in_window_users) + n(m.closed_no_record_users) + n(m.closed_recorded_not_executed_users));
// データが空でもエラーにならない(0除算は null)
const empty = await makeDb(); const em = (await empty.query(readFileSync(new URL('../../supabase/queries/mvp_metrics.sql', import.meta.url), 'utf8'))).rows[0];
assert.equal(em.action_rate_main, null); assert.equal(em.plan_completion_rate, null); assert.equal(Number(em.start_rate), 0);
console.log('metrics tests passed', JSON.stringify({ main: m.action_rate_main, closed: m.observation_closed_users }));
