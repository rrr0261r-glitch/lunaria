'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import s from '../../explore/explore.module.css';
import h from '../history.module.css';
import { DKIND_LABELS, uid } from '@/lib/mvp/journey';
import { discoverFindings, emotionTimeline, statements, sufficiency, MIN_DAYS, MIN_RECORDS } from '@/lib/history/analyze';
import { shownText, usableAsFact } from '@/lib/history/hypotheses';
import { revisitStore, type Revisit } from '@/lib/history/store';
import { useHistory } from '../useHistory';
import { EmptyHistory, HistoryNav, recHref } from '../ui';

const CARD_SOURCE: Record<string, string> = { user_statement: 'あなたの言葉', ai_summary: 'AIの要約', ai_hypothesis: 'AIの仮説' };
const CARD_STATUS: Record<string, string> = { confirmed: 'あなたが承認', draft: '未確認', held: '保留' };

export default function EvolutionView() {
  const { ready, local, records, liveIds, hyps } = useHistory();
  const [revisits, setRevisits] = useState<Revisit[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => { const t = setTimeout(() => setRevisits(revisitStore.list()), 0); return () => clearTimeout(t); }, []);

  const suff = sufficiency(records);
  const timeline = useMemo(() => (suff.ok ? emotionTimeline(records) : []), [records, suff.ok]);
  const rejected = new Set(hyps.filter(x => x.status === 'rejected').map(x => x.key));
  const themes = useMemo(() => discoverFindings(records).filter(f => f.kind === 'theme'), [records]).filter(f => !rejected.has(f.key));
  const st = useMemo(() => statements(records), [records]);
  const facts = usableAsFact(hyps, liveIds);
  const cards = local?.cards ?? [];
  const wishCards = cards.filter(c => c.kind === 'wish' || c.kind === 'constraint');
  const held = local?.held ?? [];

  const addRevisit = (targetId: string) => {
    const t = (draft[targetId] ?? '').trim();
    if (!t) return;
    const next = [...revisitStore.list(), { id: uid('rv'), targetId, at: new Date().toISOString(), text: t }];
    revisitStore.saveAll(next); setRevisits(next); setDraft(d => ({ ...d, [targetId]: '' }));
  };

  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <HistoryNav />
        <h1>Evolution</h1>
        <p className={s.lead}>あなたが書いた言葉を、時間の順に並べています。変化を「成長」や「後退」、正解・不正解として評価しません。AIの仮説は、あなたが確認するまで、あなたの価値観としては扱いません。</p>

        {ready && records.length === 0 && held.length === 0 && cards.length === 0 && <EmptyHistory />}

        {ready && records.length > 0 && !suff.ok && (
          <div className={s.card} data-testid="evo-insufficient">
            <strong>まだ傾向は出していません</strong>
            <span className={s.small}>傾向として並べるには、記録が{MIN_RECORDS}件以上・{MIN_DAYS}日分以上あるときにしています(いまは{suff.records}件・{suff.days}日分)。無理に傾向は作りません。</span>
            <div className={h.list}>
              {[...records].reverse().map(r => (
                <div key={r.id} className={s.small}>{r.date} {r.label}: <Link className={h.link} href={recHref(r.id)}>{r.text.replace(/\n+/g, ' ').slice(0, 40)}</Link></div>
              ))}
            </div>
          </div>
        )}

        {timeline.length > 0 && (
          <div className={s.card} data-testid="evo-timeline">
            <strong>気持ちの言葉の移り変わり</strong>
            <span className={s.note}>{timeline.length > 1 && timeline[0].period.length === 7 ? '月ごと' : '日ごと'}に、記録に書かれた気持ちの言葉を、近い言葉ごとにまとめて並べています(括弧は記録の数)。</span>
            {timeline.map(p => (
              <div key={p.period} className={h.period} data-period={p.period}>
                <div className={h.periodHead}><strong>{p.period}</strong><span>記録 {p.count}件</span></div>
                {p.emotions.length === 0 ? <span className={s.note}>気持ちの言葉は見つかりませんでした</span> : (
                  <div className={h.chips}>
                    {p.emotions.map(e => <Link key={e.label} className={h.chip} title={`書かれた言葉: ${e.words.join('・')}`} href={recHref(e.ids[0])}>{e.label}{e.ids.length > 1 ? `(${e.ids.length})` : ''}</Link>)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {suff.ok && (
          <div className={s.card} data-testid="evo-themes">
            <strong>くり返し出てくる言葉</strong>
            <span className={s.note}>出てきた順に並べています。回数の多さが、あなたにとっての大切さを表すとは限りません。</span>
            {themes.length === 0 && <span className={s.small}>くり返し出てくる言葉は、まだ見つかっていません。</span>}
            {themes.map(f => {
              const mine = hyps.find(x => x.key === f.key && x.status === 'confirmed');
              return (
                <div key={f.key} className={s.item}>
                  <div className={h.meta}><span className={h.badgeAi}>候補(仮説)</span>{mine && <span className={h.badgeOwn}>あなたが確認</span>}</div>
                  <div className={s.itemText}>{mine ? shownText(mine) : f.text}</div>
                  <div className={h.chips}>{f.evidence.map(e => <Link key={e.id} className={h.chip} href={recHref(e.id)}>{records.find(r => r.id === e.id)?.date ?? '記録'}</Link>)}</div>
                </div>
              );
            })}
            <Link className={h.link} href="/history/discovery">Discovery で確かめる</Link>
          </div>
        )}

        {(st.some(x => x.kind !== 'value') || wishCards.length > 0) && (
          <div className={s.card} data-testid="evo-wishes">
            <strong>願いと制約の言葉</strong>
            {(['wish', 'constraint'] as const).map(k => {
              const list = st.filter(x => x.kind === k);
              const cl = wishCards.filter(c => c.kind === k);
              if (list.length === 0 && cl.length === 0) return null;
              return (
                <div key={k} className={s.item}>
                  <span className={s.small}>{k === 'wish' ? '願い' : '制約'}</span>
                  {list.map((x, i) => (
                    <div key={`${x.id}-${i}`} className={h.record}>
                      <div className={h.meta}><span>{x.date}</span><span className={h.badgeOwn}>あなたの言葉</span></div>
                      <div className={h.recordText}>「{x.text}」</div>
                      <Link className={h.link} href={recHref(x.id)}>この記録を開く</Link>
                    </div>
                  ))}
                  {cl.map(c => (
                    <div key={c.id} className={c.source === 'user_statement' ? h.record : h.ai}>
                      <div className={h.meta}><span>{c.at.slice(0, 10)}</span><span className={h.badgeMuted}>Journey の{DKIND_LABELS[c.kind]}カード</span><span className={c.source === 'user_statement' ? h.badgeOwn : h.badgeAi}>{CARD_SOURCE[c.source]}</span><span className={h.badgeMuted}>{CARD_STATUS[c.status]}</span></div>
                      <div className={h.recordText}>{c.text}</div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        <div className={s.card} data-testid="evo-values">
          <strong>大切にしたいこと</strong>
          <span className={s.note}>あなたが書いた言葉と、あなたが確認した気づきだけを並べます。</span>
          {st.filter(x => x.kind === 'value').map((x, i) => (
            <div key={`${x.id}-${i}`} className={h.record}>
              <div className={h.meta}><span>{x.date}</span><span className={h.badgeOwn}>あなたの言葉</span></div>
              <div className={h.recordText}>「{x.text}」</div>
              <Link className={h.link} href={recHref(x.id)}>この記録を開く</Link>
            </div>
          ))}
          {facts.map(f => (
            <div key={f.id} className={h.record} data-fact={f.key}>
              <div className={h.meta}><span>{f.updatedAt.slice(0, 10)}</span><span className={h.badgeOwn}>あなたが確認した気づき</span></div>
              <div className={h.recordText}>{shownText(f)}</div>
            </div>
          ))}
          {(local?.journeyInsights ?? []).map(i => (
            <div key={i.id} className={h.record}>
              <div className={h.meta}><span>{i.at.slice(0, 10)}</span><span className={h.badgeOwn}>Journey であなたが承認</span></div>
              <div className={h.recordText}>{i.text}</div>
            </div>
          ))}
          {st.every(x => x.kind !== 'value') && facts.length === 0 && (local?.journeyInsights ?? []).length === 0 && <span className={s.small}>まだありません。AIの仮説は、あなたが確認するまでここには入りません。</span>}
        </div>

        <div className={s.card} data-testid="evo-held">
          <strong>保留したことと、いまの考え</strong>
          <span className={s.note}>決めずに置いておいたことです。いまの考えを書き足せます(書かなくても大丈夫です)。</span>
          {held.length === 0 && <span className={s.small}>保留したことはありません。</span>}
          {held.map(x => (
            <div key={x.id} className={s.item} data-held={x.id}>
              <div className={h.meta}><span>{x.at.slice(0, 10)}</span><span className={h.badgeMuted}>{x.label}</span></div>
              <div className={s.itemText}>{x.text}</div>
              {revisits.filter(r => r.targetId === x.id).map(r => (
                <div key={r.id} className={h.record}><div className={h.meta}><span>{r.at.slice(0, 10)}</span><span className={h.badgeOwn}>いまの考え</span></div><div className={h.recordText}>{r.text}</div></div>
              ))}
              <textarea rows={2} aria-label="いまの考え" value={draft[x.id] ?? ''} onChange={e => setDraft(d => ({ ...d, [x.id]: e.target.value }))} />
              <div className={s.row}>
                <button className={`${s.btn} ${s.ghost}`} disabled={!(draft[x.id] ?? '').trim()} onClick={() => addRevisit(x.id)}>いまの考えを残す</button>
                <Link className={h.link} href={x.href}>元の場所を開く</Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
