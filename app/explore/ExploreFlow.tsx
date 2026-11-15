'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import s from './explore.module.css';
import { authHeader } from '@/lib/mvp/client';
import { localExploreRepository as repo, latestUnfinished } from '@/lib/explore/storage';
import { buildContext, createSession, newId, nowIso, shuffle, userCorpus, withLog, activeOrganize } from '@/lib/explore/session';
import {
  EMPTY_MOOD,
  MOOD_LABELS,
  ORGANIZE_KINDS,
  ORGANIZE_LABELS,
  VIEWPOINT_LABELS,
  type ExploreSession,
  type MoodPoints,
  type OrganizeKind,
  type Stage,
} from '@/lib/explore/types';
import type { AiOrganizeItem, AiPerspective, AiQuestion, AiSummary } from '@/lib/explore/schema';

const STAGE_NAMES: [Stage, string][] = [
  ['entry', '入口'],
  ['organize', '整理'],
  ['question', '問い'],
  ['perspectives', '別の見方'],
  ['summary', '今日の整理'],
];

type AiResult = { organize: AiOrganizeItem[]; question: AiQuestion; perspectives: AiPerspective[]; summary: AiSummary };

async function callAi<A extends keyof AiResult>(action: A, session: ExploreSession): Promise<AiResult[A] | null> {
  try {
    const res = await fetch('/api/explore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ action, context: buildContext(session) }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: AiResult[A] };
    return json.data ?? null;
  } catch {
    return null;
  }
}

function MoodDots({ value, onChange }: { value: MoodPoints; onChange: (v: MoodPoints) => void }) {
  return (
    <div className={s.card}>
      {MOOD_LABELS.map(({ key: k, label }) => (
        <div key={k} className={s.moodRow}>
          <span className={s.moodLabel}>{label}</span>
          <div className={s.dots} role="group" aria-label={label}>
            {Array.from({ length: 6 }, (_, i) => i * 2).map(n => (
              <button
                key={n}
                type="button"
                aria-label={`${label} ${n}`}
                className={`${s.dot} ${(value[k] ?? -1) >= n && value[k] !== null ? s.dotOn : ''}`}
                onClick={() => onChange({ ...value, [k]: n })}
              />
            ))}
          </div>
        </div>
      ))}
      <span className={s.note}>0〜10。答えたくなければ、そのままで大丈夫です。</span>
    </div>
  );
}

export default function ExploreFlow() {
  const [session, setSession] = useState<ExploreSession | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState('');
  const [addText, setAddText] = useState('');
  const [moodBefore, setMoodBefore] = useState<MoodPoints>(EMPTY_MOOD);
  const [moodAfter, setMoodAfter] = useState<MoodPoints>(EMPTY_MOOD);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [ownView, setOwnView] = useState('');
  const [newUnresolved, setNewUnresolved] = useState('');
  const loaded = useRef(false);

  // 起動時: 続きがあれば復元する
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    // localStorage は初回描画のあとでしか読めないので、コールバック内で復元する
    const id = setTimeout(() => {
      const cur = latestUnfinished(repo) ?? createSession();
      setSession(cur);
      setDraft(cur.firstText);
      if (cur.moodBefore) setMoodBefore(cur.moodBefore);
      if (cur.moodAfter) setMoodAfter(cur.moodAfter);
    }, 0);
    return () => {
      clearTimeout(id);
      loaded.current = false;
    };
  }, []);

  const update = useCallback((fn: (x: ExploreSession) => ExploreSession) => {
    setSession(prev => {
      if (!prev) return prev;
      const next = fn(prev);
      setSaveFailed(!repo.save(next));
      return next;
    });
  }, []);

  if (!session) return <div className={s.wrap} />;

  const stage = session.stage;
  const go = (st: Stage) => update(x => ({ ...x, stage: st }));
  const lastQ = session.questions[session.questions.length - 1];
  const openQ = lastQ && !lastQ.answer && !lastQ.skipped ? lastQ : null;

  // ① 入口 → ②
  const submitEntry = async () => {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    let cur: ExploreSession = { ...session, firstText: text, moodBefore };
    cur = withLog(cur, 'mood_before', 'user', { ...moodBefore });
    cur = withLog(cur, 'first_text', 'user', { text });
    cur = { ...cur, stage: 'organize' };
    update(() => cur);
    const items = await callAi('organize', cur);
    if (items) {
      const org = items.map(i => ({
        id: newId('o'),
        kind: i.kind,
        text: i.text,
        source: (i.quote ? 'user_quote' : 'ai_inference') as 'user_quote' | 'ai_inference',
        quote: i.quote,
        edited: false,
        originalText: i.text,
        confirmed: false,
        deleted: false,
      }));
      update(x => withLog({ ...x, organize: org, organizeFromAi: true }, 'ai_organize', 'ai', { items: org }));
    } else {
      update(x => withLog(x, 'ai_error', 'system', { action: 'organize' }));
      setError('AIでの整理がうまくいきませんでした。入力は残っています。自分で書き足すか、もう一度試せます。');
    }
    setBusy(false);
  };

  const retryOrganize = async () => {
    setBusy(true);
    setError(null);
    const items = await callAi('organize', session);
    if (items) {
      const org = items.map(i => ({
        id: newId('o'),
        kind: i.kind,
        text: i.text,
        source: (i.quote ? 'user_quote' : 'ai_inference') as 'user_quote' | 'ai_inference',
        quote: i.quote,
        edited: false,
        originalText: i.text,
        confirmed: false,
        deleted: false,
      }));
      update(x => withLog({ ...x, organize: [...x.organize, ...org], organizeFromAi: true }, 'ai_organize', 'ai', { items: org }));
    } else setError('まだうまくいきませんでした。時間をおいて、もう一度どうぞ。');
    setBusy(false);
  };

  const addItem = (kind: OrganizeKind) => {
    const t = addText.trim();
    if (!t) return;
    update(x =>
      withLog(
        {
          ...x,
          organize: [
            ...x.organize,
            { id: newId('o'), kind, text: t, source: 'user_added', quote: null, edited: false, originalText: t, confirmed: true, deleted: false },
          ],
        },
        'organize_add',
        'user',
        { kind, text: t },
      ),
    );
    setAddText('');
  };

  // ③ 問い
  const askQuestion = async () => {
    setBusy(true);
    setError(null);
    update(x => ({ ...x, stage: 'question' }));
    const q = await callAi('question', session);
    if (q) {
      update(x =>
        withLog(
          {
            ...x,
            stage: 'question',
            questions: [
              ...x.questions,
              { id: newId('q'), intent: q.intent, question: q.question, askedAt: nowIso(), answer: null, answeredAt: null, skipped: false },
            ],
          },
          'ai_question',
          'ai',
          { intent: q.intent, question: q.question },
        ),
      );
    } else {
      update(x => withLog(x, 'ai_error', 'system', { action: 'question' }));
      setError('問いをうまく作れませんでした。ここまでの内容は残っています。もう一度試すか、別の見方・今日の整理に進めます。');
    }
    setBusy(false);
  };

  const submitAnswer = () => {
    const a = answer.trim();
    if (!a || !openQ) return;
    update(x =>
      withLog(
        { ...x, questions: x.questions.map(q => (q.id === openQ.id ? { ...q, answer: a, answeredAt: nowIso() } : q)) },
        'user_answer',
        'user',
        { questionId: openQ.id, answer: a },
      ),
    );
    setAnswer('');
  };

  const skipQuestion = () => {
    if (!openQ) return;
    update(x =>
      withLog(
        { ...x, questions: x.questions.map(q => (q.id === openQ.id ? { ...q, skipped: true } : q)) },
        'user_skip_question',
        'user',
        { questionId: openQ.id },
      ),
    );
  };

  // ④ 別の見方(本人が求めたときだけ)
  const requestPerspectives = async () => {
    setBusy(true);
    setError(null);
    update(x => ({ ...x, stage: 'perspectives' }));
    const opts = await callAi('perspectives', session);
    if (opts) {
      const offered = shuffle(opts).map(o => ({ id: newId('p'), viewpoint: o.viewpoint, label: o.label }));
      update(x =>
        withLog(
          {
            ...x,
            perspectives: [
              ...x.perspectives,
              {
                id: newId('r'),
                questionId: x.questions.length ? x.questions[x.questions.length - 1].id : null,
                offered,
                offeredAt: nowIso(),
                selectedIds: [],
                userAdded: [],
                noneFit: false,
                notSure: false,
                decidedAt: null,
              },
            ],
          },
          'ai_perspectives',
          'ai',
          { offered },
        ),
      );
      setPicked([]);
    } else {
      update(x => withLog(x, 'ai_error', 'system', { action: 'perspectives' }));
      setError('別の見方をうまく出せませんでした。自分の言葉で足すこともできます。');
    }
    setBusy(false);
  };

  const openRound = [...session.perspectives].reverse().find(r => !r.decidedAt);

  const decideRound = (mode: 'pick' | 'none' | 'unsure') => {
    const own = ownView.trim();
    update(x => {
      const target = openRound ?? null;
      const round = target ?? {
        id: newId('r'),
        questionId: null,
        offered: [],
        offeredAt: nowIso(),
        selectedIds: [],
        userAdded: [],
        noneFit: false,
        notSure: false,
        decidedAt: null,
      };
      const done = {
        ...round,
        selectedIds: mode === 'pick' ? picked : [],
        userAdded: own ? [{ id: newId('u'), text: own }] : [],
        noneFit: mode === 'none',
        notSure: mode === 'unsure',
        decidedAt: nowIso(),
      };
      const list = target ? x.perspectives.map(r => (r.id === target.id ? done : r)) : [...x.perspectives, done];
      return withLog({ ...x, perspectives: list, stage: 'question' }, 'user_perspective_decision', 'user', {
        roundId: done.id,
        selectedIds: done.selectedIds,
        userAdded: done.userAdded,
        noneFit: done.noneFit,
        notSure: done.notSure,
      });
    });
    setPicked([]);
    setOwnView('');
  };

  // ⑤ 今日の整理
  const openSummary = async () => {
    setBusy(true);
    setError(null);
    update(x => ({ ...x, stage: 'summary' }));
    if (!session.summary) {
      const r = await callAi('summary', session);
      if (r) {
        update(x =>
          withLog(
            {
              ...x,
              summary: {
                generatedAt: nowIso(),
                aiFailed: false,
                findings: r.findings.map(f => ({ id: newId('f'), text: f.text, quote: f.quote, status: 'proposed' as const })),
                unresolved: r.unresolved.map(t => ({ id: newId('n'), text: t, source: 'ai' as const, deleted: false })),
              },
            },
            'ai_summary',
            'ai',
            { findings: r.findings, unresolved: r.unresolved },
          ),
        );
      } else {
        update(x =>
          withLog({ ...x, summary: { generatedAt: null, aiFailed: true, findings: [], unresolved: [] } }, 'ai_error', 'system', { action: 'summary' }),
        );
        setError('AIのまとめは作れませんでしたが、ここまでの内容はそのまま下に出ています。');
      }
    }
    setBusy(false);
  };

  const finish = () =>
    update(x => {
      const done = withLog({ ...x, moodAfter }, 'mood_after', 'user', { ...moodAfter });
      return withLog({ ...done, completedAt: nowIso() }, 'session_complete', 'system', {});
    });

  const restart = () => {
    const n = createSession();
    setSession(n);
    setDraft('');
    setMoodBefore(EMPTY_MOOD);
    setMoodAfter(EMPTY_MOOD);
    setError(null);
    setSaveFailed(!repo.save(n));
  };

  const items = activeOrganize(session);
  const sum = session.summary;
  const chosen = session.perspectives.flatMap(r => [
    ...r.offered.filter(o => r.selectedIds.includes(o.id)).map(o => o.label),
    ...r.userAdded.map(a => a.text),
  ]);

  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <div className={s.steps} aria-label="進み具合">
          {STAGE_NAMES.map(([k, n], i) => (
            <span key={k} className={k === stage ? s.on : ''}>
              {i > 0 ? '・' : ''}
              {n}
            </span>
          ))}
        </div>

        {saveFailed && <div className={s.err}>この端末に保存できませんでした(容量やプライベートモードの可能性)。この画面を閉じると内容が消えます。</div>}
        {error && <div className={s.err}>{error}</div>}

        {stage === 'entry' && (
          <>
            <h1>いま、頭にあること</h1>
            <p className={s.lead}>まとまっていなくて大丈夫です。目標がなくても使えます。思いつくまま書いてみてください。</p>
            <textarea rows={8} value={draft} onChange={e => setDraft(e.target.value)} placeholder="たとえば、うまく言えないモヤモヤのこと" aria-label="いま頭にあること" />
            <p className={s.small}>書き始める前の気持ち</p>
            <MoodDots value={moodBefore} onChange={setMoodBefore} />
            <div className={s.row}>
              <button className={s.btn} disabled={busy || !draft.trim()} onClick={submitEntry}>
                {busy ? '整理しています…' : '言葉を整理してみる'}
              </button>
            </div>
            <p className={s.note}>内容はこの端末のブラウザ(localStorage)にだけ保存されます。AIの整理のため、書いた文章はサーバー経由でAIに送られます。</p>
          </>
        )}

        {stage === 'organize' && (
          <>
            <h1>言葉を、分けてみました</h1>
            <p className={s.lead}>あなたの言葉に沿って分けています。「AIの推測」は、合っているとは限りません。直す・消す・足すは自由です。</p>
            <div className={s.card}>
              <span className={s.small}>最初に書いたこと</span>
              <div className={s.itemText}>{session.firstText}</div>
            </div>
            {ORGANIZE_KINDS.map(kind => {
              const list = session.organize.filter(i => i.kind === kind);
              return (
                <div key={kind} className={s.card}>
                  <strong>{ORGANIZE_LABELS[kind]}</strong>
                  {list.length === 0 && <span className={s.small}>まだありません</span>}
                  {list.map(i => (
                    <div key={i.id} className={s.item}>
                      <div className={s.row}>
                        <span className={`${s.badge} ${i.source === 'ai_inference' ? s.badgeAi : ''}`}>
                          {i.source === 'user_quote' ? 'あなたの言葉' : i.source === 'user_added' ? 'あなたが追加' : 'AIの推測'}
                        </span>
                        {i.edited && <span className={s.badge}>編集済み</span>}
                        {i.confirmed && <span className={s.badge}>確認済み</span>}
                      </div>
                      {editingId === i.id ? (
                        <>
                          <input type="text" value={editText} onChange={e => setEditText(e.target.value)} aria-label="編集" />
                          <div className={s.row}>
                            <button
                              className={s.btn}
                              onClick={() => {
                                const t = editText.trim();
                                if (t)
                                  update(x =>
                                    withLog(
                                      { ...x, organize: x.organize.map(o => (o.id === i.id ? { ...o, text: t, edited: true, confirmed: true } : o)) },
                                      'organize_edit',
                                      'user',
                                      { id: i.id, from: i.text, to: t },
                                    ),
                                  );
                                setEditingId(null);
                              }}
                            >
                              保存
                            </button>
                            <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditingId(null)}>
                              やめる
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className={`${s.itemText} ${i.deleted ? s.itemDel : ''}`}>{i.text}</div>
                          {i.quote && <div className={s.quote}>原文:「{i.quote}」</div>}
                          {!i.deleted && (
                            <div className={s.row}>
                              <button
                                className={`${s.btn} ${s.ghost}`}
                                onClick={() =>
                                  update(x =>
                                    withLog({ ...x, organize: x.organize.map(o => (o.id === i.id ? { ...o, confirmed: true } : o)) }, 'organize_confirm', 'user', { id: i.id }),
                                  )
                                }
                              >
                                そのとおり
                              </button>
                              <button
                                className={`${s.btn} ${s.ghost}`}
                                onClick={() => {
                                  setEditingId(i.id);
                                  setEditText(i.text);
                                }}
                              >
                                直す
                              </button>
                              <button
                                className={`${s.btn} ${s.ghost}`}
                                onClick={() =>
                                  update(x => withLog({ ...x, organize: x.organize.map(o => (o.id === i.id ? { ...o, deleted: true } : o)) }, 'organize_delete', 'user', { id: i.id }))
                                }
                              >
                                消す
                              </button>
                            </div>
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
              <input type="text" value={addText} onChange={e => setAddText(e.target.value)} placeholder="足したいこと" aria-label="足したいこと" />
              <div className={s.row}>
                {ORGANIZE_KINDS.map(k => (
                  <button key={k} className={`${s.btn} ${s.ghost}`} disabled={!addText.trim()} onClick={() => addItem(k)}>
                    {ORGANIZE_LABELS[k]}に足す
                  </button>
                ))}
              </div>
            </div>
            <div className={s.row}>
              {session.organize.length === 0 && (
                <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={retryOrganize}>
                  {busy ? '…' : 'AIの整理をもう一度'}
                </button>
              )}
              <button className={s.btn} disabled={busy || items.length === 0} onClick={askQuestion}>
                問いを受け取る
              </button>
              <button className={`${s.btn} ${s.ghost}`} onClick={() => go('summary')}>
                今日の整理へ
              </button>
            </div>
          </>
        )}

        {stage === 'question' && (
          <>
            <h1>ひとつだけ、問い</h1>
            {session.questions
              .filter(q => q.answer || q.skipped)
              .map(q => (
                <div key={q.id} className={s.card}>
                  <span className={s.small}>{q.question}</span>
                  <div className={s.itemText}>{q.skipped ? '(いまは答えない)' : q.answer}</div>
                </div>
              ))}
            {openQ ? (
              <div className={s.card}>
                <div className={s.intent}>{openQ.intent}</div>
                <div className={s.question}>{openQ.question}</div>
                <textarea rows={5} value={answer} onChange={e => setAnswer(e.target.value)} aria-label="あなたの答え" />
                <div className={s.row}>
                  <button className={s.btn} disabled={!answer.trim()} onClick={submitAnswer}>
                    答える
                  </button>
                  <button className={`${s.btn} ${s.ghost}`} onClick={skipQuestion}>
                    いまは答えない
                  </button>
                </div>
              </div>
            ) : (
              <p className={s.lead}>{busy ? '問いを考えています…' : 'どう進むかは、あなたが決められます。'}</p>
            )}
            {!openQ && (
              <div className={s.row}>
                <button className={s.btn} disabled={busy} onClick={askQuestion}>
                  もうひとつ問いを受け取る
                </button>
                <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={requestPerspectives}>
                  別の見方を見てみる
                </button>
                <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={openSummary}>
                  今日の整理へ
                </button>
              </div>
            )}
          </>
        )}

        {stage === 'perspectives' && (
          <>
            <h1>別の見方</h1>
            <p className={s.lead}>どれが正しい、というものではありません。しっくりくるものがなければ、そう選んで大丈夫です。</p>
            {busy && <p className={s.lead}>考えています…</p>}
            <div className={s.card}>
              {openRound?.offered.map(o => (
                <label key={o.id} className={s.opt}>
                  <input
                    type="checkbox"
                    checked={picked.includes(o.id)}
                    onChange={e => setPicked(p => (e.target.checked ? [...p, o.id] : p.filter(x => x !== o.id)))}
                  />
                  <span>
                    {o.label} <span className={s.badge}>{VIEWPOINT_LABELS[o.viewpoint]}</span>
                  </span>
                </label>
              ))}
              <input type="text" value={ownView} onChange={e => setOwnView(e.target.value)} placeholder="自分で足す" aria-label="自分で足す" />
            </div>
            <div className={s.row}>
              <button className={s.btn} disabled={picked.length === 0 && !ownView.trim()} onClick={() => decideRound('pick')}>
                これで進める
              </button>
              <button className={`${s.btn} ${s.ghost}`} onClick={() => decideRound('none')}>
                どれも違う
              </button>
              <button className={`${s.btn} ${s.ghost}`} onClick={() => decideRound('unsure')}>
                まだ分からない
              </button>
            </div>
          </>
        )}

        {stage === 'summary' && (
          <>
            <h1>今日の整理</h1>
            <p className={s.lead}>これは結論ではなく、今日の時点のメモです。</p>
            {busy && <p className={s.lead}>まとめています…</p>}
            <div className={s.card}>
              <span className={s.small}>最初に思ったこと(あなたの言葉)</span>
              <div className={s.itemText}>{session.firstText}</div>
            </div>
            <div className={s.card}>
              <span className={s.small}>整理した願いと制約</span>
              {items
                .filter(i => i.kind === 'wish' || i.kind === 'constraint')
                .map(i => (
                  <div key={i.id} className={s.itemText}>
                    {ORGANIZE_LABELS[i.kind]}:{i.text}
                  </div>
                ))}
            </div>
            {sum && sum.findings.length > 0 && (
              <div className={s.card}>
                <span className={s.small}>見えてきたこと(AIの仮説です)</span>
                {sum.findings.map(f => (
                  <div key={f.id} className={s.item}>
                    <span className={`${s.badge} ${s.badgeAi}`}>AIの仮説</span>
                    <div className={`${s.itemText} ${f.status === 'rejected' ? s.itemDel : ''}`}>{f.text}</div>
                    {f.quote && <div className={s.quote}>あなたの言葉:「{f.quote}」</div>}
                    <div className={s.row}>
                      {(['confirmed', 'rejected'] as const).map(st => (
                        <button
                          key={st}
                          className={`${s.btn} ${s.ghost}`}
                          aria-pressed={f.status === st}
                          onClick={() =>
                            update(x =>
                              withLog(
                                { ...x, summary: x.summary && { ...x.summary, findings: x.summary.findings.map(g => (g.id === f.id ? { ...g, status: st } : g)) } },
                                'finding_decision',
                                'user',
                                { id: f.id, status: st },
                              ),
                            )
                          }
                        >
                          {st === 'confirmed' ? 'しっくりくる' : '違う'}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {chosen.length > 0 && (
              <div className={s.card}>
                <span className={s.small}>あなたが選んだ・足した見方</span>
                {chosen.map((c, i) => (
                  <div key={i} className={s.itemText}>
                    {c}
                  </div>
                ))}
              </div>
            )}
            <div className={s.card}>
              <span className={s.small}>まだ決まっていないこと</span>
              {sum?.unresolved
                .filter(u => !u.deleted)
                .map(u => (
                  <div key={u.id} className={s.row}>
                    <span className={s.itemText}>{u.text}</span>
                    <span className={`${s.badge} ${u.source === 'ai' ? s.badgeAi : ''}`}>{u.source === 'ai' ? 'AI' : 'あなた'}</span>
                    <button
                      className={`${s.btn} ${s.ghost}`}
                      onClick={() =>
                        update(x =>
                          withLog(
                            { ...x, summary: x.summary && { ...x.summary, unresolved: x.summary.unresolved.map(v => (v.id === u.id ? { ...v, deleted: true } : v)) } },
                            'unresolved_edit',
                            'user',
                            { id: u.id, deleted: true },
                          ),
                        )
                      }
                    >
                      消す
                    </button>
                  </div>
                ))}
              <input type="text" value={newUnresolved} onChange={e => setNewUnresolved(e.target.value)} placeholder="自分で足す" aria-label="未解決を足す" />
              <button
                className={`${s.btn} ${s.ghost}`}
                disabled={!newUnresolved.trim()}
                onClick={() => {
                  const t = newUnresolved.trim();
                  update(x => {
                    const base = x.summary ?? { generatedAt: null, findings: [], unresolved: [], aiFailed: false };
                    return withLog(
                      { ...x, summary: { ...base, unresolved: [...base.unresolved, { id: newId('n'), text: t, source: 'user', deleted: false }] } },
                      'unresolved_edit',
                      'user',
                      { text: t },
                    );
                  });
                  setNewUnresolved('');
                }}
              >
                足す
              </button>
            </div>
            <p className={s.small}>終わったあとの気持ち</p>
            <MoodDots value={moodAfter} onChange={setMoodAfter} />
            <div className={s.row}>
              {!session.completedAt ? (
                <button className={s.btn} onClick={finish}>
                  今日はここまでにする
                </button>
              ) : (
                <button className={s.btn} onClick={restart}>
                  あたらしく始める
                </button>
              )}
              <button className={`${s.btn} ${s.ghost}`} onClick={() => go('question')}>
                問いにもどる
              </button>
            </div>
            {session.completedAt && <p className={s.note}>保存しました(この端末のlocalStorage)。</p>}
            <p className={s.note} data-userchars={userCorpus(session).length} />
          </>
        )}
      </div>
    </div>
  );
}
