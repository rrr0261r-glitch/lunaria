'use client';

import { useEffect, useState } from 'react';
import s from '../explore/explore.module.css';
import { todayStr } from '@/lib/mvp/client';
import { LEVEL_LABELS, TASK_STATE_LABELS, type Draft, type Level, type TaskState } from '@/lib/mvp/journey';
import { generatePlan, suggestFor } from './StrategyPlan';

interface Props { d: Draft; update: (fn: (x: Draft) => Draft) => void; setErr: (e: string | null) => void }

// Action Plan: 確定した行動計画の「いま」。優先タスク・振り返り日・条件の調整(旧 My Compass の内容)
// Compass は「こころが動くこと」を残す場所になったため、計画に関するものはここで扱う。
export function ActionPlanBoard({ d, update, setErr }: Props) {
  const p = d.plan;
  const [level, setLevel] = useState<Level | null>(p.level);
  const [hours, setHours] = useState<string>(p.weeklyHours ? String(p.weeklyHours) : '');
  const [busy, setBusy] = useState(false);
  const route = d.strategy.routes.find(r => r.id === d.strategy.selectedId);
  const today = todayStr();
  const state = (t: Draft['plan']['tasks'][number]): TaskState => t.state ?? 'todo';
  const left = Math.max(0, Math.ceil((Date.parse(p.deadline) - Date.parse(today)) / 86400000));
  const open = p.tasks.filter(t => state(t) !== 'done');
  const priority = [...open].sort((a, b) => a.priority - b.priority || (a.due ?? '9999') .localeCompare(b.due ?? '9999')).slice(0, 3);
  const suggested = suggestFor(d);
  // 振り返り日が未設定(以前の形式で確定した計画など)なら、提案の日付を入れておく(いつでも変えられる)
  useEffect(() => {
    if (d.compass.nextReflectionOn || !suggested) return;
    const t = setTimeout(() => update(x => (x.compass.nextReflectionOn ? x : { ...x, compass: { ...x.compass, nextReflectionOn: suggested, reflectionEdited: false } })), 0);
    return () => clearTimeout(t);
  }, [d.compass.nextReflectionOn, suggested, update]);
  const changed = (level !== p.level || Number(hours) !== p.weeklyHours) && !!level && Number(hours) > 0;

  const setState = (id: string, st: TaskState) => update(x => ({
    ...x, plan: { ...x.plan, tasks: x.plan.tasks.map(t => (t.id === id ? { ...t, state: st, doneAt: st === 'done' ? new Date().toISOString() : null } : t)) },
  }));

  const adjust = async () => {
    if (!level) return;
    setBusy(true);
    const ok = await generatePlan(d, update, setErr, { level, weeklyHours: Number(hours) });
    if (ok) update(x => ({ ...x, stage: 'plan', compass: x.compass.reflectionEdited ? x.compass : { ...x.compass, nextReflectionOn: suggestFor(x) } }));
    setBusy(false);
  };

  const TaskRow = ({ t }: { t: Draft['plan']['tasks'][number] }) => (
    <div className={s.item}>
      <div className={`${s.itemText} ${state(t) === 'done' ? s.itemDel : ''}`}>{t.title}</div>
      <div className={s.row}>
        {t.due && <span className={s.badge}>期限 {t.due}</span>}
        {t.id === p.firstTaskId && <span className={s.badge}>最初の一歩</span>}
        {(Object.keys(TASK_STATE_LABELS) as TaskState[]).map(st => (
          <button key={st} className={`${s.btn} ${state(t) === st ? '' : s.ghost}`} aria-pressed={state(t) === st} aria-label={`${t.title}を${TASK_STATE_LABELS[st]}にする`} onClick={() => setState(t.id, st)}>{TASK_STATE_LABELS[st]}</button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <h1>Action Plan</h1>
      <p className={s.note}>行動計画を確定しました。「行動計画を編集する」から、いつでも直せます。</p>
      <div className={s.card}>
        <span className={s.small}>あなたが確定した未来</span>
        <div style={{ fontSize: 22, lineHeight: 1.7 }} aria-label="確定した未来像">{d.future.text}</div>
      </div>
      <div className={s.card}>
        <div className={s.itemText}>目標:{p.goal}</div>
        <div className={s.itemText}>期限:{p.deadline}(あと{left}日)</div>
        {route && <div className={s.itemText}>選んだルート:{route.title}</div>}
        <div className={s.itemText}>挑戦レベル:{p.level && LEVEL_LABELS[p.level]} / 週{p.weeklyHours}時間</div>
        {p.status !== 'confirmed' && <span className={s.badge}>計画は未確定(確認すると確定します)</span>}
      </div>

      <div className={s.card}>
        <strong>いま優先したいこと</strong>
        {priority.length === 0 && <span className={s.small}>未完了のタスクはありません</span>}
        {priority.map(t => <TaskRow key={t.id} t={t} />)}
      </div>

      <div className={s.card}>
        <strong>次回の振り返り日</strong>
        <input type="date" aria-label="次回の振り返り日" min={today} value={d.compass.nextReflectionOn ?? ''}
          onChange={e => update(x => ({ ...x, compass: { ...x.compass, nextReflectionOn: e.target.value || null, reflectionEdited: true } }))} />
        {suggested && <span className={s.note}>提案:{suggested}(挑戦レベルと最初の一歩の期限から決めた目安です。いつでも変えられます){d.compass.nextReflectionOn !== suggested && <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, compass: { ...x.compass, nextReflectionOn: suggested, reflectionEdited: false } }))}>提案に戻す</button>}</span>}
        <span className={s.note}>アプリ内の案内のみです(外部への通知はありません)。</span>
      </div>

      <div className={s.card}>
        <strong>行動を確かめる期間</strong>
        <label className={s.small}>計画の確定から(日)
          <input type="number" min={1} max={90} aria-label="観察期間(日)" value={d.compass.observationDays}
            onChange={e => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 90) update(x => ({ ...x, compass: { ...x.compass, observationDays: n } })); }} />
        </label>
        <span className={s.note}>この期間内に、1つ以上の行動があなたの記録で確認できたかを、全体の指標として数えます。初期設定は14日です。</span>
      </div>

      <div className={s.card}>
        <strong>挑戦レベルと活動時間を変える</strong>
        <div className={s.row}>
          {(Object.keys(LEVEL_LABELS) as Level[]).map(l => <button key={l} className={`${s.btn} ${level === l ? '' : s.ghost}`} aria-pressed={level === l} onClick={() => setLevel(l)}>{LEVEL_LABELS[l]}</button>)}
        </div>
        <label className={s.small}>週に確保できる時間(時間)<input type="number" min={0.5} step={0.5} aria-label="週の時間(調整)" value={hours} onChange={e => setHours(e.target.value)} /></label>
        <button className={s.btn} disabled={busy || !changed} onClick={adjust}>{busy ? '調整しています…' : 'この条件で計画を調整する'}</button>
        <span className={s.note}>調整すると新しい計画を作り、前の計画は履歴に残ります。確認してから確定します。</span>
      </div>

      <div className={s.card}>
        <strong>すべてのタスク</strong>
        {p.milestones.map(m => (
          <div key={m.id}>
            <div className={s.small}>{m.title}</div>
            {p.tasks.filter(t => t.milestoneId === m.id).map(t => <TaskRow key={t.id} t={t} />)}
          </div>
        ))}
      </div>

      <div className={s.row}>
        <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'plan', plan: { ...x.plan, status: 'draft' } }))}>行動計画を編集する</button>
        <button className={s.btn} onClick={() => update(x => ({ ...x, stage: 'reflect' }))}>振り返りへ</button>
      </div>
    </>
  );
}
