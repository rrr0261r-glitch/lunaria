'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import s from '../../explore/explore.module.css';
import h from '../history.module.css';
import { aiMeta } from '@/lib/mvp/client';
import { uid } from '@/lib/mvp/journey';
import { emotionsIn, relatedRecords, type Related, type ReflectView as AiView } from '@/lib/history/analyze';
import { applyHyp, newHypothesis } from '@/lib/history/hypotheses';
import type { ReflectEntry } from '@/lib/history/model';
import { reflectStore } from '@/lib/history/store';
import { forAi, useHistory } from '../useHistory';
import { HistoryNav, HypothesisCard, MockNote, RecordQuote, recHref } from '../ui';

const nowIso = () => new Date().toISOString();

export default function ReflectView() {
  const { ready, records, hyps, updateHyps, reload } = useHistory();
  const [text, setText] = useState('');
  const [restored, setRestored] = useState<string | null>(null);
  const [draftOk, setDraftOk] = useState(true);
  const [entries, setEntries] = useState<ReflectEntry[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [related, setRelated] = useState<Related[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  const [noView, setNoView] = useState(false);
  const [question, setQuestion] = useState<AiView['question']>(null);
  const [answer, setAnswer] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  // 途中保存した下書きから再開
  useEffect(() => {
    const t = setTimeout(() => {
      const d = reflectStore.draft();
      if (d?.text) { setText(d.text); setRestored(d.savedAt); }
      setEntries(reflectStore.list());
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const byId = useMemo(() => new Map(records.map(r => [r.id, r])), [records]);
  const current = entries.find(e => e.id === currentId) ?? null;
  const pastRecords = useMemo(() => records.filter(r => r.id !== `reflect:${currentId}`), [records, currentId]);
  const hyp = current?.hypothesisId ? hyps.find(x => x.id === current.hypothesisId) ?? null : null;
  const saveEntries = (list: ReflectEntry[]) => { setEntries(list); if (!reflectStore.saveAll(list)) setErr('この端末に保存できませんでした。'); reload(); };

  const onType = (v: string) => { setText(v); setDraftOk(reflectStore.saveDraft(v)); };

  /** いまの言葉を記録に残し、過去の記録と並べる(関連の判定は端末内。AIには送らない) */
  const compare = () => {
    const t = text.trim();
    if (!t) return;
    const at = nowIso();
    const rel = relatedRecords(t, records, 5);
    const e: ReflectEntry = { id: uid('rs'), at, updatedAt: at, text: t, status: 'active', revisions: [], relatedIds: rel.map(r => r.record.id), hypothesisId: null, answer: null };
    saveEntries([...reflectStore.list(), e]);
    reflectStore.saveDraft('');
    setCurrentId(e.id); setRelated(rel); setText(''); setRestored(null);
    setQuestion(null); setAnswer(''); setNoView(false); setErr(null);
  };

  /** 任意: AIの見方(仮説)。押したときだけ、いまの言葉と関連・直近の記録を送る */
  const askAi = async () => {
    if (!current) return;
    setBusy(true); setErr(null);
    const ids = new Set((related ?? []).map(r => r.record.id));
    const sendList = [...pastRecords.filter(r => ids.has(r.id)), ...pastRecords.filter(r => !ids.has(r.id)).slice(0, 15)];
    const res = await aiMeta<AiView>('history_reflect', { now: current.text, history: forAi(sendList, 20) });
    setBusy(false);
    if (!res) { setErr('AIの見方をうまく出せませんでした。書いた言葉は記録に残っています。'); return; }
    setMock(res.mock);
    setQuestion(res.data.question);
    if (!res.data.hypothesis) { setNoView(true); return; }
    const nh = newHypothesis({ key: `reflect:${current.id}`, kind: 'reflect', text: res.data.hypothesis.text, evidence: res.data.hypothesis.evidence, origin: res.mock ? 'mock' : 'ai' }, uid('hy'));
    updateHyps(prev => [...prev.filter(x => x.key !== nh.key || x.status === 'rejected'), nh]);
    saveEntries(reflectStore.list().map(e => (e.id === current.id ? { ...e, hypothesisId: nh.id } : e)));
  };

  const saveAnswer = () => {
    if (!current || !question || !answer.trim()) return;
    saveEntries(reflectStore.list().map(e => (e.id === current.id ? { ...e, updatedAt: nowIso(), answer: { question: question.question, text: answer.trim(), at: nowIso() } } : e)));
    setQuestion(null); setAnswer('');
  };

  /** 訂正(前の版は消さずに残す)・削除(行は残して非表示) */
  const correct = (id: string) => {
    const t = editText.trim();
    if (!t) return;
    saveEntries(reflectStore.list().map(e => (e.id === id ? { ...e, text: t, updatedAt: nowIso(), revisions: [...e.revisions, { at: nowIso(), text: e.text }] } : e)));
    setEditId(null);
  };
  const remove = (id: string) => {
    saveEntries(reflectStore.list().map(e => (e.id === id ? { ...e, status: 'deleted' as const, updatedAt: nowIso() } : e)));
    setConfirmDel(null);
    if (currentId === id) { setCurrentId(null); setRelated(null); }
  };

  const recent = pastRecords.slice(0, 3);
  const nowEm = current ? emotionsIn(current.text) : [];
  const active = entries.filter(e => e.status === 'active').sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <HistoryNav />
        <h1>Reflect</h1>
        <p className={s.lead}>いまの気持ちを書いて、過去のあなたの言葉と並べてみます。占星術や生年月日は使いません。</p>
        {mock && <MockNote />}
        {err && <div className={s.err}>{err}</div>}

        {!current && (
          <div className={s.card}>
            <strong>いまの気持ち</strong>
            {ready && records.length === 0 && <span className={s.small} data-testid="reflect-empty">まだ過去の記録はありません。いまの気持ちを書くところから始められます。書いた言葉が、次に振り返るときの最初の記録になります。</span>}
            {restored && <span className={s.note}>前回の続きから再開しています({restored.slice(0, 10)} に途中保存)。</span>}
            <textarea rows={5} aria-label="いまの気持ち" placeholder="まとまっていなくて大丈夫です" value={text} onChange={e => onType(e.target.value)} />
            <span className={s.note}>{draftOk ? '書いている途中の言葉は、この端末に自動で保存されます。' : 'この端末に途中保存できませんでした。'}</span>
            <div className={s.row}>
              <button className={s.btn} disabled={!text.trim()} onClick={compare}>記録に残して、過去と並べる</button>
            </div>
          </div>
        )}

        {current && (
          <>
            <div className={h.record} data-testid="reflect-now">
              <div className={h.meta}><span>{current.at.slice(0, 10)}</span><span className={h.badgeMuted}>Reflect</span><span className={h.badgeOwn}>いまのあなたの言葉</span></div>
              <div className={h.recordText}>{current.text}</div>
              <span className={s.note}>記録に残しました。</span>
            </div>

            <div className={s.card}>
              <strong>過去のあなたの言葉</strong>
              {pastRecords.length === 0 ? (
                <span className={s.small} data-testid="reflect-nopast">比べられる過去の記録はまだありません。この言葉が、次に振り返るときの手がかりになります。</span>
              ) : related && related.length > 0 ? (
                <div className={h.list} data-testid="reflect-related">
                  {related.map(r => (
                    <RecordQuote key={r.record.id} id={r.record.id} rec={byId.get(r.record.id)} quote={r.quote}
                      extra={<div className={s.note}>{r.terms.length > 0 && `共通する言葉: ${r.terms.join('・')}`}{r.terms.length > 0 && r.emotions.length > 0 && ' / '}{r.emotions.length > 0 && `共通する気持ちの言葉: ${r.emotions.join('・')}`}</div>} />
                  ))}
                </div>
              ) : (
                <>
                  <span className={s.small}>共通する言葉は見つかりませんでした。直近の記録を並べます(関連は判定していません)。</span>
                  <div className={h.list}>{recent.map(r => <RecordQuote key={r.id} id={r.id} rec={r} quote={r.text.replace(/\n+/g, ' ').slice(0, 80)} />)}</div>
                </>
              )}
            </div>

            {(related?.length ?? 0) > 0 && (nowEm.length > 0 || related!.some(r => emotionsIn(r.record.text).length > 0)) && (
              <div className={s.card}>
                <strong>書かれている気持ちの言葉</strong>
                <span className={s.note}>あなたの文章にある気持ちの言葉を、近い言葉ごとにまとめています(評価ではありません)。</span>
                <div className={s.small}>いま: {nowEm.map(e => e.label).join('・') || '(気持ちの言葉は見つかりません)'}</div>
                {related!.map(r => <div key={r.record.id} className={s.small}>{r.record.date}: {emotionsIn(r.record.text).map(e => e.label).join('・') || '(見つかりません)'}</div>)}
              </div>
            )}

            {pastRecords.length > 0 && (
              <div className={s.card}>
                <strong>AIの見方(任意)</strong>
                {!hyp && !noView && (
                  <>
                    <span className={s.note}>押すと、いまの言葉と過去の記録の一部(最大20件)がAIに送られます。結果は仮説で、決めるのはあなたです。</span>
                    <div className={s.row}><button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={askAi}>{busy ? '考えています…' : 'AIの見方を見る'}</button></div>
                  </>
                )}
                {noView && <span className={s.small} data-testid="reflect-noview">記録の中に、はっきりした手がかりは見つかりませんでした。無理に結びつけません。</span>}
                {hyp && <HypothesisCard hyp={hyp} byId={byId} onAct={a => updateHyps(prev => prev.map(x => (x.id === hyp.id ? applyHyp(x, a) : x)))} />}
                {question && (
                  <div className={s.card} data-testid="reflect-question">
                    <div className={s.intent}>{question.intent}</div>
                    <div className={s.question}>{question.question}</div>
                    <textarea rows={3} aria-label="問いへの答え" value={answer} onChange={e => setAnswer(e.target.value)} />
                    <div className={s.row}>
                      <button className={s.btn} disabled={!answer.trim()} onClick={saveAnswer}>答えを残す</button>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => setQuestion(null)}>答えない</button>
                    </div>
                  </div>
                )}
                {current.answer && <div className={s.small}>あなたの答え: {current.answer.text}</div>}
              </div>
            )}

            <div className={s.row}>
              <button className={`${s.btn} ${s.ghost}`} onClick={() => { setCurrentId(null); setRelated(null); setQuestion(null); setNoView(false); }}>新しく書く</button>
              <Link className={h.link} href="/history/evolution">時間の流れを見る</Link>
            </div>
          </>
        )}

        {active.length > 0 && (
          <div className={s.card}>
            <strong>これまでの Reflect</strong>
            {active.map(e => (
              <div key={e.id} className={s.item} data-reflect-id={e.id}>
                <div className={s.small}>{e.at.slice(0, 10)}{e.revisions.length > 0 && '(訂正あり)'}</div>
                {editId === e.id ? (
                  <>
                    <textarea rows={3} aria-label="Reflect を訂正" value={editText} onChange={x => setEditText(x.target.value)} />
                    <div className={s.row}>
                      <button className={s.btn} disabled={!editText.trim()} onClick={() => correct(e.id)}>訂正を保存</button>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditId(null)}>やめる</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className={s.itemText}>{e.text}</div>
                    <div className={s.row}>
                      <Link className={h.link} href={recHref(`reflect:${e.id}`)}>記録を開く</Link>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => { setEditId(e.id); setEditText(e.text); }}>訂正する</button>
                      {confirmDel === e.id
                        ? <><button className={s.btn} onClick={() => remove(e.id)}>削除する</button><button className={`${s.btn} ${s.ghost}`} onClick={() => setConfirmDel(null)}>やめる</button></>
                        : <button className={`${s.btn} ${s.ghost}`} onClick={() => setConfirmDel(e.id)}>削除</button>}
                    </div>
                  </>
                )}
              </div>
            ))}
            <span className={s.note}>削除した記録は、記録の一覧・振り返り・Evolution に出なくなります。訂正前の版はこの端末に残ります。</span>
          </div>
        )}
      </div>
    </div>
  );
}
