'use client';

import { useState } from 'react';
import s from '../explore/explore.module.css';
import { ai, todayStr } from '@/lib/mvp/client';
import { LEVEL_LABELS, confirmedFacts, suggestReflectionDate, uid, type Draft, type Level, type PlanBody, type Route } from '@/lib/mvp/journey';
import type { AiPlan, AiRoute } from '@/lib/mvp/schema';

interface Props { d: Draft; update: (fn: (x: Draft) => Draft) => void; setErr: (e: string | null) => void }
const lines = (a: string[]) => a.join('\n');
const split = (v: string) => v.split('\n').map(x => x.trim()).filter(Boolean);
const FIELDS: [keyof Route, string, boolean][] = [
  ['policy', '方針', false], ['milestones', 'マイルストーン', true], ['period', '期間の目安', false], ['burden', '費用・時間の負担', false],
  ['obstacles', '障害', true], ['countermeasures', '対策', true], ['alternatives', '代替案', true], ['unverified', '未確認の外部情報', true],
];

export function StrategyStage({ d, update, setErr }: Props) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Route | null>(null);
  const st = d.strategy;
  const live = st.routes.filter(r => !r.archived);

  const ctx = () => ({
    facts: confirmedFacts(d).map(f => ({ kind: f.kind, text: f.text })),
    vision: d.future.text,
    turns: d.future.turns.filter(t => t.answer).map(t => ({ question: t.question, answer: t.answer })),
  });
  const propose = async (again: boolean) => {
    setBusy(true); setErr(null);
    const res = await ai<AiRoute[]>('routes', { ...ctx(), avoidTitles: again ? live.map(r => r.title) : [] });
    if (res) update(x => ({
      ...x, strategy: { ...x.strategy, generated: true, selectedId: null,
        routes: [...x.strategy.routes.map(r => (r.source === 'user_created' ? r : { ...r, archived: true })), ...res.map<Route>(r => ({ ...r, id: uid('r'), source: 'ai', archived: false }))] },
    }));
    else setErr('ルートをうまく作れませんでした。未来像はそのまま残っています。もう一度試すか、自分で作ることもできます。');
    setBusy(false);
  };
  const save = () => {
    if (!editing) return;
    const r = editing;
    update(x => {
      const exists = x.strategy.routes.some(y => y.id === r.id);
      return { ...x, strategy: { ...x.strategy, routes: exists ? x.strategy.routes.map(y => (y.id === r.id ? r : y)) : [...x.strategy.routes, r] } };
    });
    setEditing(null);
  };
  const blank = (): Route => ({ id: uid('r'), title: '', policy: '', milestones: [], period: '', burden: '', obstacles: [], countermeasures: [], alternatives: [], unverified: [], source: 'user_created', archived: false });

  return (
    <>
      <h1>実現ルート</h1>
      <p className={s.lead}>確定した未来像に向かう、3つの異なる道です。どれが正しいということはなく、選ぶのはあなたです。</p>
      <div className={s.card}><span className={s.small}>あなたの未来像</span><div className={s.itemText}>{d.future.text}</div></div>
      {busy && <p className={s.lead}>考えています…</p>}
      {live.length === 0 && !busy && (
        <div className={s.row}>
          <button className={s.btn} onClick={() => propose(false)}>ルートを提案してもらう</button>
          <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditing(blank())}>自分で作る</button>
        </div>
      )}
      {editing && (
        <div className={s.card}>
          <strong>{st.routes.some(y => y.id === editing.id) ? 'ルートを編集' : '自分でルートを作る'}</strong>
          <input type="text" aria-label="ルート名" value={editing.title} placeholder="ルート名" onChange={e => setEditing({ ...editing, title: e.target.value, source: editing.source === 'ai' ? 'user_edited' : editing.source })} />
          {FIELDS.map(([k, label, multi]) => (
            <label key={k} className={s.small}>{label}{multi ? '(1行に1つ)' : ''}
              <textarea rows={multi ? 3 : 2} aria-label={label} value={multi ? lines(editing[k] as string[]) : (editing[k] as string)}
                onChange={e => setEditing({ ...editing, [k]: multi ? split(e.target.value) : e.target.value, source: editing.source === 'ai' ? 'user_edited' : editing.source })} />
            </label>
          ))}
          <div className={s.row}>
            <button className={s.btn} disabled={!editing.title.trim() || !editing.policy.trim()} onClick={save}>保存</button>
            <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditing(null)}>やめる</button>
          </div>
        </div>
      )}
      {live.map(r => (
        <div key={r.id} className={s.card} style={st.selectedId === r.id ? { borderColor: '#5d7260', borderWidth: 2 } : undefined}>
          <div className={s.row}>
            <strong>{r.title}</strong>
            <span className={`${s.badge} ${r.source === 'ai' ? s.badgeAi : ''}`}>{r.source === 'ai' ? 'AIの提案' : r.source === 'user_edited' ? 'あなたが編集' : 'あなたが作成'}</span>
            {st.selectedId === r.id && <span className={s.badge}>選択中</span>}
          </div>
          {FIELDS.map(([k, label, multi]) => (
            <div key={k}>
              <div className={s.small}>{label}{k === 'unverified' && <span className={s.badge} style={{ marginLeft: 6 }}>未確認</span>}</div>
              <div className={s.itemText}>{multi ? ((r[k] as string[]).length ? (r[k] as string[]).map((x, i) => <div key={i}>・{x}</div>) : '—') : (r[k] as string) || '—'}</div>
            </div>
          ))}
          <div className={s.row}>
            <button className={s.btn} onClick={() => update(x => ({ ...x, strategy: { ...x.strategy, selectedId: r.id } }))}>このルートにする</button>
            <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditing(r)}>編集</button>
          </div>
        </div>
      ))}
      {live.length > 0 && (
        <div className={s.card}>
          <strong>どれも違う?</strong>
          <div className={s.row}>
            <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={() => propose(true)}>別の案を出してもらう</button>
            <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditing(blank())}>自分で作る</button>
          </div>
        </div>
      )}
      {st.selectedId && (
        <div className={s.card}>
          <span className={s.small}>選んだ理由(任意)</span>
          <textarea rows={3} aria-label="選んだ理由" value={st.reason} onChange={e => update(x => ({ ...x, strategy: { ...x.strategy, reason: e.target.value } }))} />
        </div>
      )}
      <div className={s.row}>
        <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'future' }))}>未来像にもどる</button>
        <button className={s.btn} disabled={!st.selectedId} onClick={() => update(x => ({ ...x, stage: 'plan' }))}>行動計画へ</button>
      </div>
    </>
  );
}

const bodyOf = (b: Draft['plan']): PlanBody => ({ goal: b.goal, deadline: b.deadline, level: b.level, weeklyHours: b.weeklyHours, milestones: b.milestones, tasks: b.tasks, firstTaskId: b.firstTaskId });

/** 計画の(再)生成。作り直す前の計画は履歴に残す。条件の上書き(Compassからの調整)にも使う */
export function suggestFor(x: Draft): string | null {
  if (!x.plan.level) return null;
  const first = x.plan.tasks.find(t => t.id === x.plan.firstTaskId);
  return suggestReflectionDate(x.plan.level, todayStr(), x.plan.deadline || null, first?.due ?? null);
}

export async function generatePlan(d: Draft, update: Props['update'], setErr: Props['setErr'], over?: { level: Level; weeklyHours: number }): Promise<boolean> {
  const route = d.strategy.routes.find(r => r.id === d.strategy.selectedId);
  const level = over?.level ?? d.plan.level, weeklyHours = over?.weeklyHours ?? d.plan.weeklyHours;
  if (!route || !level || !weeklyHours) return false;
  setErr(null);
  const today = todayStr();
  const res = await ai<AiPlan>('plan', {
    today, deadline: d.plan.deadline, level, weeklyHours, goal: d.plan.goal,
    route: { title: route.title, policy: route.policy, milestones: route.milestones, period: route.period, burden: route.burden },
  });
  if (!res) { setErr('行動計画をうまく作れませんでした。入力した内容と、これまでの計画は残っています。'); return false; }
  update(x => {
    const revisions = x.plan.generated ? [...x.plan.revisions, { id: uid('v'), at: new Date().toISOString(), reason: '挑戦レベル・時間・期限などの変更による再調整', snapshot: bodyOf(x.plan) }] : x.plan.revisions;
    const ms = res.milestones.map(m => ({ id: uid('ms'), title: m.title, due: m.due, obstacle: m.obstacle, countermeasure: m.countermeasure, alternative: m.alternative }));
    const tasks = res.tasks.map(t => ({ id: uid('tk'), milestoneId: ms[t.milestone].id, title: t.title, due: t.due, priority: t.priority, minutes: t.minutes, source: 'ai' as const, state: 'todo' as const, doneAt: null }));
    return { ...x, plan: { ...x.plan, level, weeklyHours, milestones: ms, tasks, firstTaskId: tasks[res.firstIndex]?.id ?? tasks[0]?.id ?? null, generated: true, status: 'draft', revisions, trimmed: res.trimmed } };
  });
  return true;
}

export function PlanStage({ d, update, setErr }: Props) {
  const [busy, setBusy] = useState(false);
  const p = d.plan;
  const route = d.strategy.routes.find(r => r.id === d.strategy.selectedId);
  const locked = p.status === 'confirmed';
  const setPlan = (patch: Partial<Draft['plan']>) => update(x => ({ ...x, plan: { ...x.plan, ...patch } }));
  const today = todayStr();
  const inputsOk = p.goal.trim() && p.deadline >= today && p.deadline !== '' && p.level && (p.weeklyHours ?? 0) > 0;

  const generate = async () => {
    setBusy(true);
    await generatePlan(d, update, setErr);
    setBusy(false);
  };

  const move = (id: string, dir: -1 | 1) => update(x => {
    const t = x.plan.tasks.find(y => y.id === id);
    if (!t) return x;
    const siblings = x.plan.tasks.filter(y => y.milestoneId === t.milestoneId);
    const i = siblings.findIndex(y => y.id === id), j = i + dir;
    if (j < 0 || j >= siblings.length) return x;
    const a = x.plan.tasks.findIndex(y => y.id === siblings[i].id), b = x.plan.tasks.findIndex(y => y.id === siblings[j].id);
    const arr = [...x.plan.tasks]; [arr[a], arr[b]] = [arr[b], arr[a]];
    return { ...x, plan: { ...x.plan, tasks: arr } };
  });
  const patchTask = (id: string, patch: Partial<Draft['plan']['tasks'][number]>) => setPlan({ tasks: p.tasks.map(t => (t.id === id ? { ...t, ...patch, source: 'user' } : t)) });
  const del = (id: string) => setPlan({ tasks: p.tasks.filter(t => t.id !== id), firstTaskId: p.firstTaskId === id ? null : p.firstTaskId });
  const add = (milestoneId: string) => setPlan({ tasks: [...p.tasks, { id: uid('tk'), milestoneId, title: '新しいタスク', due: p.deadline || null, priority: 2, minutes: 30, source: 'user', state: 'todo', doneAt: null }] });
  const canConfirm = p.generated && p.tasks.length > 0 && !!p.firstTaskId && p.tasks.some(t => t.id === p.firstTaskId);

  return (
    <>
      <h1>行動計画</h1>
      {route && <div className={s.card}><span className={s.small}>選んだルート</span><div className={s.itemText}>{route.title}:{route.policy}</div></div>}
      <div className={s.card}>
        <label className={s.small}>目標<textarea rows={2} aria-label="目標" disabled={locked} value={p.goal} onChange={e => setPlan({ goal: e.target.value })} /></label>
        <label className={s.small}>期限<input type="date" aria-label="期限" disabled={locked} min={today} value={p.deadline} onChange={e => setPlan({ deadline: e.target.value })} /></label>
        <div className={s.small}>挑戦レベル</div>
        <div className={s.row}>
          {(Object.keys(LEVEL_LABELS) as Level[]).map(l => (
            <button key={l} className={`${s.btn} ${p.level === l ? '' : s.ghost}`} disabled={locked} aria-pressed={p.level === l} onClick={() => setPlan({ level: l })}>{LEVEL_LABELS[l]}</button>
          ))}
        </div>
        <label className={s.small}>週に確保できる時間(時間)<input type="number" min={0.5} step={0.5} aria-label="週の時間" disabled={locked} value={p.weeklyHours ?? ''} onChange={e => setPlan({ weeklyHours: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        <div className={s.row}>
          <button className={s.btn} disabled={busy || !inputsOk || locked} onClick={generate}>{p.generated ? '条件を変えて計画を作り直す' : '行動計画を作る'}</button>
        </div>
        {p.generated && <span className={s.note}>作り直す前の計画は、履歴として残ります(いま {p.revisions.length} 件)。</span>}
      </div>
      {busy && <p className={s.lead}>考えています…</p>}
      {p.generated && p.trimmed > 0 && <div className={s.card}><span className={s.small}>週{p.weeklyHours}時間・{p.level && LEVEL_LABELS[p.level]}で現実に進められる量に合わせて、タスクを{p.trimmed}件減らしました。</span></div>}
      {p.milestones.map(m => (
        <div key={m.id} className={s.card}>
          <strong>{m.title}</strong>{m.due && <span className={s.small}>目安: {m.due}</span>}
          {m.obstacle && <div className={s.small}>障害:{m.obstacle}</div>}
          {m.countermeasure && <div className={s.small}>対策:{m.countermeasure}</div>}
          {m.alternative && <div className={s.small}>代替行動:{m.alternative}</div>}
          {p.tasks.filter(t => t.milestoneId === m.id).map(t => (
            <div key={t.id} className={s.item}>
              <div className={s.row}>
                <input type="radio" name="first" aria-label={`最初の一歩: ${t.title}`} disabled={locked} checked={p.firstTaskId === t.id} onChange={() => setPlan({ firstTaskId: t.id })} />
                <input type="text" aria-label="タスク名" disabled={locked} value={t.title} onChange={e => patchTask(t.id, { title: e.target.value })} />
              </div>
              <div className={s.row}>
                <input type="date" aria-label="タスク期限" disabled={locked} value={t.due ?? ''} onChange={e => patchTask(t.id, { due: e.target.value || null })} />
                <span className={s.badge}>優先 {t.priority}</span><span className={s.badge}>{t.minutes}分</span>
                {t.source === 'user' && <span className={s.badge}>あなたが編集</span>}
                {p.firstTaskId === t.id && <span className={s.badge}>最初の一歩</span>}
              </div>
              {!locked && (
                <div className={s.row}>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => move(t.id, -1)} aria-label="上へ">↑</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => move(t.id, 1)} aria-label="下へ">↓</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => del(t.id)}>削除</button>
                </div>
              )}
            </div>
          ))}
          {!locked && <button className={`${s.btn} ${s.ghost}`} onClick={() => add(m.id)}>タスクを足す</button>}
        </div>
      ))}
      {p.generated && !p.firstTaskId && <p className={s.note}>「最初の一歩」を1つ選んでください(確定に必要です)。</p>}
      <div className={s.row}>
        <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'strategy' }))}>ルートにもどる</button>
        {!locked
          ? <button className={s.btn} disabled={!canConfirm} onClick={() => setPlan({ status: 'confirmed', firstConfirmedAt: p.firstConfirmedAt ?? new Date().toISOString() })}>この計画で確定する</button>
          : <button className={`${s.btn} ${s.ghost}`} onClick={() => setPlan({ status: 'draft' })}>あとから直す</button>}
      </div>
      {locked && (
        <div className={s.row}>
          <p className={s.note}>行動計画を確定しました。</p>
          <button className={s.btn} onClick={() => update(x => ({ ...x, stage: 'compass', compass: x.compass.nextReflectionOn ? x.compass : { ...x.compass, nextReflectionOn: suggestFor(x) } }))}>My Compassへ</button>
        </div>
      )}
    </>
  );
}
