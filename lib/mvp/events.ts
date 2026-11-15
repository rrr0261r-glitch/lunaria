// 活動イベント(監査用ログ)。下書きから決まった形で導出するので、何度同期しても重複しない。
import type { Draft } from './journey';

export interface ActivityEvent { key: string; type: string; at: string; payload: Record<string, unknown> }

export function deriveEvents(d: Draft): ActivityEvent[] {
  const ev: ActivityEvent[] = [{ key: `${d.id}:ev:journey_started`, type: 'journey_started', at: d.createdAt, payload: {} }];
  const first = d.messages.find(m => m.role === 'user');
  if (first) ev.push({ key: `${d.id}:ev:first_message`, type: 'first_message', at: first.at, payload: {} });
  if (d.plan.firstConfirmedAt) ev.push({ key: `${d.id}:ev:plan_confirmed`, type: 'plan_confirmed', at: d.plan.firstConfirmedAt, payload: { level: d.plan.level, weekly_hours: d.plan.weeklyHours } });
  d.plan.revisions.forEach(r => ev.push({ key: `${d.id}:ev:replan:${r.id}`, type: 'plan_regenerated', at: r.at, payload: {} }));
  d.reflections.forEach(r => ev.push({ key: `${d.id}:ev:reflection:${r.id}`, type: 'reflection_recorded', at: r.at, payload: { execution: r.execution } }));
  d.plan.tasks.forEach(t => { if (t.doneAt) ev.push({ key: `${d.id}:ev:done:${t.id}`, type: 'task_done', at: t.doneAt, payload: { first_action: t.id === d.plan.firstTaskId } }); });
  d.choices.forEach(c => ev.push({ key: `${d.id}:ev:choice:${c.id}`, type: `choice_${c.choice}`, at: c.at, payload: {} }));
  d.history.forEach(h => ev.push({ key: `${d.id}:ev:goal_review:${h.id}`, type: 'goal_review', at: h.at, payload: {} }));
  return ev.sort((a, b) => a.at.localeCompare(b.at));
}
