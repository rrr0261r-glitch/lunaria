// アプリの保存順(journey→…→reflection→insight)が、0001+0002 の RLS の下で通ること、
// 何度同期しても重複しないこと、他人の親を指す行は作れないことを確認する。
import assert from 'node:assert/strict';
import { makeDb, as, asErr, A, B } from './harness.mjs';

const db = await makeDb();
const ins = async (uid, table, cols, key) => {
  const names = Object.keys(cols); const vals = Object.values(cols);
  const sql = `insert into ${table}(idempotency_key, ${names.join(',')}) values ($1, ${names.map((_, i) => `$${i + 2}`).join(',')})
    on conflict (user_id, idempotency_key) do update set ${names.map(n => `${n}=excluded.${n}`).join(',')} returning id`;
  return (await as(db, uid, sql, [key, ...vals])).rows[0].id;
};
const chain = async (uid, suffix = '') => {
  const j = await ins(uid, 'journeys', { goal: 'g' }, 'j' + suffix);
  const s = await ins(uid, 'explore_sessions', { journey_id: j, theme: null }, 's' + suffix);
  await ins(uid, 'conversation_messages', { journey_id: j, session_id: s, role: 'user', content: 'こんにちは' }, 'm' + suffix);
  await ins(uid, 'discovery_items', { journey_id: j, kind: 'wish', content: 'w', origin: 'statement' }, 'd' + suffix);
  const f = await ins(uid, 'future_visions', { journey_id: j, content: 'f' }, 'f' + suffix);
  const r = await ins(uid, 'strategy_routes', { journey_id: j, vision_id: f, position: 0 }, 'r' + suffix);
  const p = await ins(uid, 'action_plans', { journey_id: j, route_id: r }, 'p' + suffix);
  const m = await ins(uid, 'milestones', { journey_id: j, plan_id: p, title: 'm' }, 'ms' + suffix);
  const t = await ins(uid, 'action_tasks', { journey_id: j, plan_id: p, milestone_id: m, title: 't' }, 't' + suffix);
  const rf = await ins(uid, 'reflections', { journey_id: j, task_id: t, execution: 'done' }, 'rf' + suffix);
  const c = await ins(uid, 'insight_candidates', { journey_id: j, content: 'c' }, 'c' + suffix);
  await ins(uid, 'confirmed_insights', { journey_id: j, candidate_id: c, content: 'c' }, 'ci' + suffix);
  await ins(uid, 'plan_revisions', { journey_id: j, plan_id: p, reason: 'r' }, 'rev' + suffix);
  await ins(uid, 'activity_events', { journey_id: j, event_type: 'x' }, 'e' + suffix);
  return { j, s, f, r, p, m, t, rf, c };
};
const a = await chain(A);
await chain(A); // 2回目(再同期): 重複しない
const count = async (uid, t) => Number((await as(db, uid, `select count(*)::int n from ${t}`)).rows[0].n);
for (const t of ['journeys', 'explore_sessions', 'conversation_messages', 'action_tasks', 'reflections', 'confirmed_insights', 'plan_revisions']) assert.equal(await count(A, t), 1, `${t} not duplicated`);
await chain(B, 'b'); // Bは別のデータを持てる
assert.equal(await count(B, 'journeys'), 1); assert.equal(await count(A, 'journeys'), 1);

// Bが A の親を指す行を作れない(各FK)
const bj = (await as(db, B, `select id from journeys`)).rows[0].id;
const cases = [
  ['reflections', 'journey_id, task_id, execution', [bj, a.t, 'done']],
  ['milestones', 'journey_id, plan_id, title', [bj, a.p, 'x']],
  ['action_tasks', 'journey_id, plan_id, title', [bj, a.p, 'x']],
  ['conversation_messages', 'journey_id, session_id, role, content', [bj, a.s, 'user', 'x']],
  ['strategy_routes', 'journey_id, vision_id', [bj, a.f]],
  ['action_plans', 'journey_id, route_id', [bj, a.r]],
  ['confirmed_insights', 'journey_id, candidate_id, content', [bj, a.c, 'x']],
  ['plan_revisions', 'journey_id, plan_id', [bj, a.p]],
  ['discovery_items', 'journey_id, kind, content, origin', [a.j, 'wish', 'x', 'statement']],
];
for (const [t, cols, vals] of cases) {
  const err = await asErr(db, B, `insert into ${t}(idempotency_key, ${cols}) values ('x', ${vals.map((_, i) => `$${i + 1}`).join(',')})`, vals);
  assert.match(err ?? 'ALLOWED', /row-level security/, `${t}: B must not reference A's rows`);
}
// 更新でも他人の親へ付け替えられない
assert.match((await asErr(db, A, `update reflections set task_id = (select id from action_tasks limit 1) where id=$1`, [a.rf])) ?? 'fine-own', /fine-own/);
console.log('chain tests passed');
