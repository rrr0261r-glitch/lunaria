-- LUNARIA MVP v1.0 — 計測クエリ(全ユーザーの集計)。
-- ・Supabase の SQL Editor(管理者権限)で実行する。アプリ(ユーザー権限)からは RLS により自分の行しか見えず、集計できない。
-- ・ビューにはしない(ビューは所有者権限で動き、一般ユーザーから全員分が見えてしまうため)。
-- ・「ユーザー」= user_id 単位。複数の journey がある場合は、最初の journey の観察期間を使う。
-- ・行動の根拠は、本人の記録だけ: 振り返り(完了/一部実行/別の行動を実行)と、本人が「完了」にしたタスク。AIの仮説は数えない。
-- ・未回答(記録なし)と未実行(「未着手」と記録した)は別に数える。
-- ・観察期間 = 計画を最初に確定した時刻から journeys.observation_days 日(初期14日。アプリの My Compass で変更可)。

with
users_all as (select count(*)::int n from auth.users),
j as (
  select distinct on (user_id) user_id, id as journey_id, created_at as started_at, observation_days, next_reflection_on
  from public.journeys order by user_id, created_at
),
spoke as (select distinct user_id from public.conversation_messages where role = 'user'),
plan as (
  select user_id, min(confirmed_at) as confirmed_at from public.action_plans where confirmed_at is not null group by user_id
),
acts as (  -- 本人の記録による「実行した行動」
  select user_id, (payload->>'at')::timestamptz as at, false as is_first
    from public.reflections where execution in ('done', 'partial', 'other_action')
  union all
  select user_id, (payload->>'done_at')::timestamptz, is_first_action
    from public.action_tasks where payload->>'state' = 'done' and payload->>'done_at' is not null
),
first_action as (
  select distinct p.user_id from plan p
  where exists (select 1 from acts a where a.user_id = p.user_id and a.is_first)
     or exists (
       select 1 from public.reflections r join public.action_tasks t on t.id = r.task_id
       where r.user_id = p.user_id and t.is_first_action and r.execution in ('done', 'partial', 'other_action'))
),
obs as (
  select p.user_id, p.confirmed_at, j.observation_days,
         (p.confirmed_at + make_interval(days => j.observation_days) <= now()) as closed,
         exists (select 1 from acts a where a.user_id = p.user_id and a.at >= p.confirmed_at
                 and a.at < p.confirmed_at + make_interval(days => j.observation_days)) as acted,
         exists (select 1 from public.reflections r where r.user_id = p.user_id) as has_reflection
  from plan p join j using (user_id)
),
due as (  -- 振り返り日が来た(または過ぎた)ユーザー
  select p.user_id,
         exists (select 1 from public.reflections r where r.user_id = p.user_id and (r.payload->>'at')::timestamptz >= p.confirmed_at) as answered
  from plan p join j using (user_id) where j.next_reflection_on <= current_date
),
resp as (
  select r.user_id, bool_or(r.execution in ('done', 'partial', 'other_action')) as acted
  from public.reflections r group by r.user_id
),
replan as (
  select distinct user_id from public.plan_revisions where reason like '%再調整%'
),
ins as (
  select
    count(*) filter (where status = 'confirmed' and coalesce((payload->>'edited')::boolean, false) = false)::int as approved,
    count(*) filter (where status = 'confirmed' and coalesce((payload->>'edited')::boolean, false))::int as edited,
    count(*) filter (where status = 'held')::int as held,
    count(*) filter (where status = 'deleted')::int as deleted,
    count(*) filter (where status = 'draft')::int as undecided,
    count(*)::int as total
  from public.insight_candidates
)
select
  (select n from users_all)                                                              as users_total,
  (select count(*) from spoke)::int                                                      as started_users,
  round((select count(*) from spoke)::numeric / nullif((select n from users_all), 0), 4) as start_rate,
  (select count(*) from plan)::int                                                       as plan_completed_users,
  round((select count(*) from plan)::numeric / nullif((select count(*) from spoke), 0), 4) as plan_completion_rate,
  round((select percentile_cont(0.5) within group (order by extract(epoch from (p.confirmed_at - j.started_at)) / 60)
         from plan p join j using (user_id))::numeric, 1)                                as median_minutes_to_plan,
  (select count(*) from first_action)::int                                               as first_action_users,
  round((select count(*) from first_action)::numeric / nullif((select count(*) from plan), 0), 4) as first_action_rate,
  (select count(*) from obs where closed)::int                                           as observation_closed_users,
  (select count(*) from obs where not closed)::int                                       as observation_open_users,
  (select count(*) from obs where closed and acted)::int                                 as acted_in_window_users,
  round((select count(*) from obs where closed and acted)::numeric / nullif((select count(*) from obs where closed), 0), 4) as action_rate_main,
  (select count(*) from obs where closed and not acted and not has_reflection)::int      as closed_no_record_users,
  (select count(*) from obs where closed and not acted and has_reflection)::int          as closed_recorded_not_executed_users,
  (select count(*) from due)::int                                                        as reflection_due_users,
  round((select count(*) from due where answered)::numeric / nullif((select count(*) from due), 0), 4) as reflection_response_rate,
  (select count(*) from resp)::int                                                       as reflection_respondents,
  round((select count(*) from resp where acted)::numeric / nullif((select count(*) from resp), 0), 4) as respondent_action_rate,
  round((select count(*) from replan where user_id in (select user_id from plan))::numeric / nullif((select count(*) from plan), 0), 4) as replan_rate,
  (select total from ins) as insight_total,
  round((select approved from ins)::numeric / nullif((select total from ins), 0), 4)  as insight_approved_rate,
  round((select edited from ins)::numeric / nullif((select total from ins), 0), 4)    as insight_edited_rate,
  round((select held from ins)::numeric / nullif((select total from ins), 0), 4)      as insight_held_rate,
  round((select deleted from ins)::numeric / nullif((select total from ins), 0), 4)   as insight_deleted_rate,
  (select undecided from ins) as insight_undecided;
