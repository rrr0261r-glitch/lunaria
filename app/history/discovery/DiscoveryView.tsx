'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import s from '../../explore/explore.module.css';
import h from '../history.module.css';
import { aiMeta } from '@/lib/mvp/client';
import { DKIND_LABELS, DKINDS, displayKind, uid } from '@/lib/mvp/journey';
import { sufficiency, MIN_DAYS, MIN_RECORDS, type Finding } from '@/lib/history/analyze';
import { applyHyp, avoidKeys, newHypothesis, onlyNew, shownText } from '@/lib/history/hypotheses';
import { sendToJourneyCard } from '@/lib/history/store';
import { forAi, useHistory } from '../useHistory';
import { EmptyHistory, HistoryNav, HypothesisCard, MockNote } from '../ui';

const CARD_STATUS: Record<string, string> = { confirmed: 'あなたが承認', draft: '未確認', held: '保留' };

export default function DiscoveryView() {
  const { ready, local, records, hyps, updateHyps, reload } = useHistory();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);
  const byId = useMemo(() => new Map(records.map(r => [r.id, r])), [records]);
  const suff = sufficiency(records);
  const list = hyps.filter(x => x.kind !== 'reflect');
  const open = list.filter(x => x.status === 'proposed' || x.status === 'held');
  const mine = list.filter(x => x.status === 'confirmed');
  const rejected = list.filter(x => x.status === 'rejected');

  /** 候補を探す(押したときだけ。記録の本文を送る)。提示済み・却下済みの候補は出さない */
  const find = async () => {
    setBusy(true); setErr(null); setNote(null);
    const res = await aiMeta<Finding[]>('history_discover', { history: forAi(records, 60), avoidKeys: avoidKeys(hyps) });
    setBusy(false);
    if (!res) { setErr('候補をうまく探せませんでした。記録はそのまま残っています。'); return; }
    setMock(res.mock);
    const fresh = onlyNew(res.data, hyps);
    if (fresh.length === 0) { setNote('新しい候補は見つかりませんでした。記録にないことは作りません。'); return; }
    const at = new Date().toISOString();
    updateHyps(prev => [...prev, ...fresh.map(f => newHypothesis({ key: f.key, kind: f.kind, text: f.text, evidence: f.evidence, origin: res.mock ? 'mock' : 'ai' }, uid('hy'), at))]);
  };

  const card = (id: string) => (
    <HypothesisCard key={id} hyp={hyps.find(x => x.id === id)!} byId={byId}
      onAct={a => updateHyps(prev => prev.map(x => (x.id === id ? applyHyp(x, a) : x)))}
      onSend={kind => {
        const x = hyps.find(y => y.id === id)!;
        const r = sendToJourneyCard(shownText(x), kind, !!x.userText);
        if (!r) { setErr('Journey に送れませんでした(この端末に保存できません)。'); return; }
        updateHyps(prev => prev.map(y => (y.id === id ? applyHyp(y, { type: 'link', ...r }) : y)));
        reload();
      }} />
  );

  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <HistoryNav />
        <h1>Discovery</h1>
        <p className={s.lead}>記録から、くり返し出てくる言葉や、向きの違う気持ちが並んでいるところの「候補」を出します。どれも仮説です。確かめるのはあなたで、無視して先に進んでもかまいません。</p>
        {mock && <MockNote />}
        {err && <div className={s.err}>{err}</div>}

        {ready && records.length === 0 ? <EmptyHistory /> : (
          <div className={s.card}>
            <strong>くり返しや、向きの違う気持ちの候補</strong>
            {ready && !suff.ok && <span className={s.small} data-testid="disc-insufficient">候補を出すには、記録が{MIN_RECORDS}件以上・{MIN_DAYS}日分以上必要です(いまは{suff.records}件・{suff.days}日分)。記録にないことは作りません。</span>}
            <span className={s.note}>押すと、記録の本文(新しい順に最大60件)がAIに送られます。候補には必ず、根拠にしたあなたの言葉が付きます。</span>
            <div className={s.row}><button className={`${s.btn} ${s.ghost}`} disabled={busy || !suff.ok} onClick={find}>{busy ? '探しています…' : '記録から候補を探す'}</button></div>
            {note && <span className={s.small} data-testid="disc-note">{note}</span>}
          </div>
        )}

        {open.length > 0 && <div className={h.list} data-testid="disc-open"><strong>確かめていない候補</strong>{open.map(x => card(x.id))}</div>}
        {mine.length > 0 && <div className={h.list} data-testid="disc-mine"><strong>あなたが確認した気づき</strong>{mine.map(x => card(x.id))}</div>}
        {rejected.length > 0 && (
          <div className={s.card}>
            <button className={`${s.btn} ${s.ghost}`} aria-expanded={showRejected} onClick={() => setShowRejected(v => !v)}>却下した候補({rejected.length})</button>
            {showRejected && rejected.map(x => card(x.id))}
          </div>
        )}

        {(local?.cards.length ?? 0) > 0 && (
          <div className={s.card} data-testid="disc-cards">
            <strong>Journey のカード</strong>
            <span className={s.note}>Journey の Discovery で整理したカードです。承認・編集は Journey で行えます。</span>
            {DKINDS.map(k => {
              const cs = local!.cards.filter(c => displayKind(c.kind) === k);
              if (cs.length === 0) return null;
              return (
                <div key={k} className={s.item}>
                  <span className={s.small}>{DKIND_LABELS[k]}</span>
                  {cs.map(c => <div key={c.id} className={s.itemText}>{c.text} <span className={h.badgeMuted}>{CARD_STATUS[c.status]}</span></div>)}
                </div>
              );
            })}
            <Link className={h.link} href="/journey">Journey を開く</Link>
          </div>
        )}
        <div className={s.row}>
          <Link className={h.link} href="/history/evolution">候補を見ずに、時間の流れを見る</Link>
          <Link className={h.link} href="/history/reflect">いまの気持ちから振り返る</Link>
        </div>
      </div>
    </div>
  );
}
