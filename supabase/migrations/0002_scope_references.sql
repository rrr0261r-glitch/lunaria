-- LUNARIA MVP v1.0 — 0002: 他人の行を参照する行を作れないようにする(REVIEW BEFORE APPLYING; not applied by Claude)
-- 0001 では user_id の一致だけを確認していたため、他人の journey_id などを指定した行を自分名義で作れた。
-- insert / update の WITH CHECK で、参照先(journey_id と各親テーブル)が「自分の行」であることも確認する。
-- 参照先の存在確認は RLS の下で実行されるため、他人の行は見えず、条件を満たさない。
-- 0001 適用後に1回だけ実行する。ポリシーを作り直すだけで、データは変わらない。
-- 全体を1つのトランザクションで実行する。途中で失敗したら、このファイルの変更はすべて取り消される。
begin;
drop policy explore_sessions_insert on public.explore_sessions;
drop policy explore_sessions_update on public.explore_sessions;
create policy explore_sessions_insert on public.explore_sessions for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy explore_sessions_update on public.explore_sessions for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy conversation_messages_insert on public.conversation_messages;
drop policy conversation_messages_update on public.conversation_messages;
create policy conversation_messages_insert on public.conversation_messages for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (session_id is null or exists (select 1 from public.explore_sessions p where p.id = session_id)));
create policy conversation_messages_update on public.conversation_messages for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (session_id is null or exists (select 1 from public.explore_sessions p where p.id = session_id)));

drop policy discovery_items_insert on public.discovery_items;
drop policy discovery_items_update on public.discovery_items;
create policy discovery_items_insert on public.discovery_items for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy discovery_items_update on public.discovery_items for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy future_visions_insert on public.future_visions;
drop policy future_visions_update on public.future_visions;
create policy future_visions_insert on public.future_visions for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy future_visions_update on public.future_visions for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy strategy_routes_insert on public.strategy_routes;
drop policy strategy_routes_update on public.strategy_routes;
create policy strategy_routes_insert on public.strategy_routes for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (vision_id is null or exists (select 1 from public.future_visions p where p.id = vision_id)));
create policy strategy_routes_update on public.strategy_routes for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (vision_id is null or exists (select 1 from public.future_visions p where p.id = vision_id)));

drop policy action_plans_insert on public.action_plans;
drop policy action_plans_update on public.action_plans;
create policy action_plans_insert on public.action_plans for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (route_id is null or exists (select 1 from public.strategy_routes p where p.id = route_id)));
create policy action_plans_update on public.action_plans for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (route_id is null or exists (select 1 from public.strategy_routes p where p.id = route_id)));

drop policy milestones_insert on public.milestones;
drop policy milestones_update on public.milestones;
create policy milestones_insert on public.milestones for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));
create policy milestones_update on public.milestones for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));

drop policy action_tasks_insert on public.action_tasks;
drop policy action_tasks_update on public.action_tasks;
create policy action_tasks_insert on public.action_tasks for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id))
    and (milestone_id is null or exists (select 1 from public.milestones p where p.id = milestone_id)));
create policy action_tasks_update on public.action_tasks for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id))
    and (milestone_id is null or exists (select 1 from public.milestones p where p.id = milestone_id)));

drop policy reflections_insert on public.reflections;
drop policy reflections_update on public.reflections;
create policy reflections_insert on public.reflections for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (task_id is null or exists (select 1 from public.action_tasks p where p.id = task_id)));
create policy reflections_update on public.reflections for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (task_id is null or exists (select 1 from public.action_tasks p where p.id = task_id)));

drop policy insight_candidates_insert on public.insight_candidates;
drop policy insight_candidates_update on public.insight_candidates;
create policy insight_candidates_insert on public.insight_candidates for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy insight_candidates_update on public.insight_candidates for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

drop policy confirmed_insights_insert on public.confirmed_insights;
drop policy confirmed_insights_update on public.confirmed_insights;
create policy confirmed_insights_insert on public.confirmed_insights for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (candidate_id is null or exists (select 1 from public.insight_candidates p where p.id = candidate_id)));
create policy confirmed_insights_update on public.confirmed_insights for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (candidate_id is null or exists (select 1 from public.insight_candidates p where p.id = candidate_id)));

drop policy plan_revisions_insert on public.plan_revisions;
drop policy plan_revisions_update on public.plan_revisions;
create policy plan_revisions_insert on public.plan_revisions for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));
create policy plan_revisions_update on public.plan_revisions for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id))
    and (plan_id is null or exists (select 1 from public.action_plans p where p.id = plan_id)));

drop policy activity_events_insert on public.activity_events;
drop policy activity_events_update on public.activity_events;
create policy activity_events_insert on public.activity_events for insert with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));
create policy activity_events_update on public.activity_events for update using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (journey_id is null or exists (select 1 from public.journeys j where j.id = journey_id)));

commit;
