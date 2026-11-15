'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import s from '../explore/explore.module.css';
import { ai } from '@/lib/mvp/client';
import { StrategyStage, PlanStage } from './StrategyPlan';
import { CompassStage } from './Compass';
import { ReflectStage, EvolutionStage } from './ReflectEvolution';
import { drafts } from '@/lib/mvp/repository';
import { syncDraft } from '@/lib/mvp/sync';
import {
  DKIND_LABELS, DKINDS, THEMES, confirmedFacts, newDraft, normalizeDraft, uid,
  type DItem, type DKind, type Draft, type Stage,
} from '@/lib/mvp/journey';
import type { AiDiscoveryItem } from '@/lib/mvp/schema';

const KEY = 'current';
const STAGES: [Stage, string][] = [['explore', 'Explore'], ['discovery', 'Discovery'], ['future', 'Future'], ['strategy', 'Strategy'], ['plan', 'Plan'], ['compass', 'Compass'], ['reflect', 'Reflect'], ['evolution', 'Evolution']];
type Turn = { intent: string; question: string; ready?: boolean };

export default function JourneyFlow() {
  const [d, setD] = useState<Draft | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [local, setLocal] = useState(true);
  const [cloud, setCloud] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [addKind, setAddKind] = useState<DKind>('wish');
  const [addText, setAddText] = useState('');
  const ready = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => { const saved = drafts.load<Draft>(KEY); setD(saved ? normalizeDraft(saved) : newDraft()); ready.current = true; }, 0);
    return () => clearTimeout(t);
  }, []);

  // 端末に即保存 → すこし置いてクラウドへ同期(失敗しても入力は残る)
  useEffect(() => {
    if (!d || !ready.current) return;
    const t = setTimeout(async () => {
      if (d.messages.length === 0 && !d.future.text) return;
      const r = await syncDraft(d);
      setCloud(r.ok ? 'ok' : 'fail');
    }, 800);
    return () => clearTimeout(t);
  }, [d]);

  const update = useCallback((fn: (x: Draft) => Draft) => {
    setD(prev => {
      if (!prev) return prev;
      const next = { ...fn(prev), updatedAt: new Date().toISOString() };
      setLocal(drafts.save(KEY, next));
      return next;
    });
  }, []);

  if (!d) return <div className={s.wrap} />;
  const lastAi = [...d.messages].reverse().find(m => m.role === 'ai');
  const lastIsAi = d.messages[d.messages.length - 1]?.role === 'ai';

  // ── Explore ──
  const send = async () => {
    const text = input.trim();
    if (!text) return;
    const msgs = [...d.messages, { id: uid('m'), role: 'user' as const, content: text, at: new Date().toISOString() }];
    update(x => ({ ...x, messages: msgs }));
    setInput('');
    setBusy(true); setErr(null);
    const t = await ai<Turn>('explore_turn', { theme: d.theme, messages: msgs.map(m => ({ role: m.role, content: m.content })) });
    if (t) update(x => ({ ...x, ready: x.ready || !!t.ready, messages: [...x.messages, { id: uid('m'), role: 'ai', content: t.question, intent: t.intent, at: new Date().toISOString() }] }));
    else setErr('AIの質問をうまく作れませんでした。書いた内容は残っています。もう一度送るか、「ここまでを整理する」に進めます。');
    setBusy(false);
  };

  // ── Discovery ──
  const organize = async () => {
    update(x => ({ ...x, stage: 'discovery' }));
    if (d.discoveryGenerated) return;
    setBusy(true); setErr(null);
    const items = await ai<AiDiscoveryItem[]>('discovery', { messages: d.messages.map(m => ({ role: m.role, content: m.content })) });
    if (items) {
      const users = d.messages.filter(m => m.role === 'user');
      update(x => ({
        ...x, discoveryGenerated: true,
        discovery: [...x.discovery, ...items.map<DItem>(i => ({
          id: uid('d'), kind: i.kind, text: i.text, origin: i.origin,
          source: i.origin === 'statement' ? 'user_statement' : i.origin === 'summary' ? 'ai_summary' : 'ai_hypothesis',
          quote: i.quote, messageId: i.quote ? (users.find(m => m.content.includes(i.quote!))?.id ?? null) : null,
          status: 'draft', edited: false,
        }))],
      }));
    } else setErr('AIでの整理に失敗しました。対話の内容は残っています。自分で項目を足すこともできます。');
    setBusy(false);
  };
  const setItem = (id: string, patch: Partial<DItem>) =>
    update(x => ({ ...x, discovery: x.discovery.map(i => (i.id === id ? { ...i, ...patch } : i)) }));

  // ── Future ──
  const openTurn = d.future.turns.find(t => t.answer === null);
  const askFuture = async () => {
    setBusy(true); setErr(null);
    const t = await ai<Turn>('future_turn', {
      facts: confirmedFacts(d).map(f => ({ kind: DKIND_LABELS[f.kind], text: f.text })),
      vision: d.future.text,
      turns: d.future.turns.filter(x => x.answer).map(x => ({ question: x.question, answer: x.answer })),
    });
    if (t) update(x => ({ ...x, future: { ...x.future, turns: [...x.future.turns, { id: uid('t'), intent: t.intent, question: t.question, answer: null }] } }));
    else setErr('問いをうまく作れませんでした。書いた未来像は残っています。');
    setBusy(false);
  };

  const confirmed = confirmedFacts(d);

  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <div className={s.steps} style={{ flexWrap: 'wrap' }}>
          {STAGES.map(([k, n], i) => <span key={k} className={k === d.stage ? s.on : ''}>{i > 0 ? '・' : ''}{n}</span>)}
        </div>
        {!local && <div className={s.err}>この端末に下書きを保存できませんでした。画面を閉じると内容が消えます。</div>}
        {cloud === 'fail' && <div className={s.err}>クラウドへの保存に失敗しました(この端末には保存済みです)。ログインや通信を確認して、もう一度操作すると再送されます。</div>}
        {err && <div className={s.err}>{err}</div>}

        {d.stage === 'explore' && (
          <>
            <h1>いま、考えていること</h1>
            <p className={s.lead}>まとまっていなくて大丈夫です。テーマは選ばなくても始められます。</p>
            <div className={s.row}>
              {THEMES.map(t => (
                <button key={t} className={`${s.btn} ${d.theme === t ? '' : s.ghost}`} aria-pressed={d.theme === t} onClick={() => update(x => ({ ...x, theme: x.theme === t ? null : t }))}>{t}</button>
              ))}
            </div>
            {d.messages.map(m => (
              <div key={m.id} className={s.card}>
                <span className={`${s.badge} ${m.role === 'ai' ? s.badgeAi : ''}`}>{m.role === 'user' ? 'あなた' : 'AIの質問'}</span>
                {m.intent && <div className={s.intent}>{m.intent}</div>}
                <div className={m.role === 'ai' ? s.question : s.itemText}>{m.content}</div>
              </div>
            ))}
            {busy && <p className={s.lead}>考えています…</p>}
            {d.ready && <div className={s.card}><span className={s.small}>ここまでで、整理に進めそうです。もう少し話してもかまいません。</span></div>}
            <textarea rows={5} value={input} onChange={e => setInput(e.target.value)} aria-label="あなたの言葉" placeholder={lastIsAi && lastAi ? '答える、または自由に書く' : 'いま頭にあることを自由に'} />
            <div className={s.row}>
              <button className={s.btn} disabled={busy || !input.trim()} onClick={send}>送る</button>
              <button className={`${s.btn} ${s.ghost}`} disabled={busy || d.messages.length === 0} onClick={organize}>ここまでを整理する</button>
            </div>
            <p className={s.note}>下書きはこの端末に保存され、ログイン中はクラウド(Supabase)にも同期されます。</p>
          </>
        )}

        {d.stage === 'discovery' && (
          <>
            <h1>言葉を、分けてみました</h1>
            <p className={s.lead}>どの項目も、あなたが承認するまでは確定しません。「AIの推測」は外れていることもあります。</p>
            {busy && <p className={s.lead}>整理しています…</p>}
            {DKINDS.map(k => {
              const list = d.discovery.filter(i => i.kind === k && i.status !== 'deleted');
              return (
                <div key={k} className={s.card}>
                  <strong>{DKIND_LABELS[k]}</strong>
                  {list.length === 0 && <span className={s.small}>まだありません</span>}
                  {list.map(i => (
                    <div key={i.id} className={s.item}>
                      <div className={s.row}>
                        <span className={`${s.badge} ${i.source === 'user_statement' ? '' : s.badgeAi}`}>
                          {i.source === 'user_statement' ? (i.edited ? 'あなたの言葉(編集)' : 'あなたの発言') : i.source === 'ai_summary' ? 'AIの要約' : 'AIの仮説'}
                        </span>
                        <span className={s.badge}>{i.status === 'confirmed' ? '承認済み' : i.status === 'held' ? '保留' : '未確認'}</span>
                      </div>
                      {editId === i.id ? (
                        <>
                          <input type="text" value={editText} onChange={e => setEditText(e.target.value)} aria-label="編集" />
                          <div className={s.row}>
                            <button className={s.btn} onClick={() => { const t = editText.trim(); if (t) setItem(i.id, { text: t, edited: true, source: 'user_statement', status: 'confirmed' }); setEditId(null); }}>保存</button>
                            <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditId(null)}>やめる</button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className={s.itemText}>{i.text}</div>
                          {i.quote && <div className={s.quote}>原文:「{i.quote}」</div>}
                          <div className={s.row}>
                            <button className={`${s.btn} ${s.ghost}`} onClick={() => setItem(i.id, { status: 'confirmed' })}>承認</button>
                            <button className={`${s.btn} ${s.ghost}`} onClick={() => setItem(i.id, { status: 'held' })}>保留</button>
                            <button className={`${s.btn} ${s.ghost}`} onClick={() => { setEditId(i.id); setEditText(i.text); }}>編集</button>
                            <button className={`${s.btn} ${s.ghost}`} onClick={() => setItem(i.id, { status: 'deleted' })}>削除</button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
            <div className={s.card}>
              <strong>自分で足す</strong>
              <input type="text" value={addText} onChange={e => setAddText(e.target.value)} aria-label="足す内容" placeholder="足したいこと" />
              <div className={s.row}>
                <select value={addKind} onChange={e => setAddKind(e.target.value as DKind)} aria-label="種類">
                  {DKINDS.filter(k => k !== 'possibility').map(k => <option key={k} value={k}>{DKIND_LABELS[k]}</option>)}
                </select>
                <button className={`${s.btn} ${s.ghost}`} disabled={!addText.trim()} onClick={() => {
                  const t = addText.trim();
                  update(x => ({ ...x, discovery: [...x.discovery, { id: uid('d'), kind: addKind, text: t, origin: 'statement', source: 'user_statement', quote: null, messageId: null, status: 'confirmed', edited: false }] }));
                  setAddText('');
                }}>足す</button>
              </div>
            </div>
            <div className={s.row}>
              {!d.discoveryGenerated && <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={organize}>AIでもう一度整理する</button>}
              <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'explore' }))}>対話にもどる</button>
              <button className={s.btn} onClick={() => update(x => ({ ...x, stage: 'future' }))}>未来を描く</button>
            </div>
            {confirmed.length === 0 && <p className={s.note}>承認した項目が0件でも先に進めますが、AIには「承認済みの項目」だけが渡されます。</p>}
          </>
        )}

        {d.stage === 'future' && (
          <>
            <h1>望む未来</h1>
            <p className={s.lead}>いまの制約は、いったん横に置いて大丈夫です。あなたの言葉で書いてください。</p>
            <textarea rows={6} value={d.future.text} disabled={d.future.status === 'confirmed'} onChange={e => update(x => ({ ...x, future: { ...x.future, text: e.target.value } }))} aria-label="望む未来" />
            {d.future.turns.map(t => (
              <div key={t.id} className={s.card}>
                <div className={s.intent}>{t.intent}</div>
                <div className={s.question}>{t.question}</div>
                {t.answer !== null
                  ? <div className={s.itemText}>{t.answer}</div>
                  : <FutureAnswer onSubmit={a => update(x => ({ ...x, future: { ...x.future, turns: x.future.turns.map(y => (y.id === t.id ? { ...y, answer: a } : y)) } }))} />}
              </div>
            ))}
            {busy && <p className={s.lead}>考えています…</p>}
            <div className={s.row}>
              {d.future.status === 'draft' ? (
                <>
                  <button className={`${s.btn} ${s.ghost}`} disabled={busy || !!openTurn || !d.future.text.trim()} onClick={askFuture}>問いを受け取る</button>
                  <button className={s.btn} disabled={!d.future.text.trim()} onClick={() => update(x => ({ ...x, future: { ...x.future, status: 'confirmed' } }))}>この未来像で確定する</button>
                </>
              ) : (
                <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, future: { ...x.future, status: 'draft' } }))}>あとから直す</button>
              )}
              <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'discovery' }))}>Discoveryにもどる</button>
            </div>
            {d.future.status === 'confirmed' && (
              <div className={s.row}>
                <p className={s.note}>未来像を確定しました(あとから変更できます)。</p>
                <button className={s.btn} onClick={() => update(x => ({ ...x, stage: 'strategy' }))}>実現ルートを見る</button>
              </div>
            )}
          </>
        )}

        {d.stage === 'strategy' && <StrategyStage d={d} update={update} setErr={setErr} />}
        {d.stage === 'plan' && <PlanStage d={d} update={update} setErr={setErr} />}
        {d.stage === 'compass' && <CompassStage d={d} update={update} setErr={setErr} />}
        {d.stage === 'reflect' && <ReflectStage d={d} update={update} setErr={setErr} />}
        {d.stage === 'evolution' && <EvolutionStage d={d} update={update} setErr={setErr} />}
      </div>
    </div>
  );
}

function FutureAnswer({ onSubmit }: { onSubmit: (a: string) => void }) {
  const [v, setV] = useState('');
  return (
    <>
      <textarea rows={3} value={v} onChange={e => setV(e.target.value)} aria-label="答え" />
      <button className={s.btn} disabled={!v.trim()} onClick={() => onSubmit(v.trim())}>答える</button>
    </>
  );
}
