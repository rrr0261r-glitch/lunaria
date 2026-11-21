'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import s from '../explore/explore.module.css';
import { ai, AI_MOCK_EVENT } from '@/lib/mvp/client';
import { PerspectivePanel } from './Perspectives';
import { MOCK_NOTICE } from '@/lib/ai/mode';
import { StrategyStage, PlanStage } from './StrategyPlan';
import { CompassStage } from './Compass';
import { ReflectStage, EvolutionStage } from './ReflectEvolution';
import { drafts } from '@/lib/mvp/repository';
import { STALE, syncDraft } from '@/lib/mvp/sync';
import { applyCloudVersion, endJourney, localStore } from '@/lib/mvp/journey-store';
import { loadCloudSnapshot } from '@/lib/mvp/journeys-cloud';
import {
  DKIND_HINTS, DKIND_LABELS, DKINDS, displayKind, STAGES, THEMES, confirmedFacts, hasContent, newDraft, normalizeDraft, stagePrereq, suggestNext, uid,
  type DItem, type DKind, type Draft, type Stage,
} from '@/lib/mvp/journey';
import type { AiDiscoveryItem } from '@/lib/mvp/schema';

const KEY = 'current';
/** 終えた・切り替えた Journey の保管庫(端末)。消さずに残し、いつでも再開できる */
const ARCHIVE = 'archive';
const STAGE_NAME = Object.fromEntries(STAGES) as Record<Stage, string>;
type SyncState = 'local' | 'pending' | 'synced' | 'retry';
const SYNC_LABEL: Record<SyncState, string> = { local: 'この端末に保存済み', pending: '同期待ち', synced: 'クラウドと同期済み', retry: '再試行が必要' };
type Turn = { intent: string; question: string; ready?: boolean };

export default function JourneyFlow() {
  const [d, setD] = useState<Draft | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [local, setLocal] = useState(true);
  const [cloud, setCloud] = useState<SyncState>('local');
  const [retryTick, setRetryTick] = useState(0);
  const [archive, setArchive] = useState<Draft[]>([]);
  const [showArchive, setShowArchive] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [addKind, setAddKind] = useState<DKind>('wish');
  const [addText, setAddText] = useState('');
  const ready = useRef(false);

  /**
   * 別の端末で進めた版がクラウドにあれば取り込む。どちらの版も消さない:
   * この端末にも未送信の変更があれば、この端末の版を保管庫に残す(journey-store の reconcile)。
   */
  const pullNewer = useCallback(async (local: Draft): Promise<boolean> => {
    const cloudDraft = await loadCloudSnapshot(local.id);
    if (!cloudDraft) return false;
    const r = applyCloudVersion({ draft: local, where: 'current' }, cloudDraft);
    if (r.action === 'keep_local') return false;
    setLocal(r.ok);
    setArchive(localStore.archive());
    setD(localStore.current() ?? newDraft());
    setNotice([
      r.where === 'archive'
        ? 'この旅は別の端末で終えていたため、My Journey に移しました。いつでも見返せます。'
        : '別の端末で進めた内容を取り込みました。',
      r.action === 'conflict' ? 'この端末で書いていた版も消さずに「これまでの Journey」に残しています。' : '',
    ].join(''));
    return true;
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      const saved = drafts.load<Draft>(KEY);
      const cur = saved ? normalizeDraft(saved) : newDraft();
      setD(cur);
      setArchive((drafts.load<Draft[]>(ARCHIVE) ?? []).map(normalizeDraft));
      ready.current = true;
      if (hasContent(cur)) void pullNewer(cur);
    }, 0);
    return () => clearTimeout(t);
  }, [pullNewer]);

  // 端末に即保存 → すこし置いてクラウドへ同期(失敗しても入力は残る。再試行できる)
  useEffect(() => {
    if (!d || !ready.current || !hasContent(d)) return;
    let alive = true;
    const t0 = setTimeout(() => { if (alive) setCloud('pending'); }, 0);
    const t = setTimeout(async () => {
      const r = await syncDraft(d);
      if (r.ok) localStore.markSynced(d.id, d.updatedAt);
      // クラウドに新しい版があった(古い版では上書きしない)→ 取り込む
      if (!r.ok && r.error === STALE && alive) { if (await pullNewer(d)) return; }
      if (alive) setCloud(r.ok ? 'synced' : 'retry');
    }, 800);
    return () => { alive = false; clearTimeout(t0); clearTimeout(t); };
  }, [d, retryTick, pullNewer]);

  // 通信が戻ったら自動で再送する
  useEffect(() => {
    const on = () => setRetryTick(n => n + 1);
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, []);

  const update = useCallback((fn: (x: Draft) => Draft) => {
    setD(prev => {
      if (!prev) return prev;
      const next = { ...fn(prev), updatedAt: new Date().toISOString() };
      setLocal(drafts.save(KEY, next));
      return next;
    });
  }, []);

  // モック応答(実際のAIではない)を受け取ったら記録し、画面に明示する
  useEffect(() => {
    const on = () => update(x => (x.mockUsed ? x : { ...x, mockUsed: true }));
    window.addEventListener(AI_MOCK_EVENT, on);
    return () => window.removeEventListener(AI_MOCK_EVENT, on);
  }, [update]);

  if (!d) return <div className={s.wrap} />;

  // ── 移動・休止・終了 ──
  const go = (st: Stage) => update(x => ({ ...x, stage: st, guided: x.guided || st !== 'explore' }));
  const saveArchive = (list: Draft[]) => { setArchive(list); return drafts.save(ARCHIVE, list); };
  /** 決めずに終える / 完了として残す: 今の Journey を保管庫に移し(消さない)、新しい Journey を始める */
  const endNow = async (reason: 'undecided' | 'completed') => {
    const r = endJourney(d, archive, reason);
    if (!saveArchive(r.archive)) { setLocal(false); return; }
    setLocal(drafts.save(KEY, r.current));
    setD(r.current); setConfirmEnd(false); setConfirmDone(false); setCloud('local');
    setNotice(reason === 'completed' ? '完了として残しました。My Journey からいつでも見返せます。' : null);
    // 終えたことをクラウドにも残す(失敗しても端末の保管庫に残る)
    void syncDraft(r.ended).then(x => { if (x.ok) localStore.markSynced(r.ended.id, r.ended.updatedAt); });
  };
  const endUndecided = () => endNow('undecided');
  /** 保管庫の Journey を再開する。今の Journey に中身があれば入れ替えて保管庫へ(消さない) */
  const reopen = (id: string) => {
    const target = archive.find(a => a.id === id);
    if (!target) return;
    const rest = archive.filter(a => a.id !== id);
    const list = hasContent(d) ? [{ ...d, pausedAt: d.pausedAt ?? new Date().toISOString() }, ...rest] : rest;
    if (!saveArchive(list)) { setLocal(false); return; }
    const next: Draft = { ...target, endedAt: null, endReason: null, pausedAt: null, updatedAt: new Date().toISOString() };
    setLocal(drafts.save(KEY, next));
    setD(next); setShowArchive(false);
  };
  const prereq = stagePrereq(d, d.stage);
  const suggestions = d.guided ? [] : suggestNext(d);
  const firstUser = (x: Draft) => x.messages.find(m => m.role === 'user')?.content ?? x.future.text ?? '';
  const lastAi = [...d.messages].reverse().find(m => m.role === 'ai');
  const lastIsAi = d.messages[d.messages.length - 1]?.role === 'ai';
  const lastUser = [...d.messages].reverse().find(m => m.role === 'user');
  /** 別の見方で選んだもの → Discovery のカード(AIの仮説のまま、本人が選んだので「承認済み」)。自分で書いたもの → 本人の言葉 */
  const adoptToDiscovery = (x: Draft, picked: { label: string }[], own: string): Draft => ({
    ...x,
    discovery: [
      ...x.discovery,
      ...picked.map<DItem>(o => ({ id: uid('d'), kind: 'unconfirmed', text: o.label.slice(0, 80), origin: 'ai_hypothesis', source: 'ai_hypothesis', quote: null, messageId: null, status: 'confirmed', edited: false })),
      ...(own ? [{ id: uid('d'), kind: 'hesitation' as DKind, text: own.slice(0, 80), origin: 'statement' as const, source: 'user_statement' as const, quote: null, messageId: null, status: 'confirmed' as const, edited: false }] : []),
    ],
  });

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
        <nav className={s.steps} style={{ flexWrap: 'wrap' }} aria-label="Journey の画面">
          {STAGES.map(([k, n]) => (
            <button key={k} type="button" className={`${s.stepBtn} ${k === d.stage ? s.on : ''}`} aria-current={k === d.stage ? 'step' : undefined} onClick={() => go(k)}>{n}</button>
          ))}
        </nav>
        <div className={s.row} style={{ justifyContent: 'space-between' }}>
          <Link className={`${s.btn} ${s.ghost}`} href="/journey/my" data-testid="to-my-journey">My Journey ― 歩いてきた道のり</Link>
        </div>
        {notice && <div className={s.card} role="status"><span className={s.small}>{notice}</span></div>}
        <div className={s.row} aria-live="polite">
          <span className={s.badge} data-testid="save-state">保存状態: {local ? (hasContent(d) ? SYNC_LABEL[cloud] : SYNC_LABEL.local) : '端末に保存できていません'}</span>
          {cloud === 'retry' && <button className={`${s.btn} ${s.ghost}`} onClick={() => setRetryTick(n => n + 1)}>もう一度同期する</button>}
        </div>
        {d.mockUsed && <div className={s.mock} role="note">{MOCK_NOTICE}。APIキー未設定の開発モードで、質問や仮説は決まった型の例文です。</div>}
        {!local && <div className={s.err}>この端末に下書きを保存できませんでした。画面を閉じると内容が消えます。</div>}
        {cloud === 'retry' && <div className={s.err}>クラウドへの保存に失敗しました(この端末には保存済みです)。ログインや通信を確認して、もう一度操作すると再送されます。</div>}
        {err && <div className={s.err}>{err}</div>}

        {d.pausedAt ? (
          <div className={s.card}>
            <strong>いまは休んでいます</strong>
            <span className={s.small}>{STAGE_NAME[d.stage]} の途中で休みました({d.pausedAt.slice(0, 10)})。書いた内容はそのまま残っています。</span>
            <div className={s.row}>
              <button className={s.btn} onClick={() => update(x => ({ ...x, pausedAt: null }))}>再開する</button>
            </div>
          </div>
        ) : prereq ? (
          <div className={s.card}>
            <strong>{STAGE_NAME[d.stage]}</strong>
            <span className={s.small}>{prereq.need}</span>
            <span className={s.note}>どの画面から始めても大丈夫です。全部の画面を通る必要はありません。</span>
            <div className={s.row}>
              <button className={s.btn} onClick={() => go(prereq.goto)}>{STAGE_NAME[prereq.goto]} を開く</button>
              <button className={`${s.btn} ${s.ghost}`} onClick={() => go('explore')}>Explore で話す</button>
              {(d.stage === 'reflect' || d.stage === 'evolution') && <Link className={`${s.btn} ${s.ghost}`} href="/history/reflect">記録全体から振り返る</Link>}
            </div>
          </div>
        ) : (<>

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
            {!d.guided && d.messages.length === 0 && <p className={s.note}>はじめての方へ: まず Explore で話し、Discovery で言葉を整理します。上の画面名から、どこへでも自由に移動できます。</p>}
            {lastUser && !busy && (
              <PerspectivePanel d={d} update={update} stage="explore" target={lastUser.content} targetId={lastUser.id} setErr={setErr}
                onAdopt={adoptToDiscovery} />
            )}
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
              const list = d.discovery.filter(i => displayKind(i.kind) === k && i.status !== 'deleted');
              return (
                <div key={k} className={s.card}>
                  <strong>{DKIND_LABELS[k]}</strong><span className={s.note}>{DKIND_HINTS[k]}</span>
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
                          {(k === 'hesitation' || k === 'tradeoff' || k === 'unconfirmed') && (
                            <PerspectivePanel d={d} update={update} stage="discovery" target={i.text} targetId={i.id} setErr={setErr} onAdopt={adoptToDiscovery} />
                          )}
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
                  {DKINDS.map(k => <option key={k} value={k}>{DKIND_LABELS[k]}</option>)}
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

        {suggestions.length > 0 && (
          <div className={s.card}>
            <strong>次に開けそうな画面</strong>
            <span className={s.note}>提案です。選ばなくても、別の画面に移っても大丈夫です。</span>
            <div className={s.row}>
              {suggestions.map(st => <button key={st} className={`${s.btn} ${s.ghost}`} onClick={() => go(st)}>{STAGE_NAME[st]} へ</button>)}
            </div>
          </div>
        )}
        </>)}

        <div className={s.card}>
          <strong>この Journey を</strong>
          <div className={s.row}>
            {!d.pausedAt && <button className={`${s.btn} ${s.ghost}`} disabled={!hasContent(d)} onClick={() => update(x => ({ ...x, pausedAt: new Date().toISOString() }))}>いったん休む</button>}
            {!confirmEnd
              ? <button className={`${s.btn} ${s.ghost}`} disabled={!hasContent(d)} onClick={() => setConfirmEnd(true)}>決めずに終える</button>
              : <>
                  <span className={s.small}>何も決めずに終えて、新しく始めます。ここまでの記録は消えずに「これまでの Journey」に残ります。</span>
                  <button className={s.btn} onClick={endUndecided}>終えて保管する</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setConfirmEnd(false)}>やめる</button>
                </>}
            {!confirmDone
              ? <button className={`${s.btn} ${s.ghost}`} disabled={!hasContent(d)} onClick={() => setConfirmDone(true)}>完了として残す</button>
              : <>
                  <span className={s.small}>この旅をひと区切りにして、完了として残します。記録は消えず、My Journey からいつでも見返せます。</span>
                  <button className={s.btn} onClick={() => endNow('completed')}>完了として残す(確定)</button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={() => setConfirmDone(false)}>やめる</button>
                </>}
          </div>
          <span className={s.note}>書いた内容は自動で保存されます。決めることは求めません。</span>
          {archive.length > 0 && (
            <button className={`${s.btn} ${s.ghost}`} aria-expanded={showArchive} onClick={() => setShowArchive(v => !v)}>これまでの Journey({archive.length})</button>
          )}
          {showArchive && archive.map(a => (
            <div key={a.id} className={s.item}>
              <div className={s.small}>{a.createdAt.slice(0, 10)} 開始 ・ {a.endedAt ? `${a.endedAt.slice(0, 10)} ${a.endReason === 'undecided' ? '決めずに終えた' : a.endReason === 'completed' ? '完了' : '終えた'}` : a.conflictOf ? '別の端末と同時に変わったため、この端末の版として保管' : '休止中'}</div>
              <div className={s.itemText}>{firstUser(a).slice(0, 60) || '(まだ言葉はありません)'}</div>
              <div className={s.row}><button className={`${s.btn} ${s.ghost}`} onClick={() => reopen(a.id)}>再開する</button></div>
            </div>
          ))}
        </div>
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
