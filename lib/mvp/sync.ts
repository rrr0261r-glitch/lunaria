// Draft → Supabase。idempotency_key = 下書き側のid なので、何度呼んでも重複しない。
import { getOrCreateSession } from '@/lib/auth';
import { mvpRepo } from './repository';
import { journeySummary, type Draft } from './journey';
import { deriveEvents } from './events';
import type { BaseRow, Result } from './types';

const ids = new Map<string, { journey: string; session: string }>(); // 下書きid → DBのid(FK用)
const byKey = (rows: BaseRow[]) => new Map(rows.map(r => [r.idempotency_key as string, r.id]));
const nowIso = () => new Date().toISOString();

/** クラウドにこの版より新しい版がある(古い版では上書きしない)。呼び出し側はクラウドの版を取り込む */
export const STALE = 'stale';

export async function syncDraft(d: Draft): Promise<Result<true>> {
  // 別の端末と同時に変わったため「この端末の版」として残したものは送らない。
  // 中の記録の id が元の Journey と同じなので、送ると元の Journey の記録を付け替えてしまう
  if (d.conflictOf) return { ok: true, data: true };
  try {
    await getOrCreateSession();
    const p = d.plan;
    const journeyRow = {
      // 決めずに終えた Journey は archived(消さない)。休止中は draft のまま paused_at を残す
      idempotency_key: d.id, status: d.endedAt ? 'archived' as const : 'draft' as const,
      goal: p.goal || null, deadline: p.deadline || null, challenge_level: p.level, weekly_hours: p.weeklyHours,
      next_reflection_on: d.compass.nextReflectionOn, observation_days: d.compass.observationDays,
      payload: {
        stage: d.stage, plan_status: p.status, choices: d.choices,
        paused_at: d.pausedAt ?? null, ended_at: d.endedAt ?? null, end_reason: d.endReason ?? null,
        // 別の見方: AIが出した選択肢(仮説)と、本人の選択・自由記述を分けて残す
        perspectives: (d.perspectives ?? []).map(x => ({ ...x, options_source: 'ai_hypothesis', own_source: x.own ? 'user_statement' : null })),
        // Compass: こころが動くこと(本人が書いた/選んだものと、AIの推測から選んだものを区別して残す)
        hearts: (d.hearts ?? []).map(h => ({ id: h.id, text: h.text, status: h.status, source_type: h.source, edited: h.edited, from: h.from, at: h.at })),
        // My Journey: 別の端末で一覧(summary)と全体(snapshot)を見るため。端末でこの版が作られた時刻も残す
        summary: journeySummary(d),
        snapshot: d,
        client_updated_at: d.updatedAt,
      },
    };
    // createMany(select の件数で判断): クラウドに新しい版があると更新が取りやめられ、0件が返る(0004 の keep_newer)
    const jr = await mvpRepo.createMany('journeys', [journeyRow]);
    if (!jr.ok) return jr;
    if (!jr.data[0]) return { ok: false, error: STALE };
    const j = { ok: true as const, data: jr.data[0] };
    let c = ids.get(d.id);
    if (!c) {
      const s = await mvpRepo.create('explore_sessions', { idempotency_key: `${d.id}:s`, journey_id: j.data.id, theme: d.theme });
      if (!s.ok) return s;
      c = { journey: j.data.id, session: s.data.id };
      ids.set(d.id, c);
    }
    const jid = c.journey;
    const sessDone = d.stage !== 'explore';
    const fail = (r: Result<unknown>) => (r.ok ? null : r);

    const [sess, msgs, items, vision] = await Promise.all([
      mvpRepo.create('explore_sessions', { idempotency_key: `${d.id}:s`, journey_id: jid, theme: d.theme, status: sessDone ? 'confirmed' : 'draft' }),
      mvpRepo.createMany('conversation_messages', d.messages.map(m => ({
        idempotency_key: m.id, journey_id: jid, session_id: c!.session, role: m.role, content: m.content,
        status: 'confirmed', source_type: m.role === 'user' ? 'user_statement' : null, payload: m.intent ? { intent: m.intent } : {},
      }))),
      mvpRepo.createMany('discovery_items', d.discovery.map(i => ({
        idempotency_key: i.id, journey_id: jid, kind: i.kind, content: i.text, origin: i.origin,
        status: i.status, source_type: i.source, source_reference: { quote: i.quote, message_id: i.messageId },
        confirmed_at: i.status === 'confirmed' ? nowIso() : null, payload: { edited: i.edited },
      }))),
      d.future.text.trim()
        ? mvpRepo.create('future_visions', {
            idempotency_key: `${d.id}:f`, journey_id: jid, content: d.future.text, status: d.future.status,
            source_type: 'user_statement', confirmed_at: d.future.status === 'confirmed' ? nowIso() : null,
            payload: { turns: d.future.turns },
          })
        : Promise.resolve({ ok: true as const, data: null }),
    ]);
    const bad1 = fail(sess) ?? fail(msgs) ?? fail(items) ?? fail(vision);
    if (bad1) return bad1;

    // Strategy: 本人が選んだルートだけ confirmed。置き換えられた案は archived(消さない)
    const visionId = vision.ok ? (vision.data?.id ?? null) : null;
    const st = d.strategy;
    const routes = await mvpRepo.createMany('strategy_routes', st.routes.map((r, i) => ({
      idempotency_key: r.id, journey_id: jid, vision_id: visionId, position: i,
      status: r.archived ? 'archived' : st.selectedId === r.id ? 'confirmed' : 'draft',
      source_type: r.source === 'ai' ? 'ai_hypothesis' : 'user_statement',
      source_reference: null, confirmed_at: st.selectedId === r.id ? nowIso() : null,
      payload: { title: r.title, policy: r.policy, milestones: r.milestones, period: r.period, burden: r.burden, obstacles: r.obstacles, countermeasures: r.countermeasures, alternatives: r.alternatives, unverified: r.unverified, source: r.source, selection_reason: st.selectedId === r.id ? st.reason : null },
    })));
    if (!routes.ok) return routes;
    const routeIds = byKey(routes.data);

    // Action Plan(無ければ空のまま。Journal を根拠にした仮説は計画が無くても同期する)
    let taskIds = new Map<string, string>();
    let reflIds = new Map<string, string>();
    if (p.generated) {
      const chosen = st.selectedId ? routeIds.get(st.selectedId) ?? null : null;
      const plan = await mvpRepo.create('action_plans', {
        idempotency_key: `${d.id}:p`, journey_id: jid, route_id: chosen, status: p.status === 'confirmed' ? 'confirmed' : 'draft',
        // 最初に確定した時刻(計測の基準なので、同期のたびに変えない)
        source_type: 'ai_hypothesis', confirmed_at: p.firstConfirmedAt,
        payload: { goal: p.goal, deadline: p.deadline, level: p.level, weekly_hours: p.weeklyHours, first_task_id: p.firstTaskId, trimmed: p.trimmed },
      });
      if (!plan.ok) return plan;
      const ms = await mvpRepo.createMany('milestones', p.milestones.map((m, i) => ({
        idempotency_key: m.id, journey_id: jid, plan_id: plan.data.id, title: m.title, due_on: m.due, position: i,
        status: p.status === 'confirmed' ? 'confirmed' : 'draft', source_type: 'ai_hypothesis',
        payload: { obstacle: m.obstacle, countermeasure: m.countermeasure, alternative: m.alternative },
      })));
      if (!ms.ok) return ms;
      const msIds = byKey(ms.data);
      const tasks = await mvpRepo.createMany('action_tasks', p.tasks.map((t, i) => ({
        idempotency_key: t.id, journey_id: jid, plan_id: plan.data.id, milestone_id: msIds.get(t.milestoneId) ?? null,
        title: t.title, due_on: t.due, priority: t.priority, position: i, is_first_action: p.firstTaskId === t.id,
        status: p.status === 'confirmed' ? 'confirmed' : 'draft', source_type: t.source === 'user' ? 'user_statement' : 'ai_hypothesis',
        payload: { minutes: t.minutes, state: t.state ?? 'todo', done_at: t.doneAt ?? null },
      })));
      if (!tasks.ok) return tasks;
      taskIds = byKey(tasks.data);
      const revs = await mvpRepo.createMany('plan_revisions', [
        ...p.revisions.map(r => ({ idempotency_key: r.id, journey_id: jid, plan_id: plan.data.id, reason: r.reason, status: 'archived' as const, payload: { snapshot: r.snapshot, at: r.at } })),
        // 目標の意味から見直す前の状態(過去は消さない)
        ...d.history.map(h => ({ idempotency_key: h.id, journey_id: jid, plan_id: plan.data.id, reason: '目標の意味からの見直し', status: 'archived' as const, payload: { kind: h.kind, snapshot: h.snapshot, at: h.at } })),
      ]);
      if (!revs.ok) return revs;

      // Reflection(本人の記録)
      const refl = await mvpRepo.createMany('reflections', d.reflections.map(r => ({
        idempotency_key: r.id, journey_id: jid, task_id: taskIds.get(r.taskId) ?? null, execution: r.execution, note: r.result || null,
        status: 'confirmed' as const, source_type: 'user_statement' as const,
        payload: { did: r.did, result: r.result, feeling: r.feeling, discovery: r.discovery, followups: r.followups, at: r.at },
      })));
      if (!refl.ok) return refl;
      reflIds = byKey(refl.data);
    }

    // AIの発見(仮説)と、本人が承認した自己認識
    const cands = await mvpRepo.createMany('insight_candidates', d.insights.map(i => ({
      idempotency_key: i.id, journey_id: jid, content: i.text, status: i.status === 'confirmed' ? 'confirmed' as const : i.status,
      source_type: i.source === 'user_statement' ? 'user_statement' as const : 'ai_hypothesis' as const,
      source_reference: i.evidence.map(e => ({ type: e.type, id: e.type === 'reflection' ? reflIds.get(e.id) ?? e.id : e.type === 'task' ? taskIds.get(e.id) ?? e.id : e.id })),
      confirmed_at: i.status === 'confirmed' ? nowIso() : null, payload: { kind: i.kind, edited: i.edited },
    })));
    if (!cands.ok) return cands;
    const candIds = byKey(cands.data);
    const conf = await mvpRepo.createMany('confirmed_insights', d.insights.filter(i => i.wasConfirmed).map(i => ({
      idempotency_key: `${i.id}:c`, journey_id: jid, candidate_id: candIds.get(i.id) ?? null, content: i.text,
      // 承認が取り消されたら行は残したまま archived にする
      status: i.status === 'confirmed' ? 'confirmed' as const : 'archived' as const,
      source_type: i.source === 'user_statement' ? 'user_statement' as const : 'ai_hypothesis' as const,
      confirmed_at: i.status === 'confirmed' ? nowIso() : null, payload: { kind: i.kind },
    })));
    if (!conf.ok) return conf;
    const evs = await mvpRepo.createMany('activity_events', deriveEvents(d).map(e => ({ idempotency_key: e.key, journey_id: jid, event_type: e.type, created_at: e.at, status: 'confirmed' as const, payload: e.payload })));
    if (!evs.ok) return evs;
    return { ok: true, data: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'sync_failed' };
  }
}
