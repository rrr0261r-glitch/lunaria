'use client';

import { useState } from 'react';
import Link from 'next/link';
import s from '../explore/explore.module.css';
import { ai, todayStr } from '@/lib/mvp/client';
import {
  EXEC_LABELS, INSIGHT_LABELS, confirmedInsights, uid,
  type Draft, type Execution, type Insight, type Reflection,
} from '@/lib/mvp/journey';
import type { AiInsight } from '@/lib/mvp/schema';
import { suggestFor } from './StrategyPlan';
import { PerspectivePanel } from './Perspectives';
import { journalRecords } from '@/lib/journal/store';

interface Props { d: Draft; update: (fn: (x: Draft) => Draft) => void; setErr: (e: string | null) => void }
type Turn = { intent: string; question: string };

const recText = (r: Reflection, title: string) =>
  `${title} / ${EXEC_LABELS[r.execution]}${r.did ? ` / 行ったこと: ${r.did}` : ''}${r.result ? ` / 結果: ${r.result}` : ''}${r.discovery ? ` / 発見: ${r.discovery}` : ''}`;

// ── Reflection ──
export function ReflectStage({ d, update, setErr }: Props) {
  const p = d.plan;
  const [taskId, setTaskId] = useState<string | null>(null);
  const [exec, setExec] = useState<Execution | null>(null);
  const [f, setF] = useState({ did: '', result: '', feeling: '', discovery: '' });
  const [lastId, setLastId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const last = d.reflections.find(r => r.id === lastId) ?? null;
  const taskOf = (id: string) => p.tasks.find(t => t.id === id);
  const reflected = new Set(d.reflections.map(r => r.taskId));
  const openQ = last?.followups.find(q => q.answer === null);

  const save = () => {
    const t = taskId ? taskOf(taskId) : null;
    if (!t || !exec) return;
    const r: Reflection = { id: uid('rf'), taskId: t.id, execution: exec, ...f, at: new Date().toISOString(), followups: [] };
    update(x => ({
      ...x, reflections: [...x.reflections, r],
      // 本人の記録に合わせてタスクの状態も更新する(完了→完了、一部実行/別の行動→進行中)
      plan: { ...x.plan, tasks: x.plan.tasks.map(y => (y.id === t.id ? (exec === 'done' ? { ...y, state: 'done' as const, doneAt: r.at } : exec === 'not_started' ? y : { ...y, state: y.state === 'done' ? 'done' as const : 'doing' as const }) : y)) },
      compass: x.compass.reflectionEdited ? x.compass : { ...x.compass, nextReflectionOn: suggestFor(x) },
    }));
    setLastId(r.id); setTaskId(null); setExec(null); setF({ did: '', result: '', feeling: '', discovery: '' });
  };

  const talk = async () => {
    if (!last) return;
    const t = taskOf(last.taskId);
    setBusy(true); setErr(null);
    const res = await ai<Turn>('reflect_turn', { reflect: { taskTitle: t?.title ?? '', execution: last.execution, did: last.did, result: last.result, feeling: last.feeling, discovery: last.discovery, turns: last.followups.filter(x => x.answer).map(x => ({ question: x.question, answer: x.answer })) } });
    if (res) update(x => ({ ...x, reflections: x.reflections.map(r => (r.id === last.id ? { ...r, followups: [...r.followups, { id: uid('rq'), intent: res.intent, question: res.question, answer: null }] } : r)) }));
    else setErr('追加の質問をうまく作れませんでした。記録はもう保存されています。');
    setBusy(false);
  };
  const reply = (a: string) => update(x => ({ ...x, reflections: x.reflections.map(r => (r.id === lastId ? { ...r, followups: r.followups.map(q => (q.answer === null ? { ...q, answer: a } : q)) } : r)) }));

  return (
    <>
      <h1>振り返り</h1>
      <p className={s.lead}>できたことも、できなかったことも、そのまま記録できます。簡単な記録だけで終えて大丈夫です。</p>
      <p className={s.note}>Journal や過去の Journey も含めて振り返るなら <Link href="/history/reflect">記録全体から振り返る</Link></p>

      {last && (
        <div className={s.card}>
          <span className={s.badge}>記録しました</span>
          <div className={s.itemText}>{taskOf(last.taskId)?.title}:{EXEC_LABELS[last.execution]}</div>
          {last.followups.filter(q => q.answer !== null).map(q => (
            <div key={q.id}><div className={s.small}>{q.question}</div><div className={s.itemText}>{q.answer}</div></div>
          ))}
          {openQ && (
            <>
              <div className={s.intent}>{openQ.intent}</div>
              <div className={s.question}>{openQ.question}</div>
              <FollowAnswer onSubmit={reply} />
              <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, reflections: x.reflections.map(r => (r.id === lastId ? { ...r, followups: r.followups.filter(q => q.answer !== null) } : r)) }))}>答えない</button>
            </>
          )}
          {busy && <span className={s.small}>考えています…</span>}
          {!openQ && <div className={s.row}>
            <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={talk}>AIともう少し話す(任意)</button>
          </div>}
          {!openQ && (last.discovery || last.feeling || last.result) && (
            <PerspectivePanel d={d} update={update} stage="reflect" target={last.discovery || last.feeling || last.result} targetId={last.id} setErr={setErr} />
          )}
        </div>
      )}

      <div className={s.card}>
        <strong>振り返るタスク</strong>
        {p.tasks.map(t => (
          <label key={t.id} className={s.opt}>
            <input type="radio" name="rtask" checked={taskId === t.id} onChange={() => setTaskId(t.id)} />
            <span>{t.title}{reflected.has(t.id) && <span className={s.badge} style={{ marginLeft: 6 }}>記録あり</span>}</span>
          </label>
        ))}
      </div>

      {taskId && (
        <div className={s.card}>
          <strong>{taskOf(taskId)?.title}</strong>
          <div className={s.small}>実行状況</div>
          <div className={s.row}>
            {(Object.keys(EXEC_LABELS) as Execution[]).map(e => <button key={e} className={`${s.btn} ${exec === e ? '' : s.ghost}`} aria-pressed={exec === e} onClick={() => setExec(e)}>{EXEC_LABELS[e]}</button>)}
          </div>
          {([['did', '実際に行ったこと'], ['result', '結果'], ['feeling', '感じたこと(任意)'], ['discovery', '新しい発見(任意)']] as const).map(([k, label]) => (
            <label key={k} className={s.small}>{label}<textarea rows={2} aria-label={label} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
          ))}
          <button className={s.btn} disabled={!exec} onClick={save}>記録して終える</button>
        </div>
      )}

      {d.reflections.length > 0 && (
        <div className={s.card}>
          <strong>次回の振り返り日</strong>
          <input type="date" aria-label="次回の振り返り日" min={todayStr()} value={d.compass.nextReflectionOn ?? ''} onChange={e => update(x => ({ ...x, compass: { ...x.compass, nextReflectionOn: e.target.value || null, reflectionEdited: true } }))} />
          <span className={s.note}>提案の日付が入っています。いつでも変えられます。</span>
        </div>
      )}

      <div className={s.row}>
        <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'compass' }))}>My Compassにもどる</button>
        <button className={s.btn} disabled={d.reflections.length === 0} onClick={() => update(x => ({ ...x, stage: 'evolution' }))}>My Evolutionへ</button>
      </div>
    </>
  );
}

function FollowAnswer({ onSubmit }: { onSubmit: (a: string) => void }) {
  const [v, setV] = useState('');
  return (<><textarea rows={3} aria-label="追加の質問への答え" value={v} onChange={e => setV(e.target.value)} /><button className={s.btn} disabled={!v.trim()} onClick={() => onSubmit(v.trim())}>答える</button></>);
}

// ── My Evolution ──
export function EvolutionStage({ d, update, setErr }: Props) {
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  // Journal(今日・暦)の記録 = Journey と共通の履歴。AIに渡すかは本人が選ぶ(既定は渡さない)
  const [journal] = useState(() => journalRecords(30));
  const [useJournal, setUseJournal] = useState(false);
  const title = (id: string) => d.plan.tasks.find(t => t.id === id)?.title ?? '(タスク)';
  const timeline = [
    ...d.reflections.map(r => ({ at: r.at, key: r.id, label: `振り返り:${title(r.taskId)}(${EXEC_LABELS[r.execution]})`, detail: [r.did && `行ったこと: ${r.did}`, r.result && `結果: ${r.result}`, r.discovery && `発見: ${r.discovery}`].filter(Boolean).join(' / ') })),
    ...d.plan.tasks.filter(t => t.doneAt).map(t => ({ at: t.doneAt as string, key: `done_${t.id}`, label: `完了:${t.title}`, detail: '' })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const records = () => [
    ...d.reflections.map(r => ({ id: r.id, type: 'reflection' as const, text: recText(r, title(r.taskId)) })),
    ...d.plan.tasks.filter(t => t.doneAt).map(t => ({ id: t.id, type: 'task' as const, text: `完了したタスク: ${t.title}` })),
    ...(useJournal ? journal.map(j => ({ id: j.id, type: 'journal' as const, text: `${j.date} の Journal: ${j.text}` })) : []),
  ];
  const evText = (e: Insight['evidence'][number]) => {
    if (e.type === 'reflection') { const r = d.reflections.find(x => x.id === e.id); return r ? recText(r, title(r.taskId)) : '(記録)'; }
    if (e.type === 'journal') { const j = journal.find(x => x.id === e.id); return j ? `Journal ${j.date}: ${j.text}` : `Journal ${e.id.replace('journal:', '')}(この端末に記録がありません)`; }
    return `完了:${title(e.id)}`;
  };
  const canFind = d.reflections.length > 0 || (useJournal && journal.length > 0);

  const find = async () => {
    setBusy(true); setErr(null);
    const res = await ai<{ insights: AiInsight[]; note: string | null }>('insights', { records: records() });
    if (res) update(x => ({
      ...x, evolution: { generated: true, note: res.note },
      insights: [...x.insights, ...res.insights.map<Insight>(i => ({ id: uid('in'), kind: i.kind, text: i.text, evidence: i.evidence, status: 'draft', edited: false, source: 'ai_hypothesis', wasConfirmed: false }))],
    }));
    else setErr('AIでの発見に失敗しました。記録はそのまま残っています。');
    setBusy(false);
  };
  const setI = (id: string, patch: Partial<Insight>) => update(x => ({ ...x, insights: x.insights.map(i => (i.id === id ? { ...i, ...patch, wasConfirmed: i.wasConfirmed || patch.status === 'confirmed' } : i)) }));
  const choose = (choice: 'continue' | 'adjust' | 'review_goal') => update(x => {
    const base = { ...x, choices: [...x.choices, { id: uid('ch'), at: new Date().toISOString(), choice }] };
    if (choice === 'review_goal') {
      // 目標の意味から見直す: 見直し前の状態を履歴に残し、Future に戻る(過去の計画・記録は消さない)
      return { ...base, stage: 'future' as const, future: { ...x.future, status: 'draft' as const },
        history: [...x.history, { id: uid('h'), at: new Date().toISOString(), kind: 'goal_review' as const, snapshot: { futureText: x.future.text, plan: { goal: x.plan.goal, deadline: x.plan.deadline, level: x.plan.level, weeklyHours: x.plan.weeklyHours, milestones: x.plan.milestones, tasks: x.plan.tasks, firstTaskId: x.plan.firstTaskId }, routeId: x.strategy.selectedId } }] };
    }
    return { ...base, stage: 'compass' as const };
  });
  const shown = d.insights.filter(i => i.status !== 'deleted' && i.status !== 'confirmed');
  const confirmed = confirmedInsights(d);

  return (
    <>
      <h1>My Evolution</h1>
      <p className={s.lead}>あなたの実際の行動と記録を、時間の順に並べています。</p>
      <p className={s.note}>Journal を含めた、気持ちの言葉や願い・制約の移り変わりは <Link href="/history/evolution">記録全体の Evolution</Link></p>
      <div className={s.card}>
        <strong>行動の履歴</strong>
        {timeline.length === 0 && <span className={s.small}>まだ記録がありません</span>}
        {timeline.map(e => (
          <div key={e.key} className={s.item}><div className={s.small}>{e.at.slice(0, 10)}</div><div className={s.itemText}>{e.label}</div>{e.detail && <div className={s.quote}>{e.detail}</div>}</div>
        ))}
      </div>

      <div className={s.card}>
        <strong>確定した自己認識</strong>
        {confirmed.length === 0 && <span className={s.small}>あなたが承認したものだけが、ここに並びます</span>}
        {confirmed.map(i => (
          <div key={i.id} className={s.item}>
            <div className={s.row}><span className={s.badge}>{INSIGHT_LABELS[i.kind]}</span>{i.edited && <span className={s.badge}>あなたが編集</span>}</div>
            <div className={s.itemText}>{i.text}</div>
          </div>
        ))}
      </div>

      <div className={s.card}>
        <strong>新しい発見の仮説(AI)</strong>
        {journal.length > 0 && (
          <label className={s.opt}>
            <input type="checkbox" checked={useJournal} onChange={() => setUseJournal(v => !v)} />
            <span>Journal の記録(直近{journal.length}日分)も根拠に使う<br /><span className={s.note}>オンにすると、その本文がAIに渡されます。占いの結果は渡しません。</span></span>
          </label>
        )}
        <button className={`${s.btn} ${s.ghost}`} disabled={busy || !canFind} onClick={find}>{busy ? '探しています…' : d.evolution.generated ? 'もう一度探す' : '記録から探してみる'}</button>
        {d.evolution.note && <span className={s.note}>{d.evolution.note}</span>}
        {shown.map(i => (
          <div key={i.id} className={s.item}>
            <div className={s.row}>
              <span className={`${s.badge} ${s.badgeAi}`}>AIの仮説</span><span className={s.badge}>{INSIGHT_LABELS[i.kind]}</span>
              {i.status === 'held' && <span className={s.badge}>保留</span>}
            </div>
            {editId === i.id ? (
              <>
                <input type="text" aria-label="仮説を編集" value={editText} onChange={e => setEditText(e.target.value)} />
                <div className={s.row}>
                  <button className={s.btn} onClick={() => { const t = editText.trim(); if (t) setI(i.id, { text: t, edited: true, source: 'user_statement', status: 'confirmed' }); setEditId(null); }}>保存</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditId(null)}>やめる</button>
                </div>
              </>
            ) : (
              <>
                <div className={s.itemText}>{i.text}</div>
                {i.evidence.map(e => <div key={e.id} className={s.quote}>根拠{e.type === 'journal' ? '(Journal)' : ''}:{evText(e)}</div>)}
                <div className={s.row}>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setI(i.id, { status: 'confirmed' })}>承認</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setI(i.id, { status: 'held' })}>保留</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => { setEditId(i.id); setEditText(i.text); }}>編集</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setI(i.id, { status: 'deleted' })}>削除</button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      <div className={s.card}>
        <strong>これから</strong>
        <div className={s.row}>
          <button className={s.btn} onClick={() => choose('continue')}>今の計画を継続する</button>
          <button className={`${s.btn} ${s.ghost}`} onClick={() => choose('adjust')}>行動やペースを調整する</button>
          <button className={`${s.btn} ${s.ghost}`} onClick={() => choose('review_goal')}>目標の意味から見直す</button>
        </div>
        <span className={s.note}>見直しても、これまでの計画と記録は消えず、履歴として残ります。</span>
      </div>
      <div className={s.row}><button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'reflect' }))}>振り返りにもどる</button></div>
    </>
  );
}
