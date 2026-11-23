'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import s from '../explore/explore.module.css';
import h from './history.module.css';
import { searchHistory, type HistorySource } from '@/lib/history/model';
import { CLOUD_NOTE, useHistory } from './useHistory';
import { EmptyHistory, HistoryNav, RecordFull } from './ui';

const FILTERS: [HistorySource | 'all', string][] = [['all', 'すべて'], ['journal', 'Journal'], ['journey', 'Journey'], ['reflect', 'Reflect']];
const PAGE = 50;

export default function HistoryView() {
  const { ready, records, cloud } = useHistory();
  const params = useSearchParams();
  const recId = params.get('rec');
  const [q, setQ] = useState('');
  const [src, setSrc] = useState<HistorySource | 'all'>('all');
  const [limit, setLimit] = useState(PAGE);
  const shown = useMemo(() => searchHistory(records, q, src), [records, q, src]);
  const selected = recId ? records.find(r => r.id === recId) : undefined;

  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <HistoryNav />
        <h1>記録</h1>
        <p className={s.lead}>これまでの日々の記録を見返せます。Journal と Journey、Reflect で書いたあなたの言葉を、ひとつの流れとして並べています。AIの解釈は、ここには混ぜていません。</p>
        <span className={s.note}>{CLOUD_NOTE[cloud.state]}</span>

        {recId && ready && (
          <section aria-label="選んだ記録" className={s.card}>
            <strong>この記録</strong>
            {selected ? <RecordFull rec={selected} selected /> : <span className={s.small} data-testid="rec-missing">この記録は見つかりません(削除されたか、この端末にありません)。</span>}
            <Link className={h.link} href="/history">すべての記録へ</Link>
          </section>
        )}

        {ready && records.length === 0 ? <EmptyHistory /> : (
          <>
            <input className={h.search} type="search" aria-label="記録を検索" placeholder="言葉や日付(2026-11 など)で探す" value={q} onChange={e => { setQ(e.target.value); setLimit(PAGE); }} />
            <div className={s.row} role="group" aria-label="記録元で絞る">
              {FILTERS.map(([k, label]) => (
                <button key={k} className={`${s.btn} ${src === k ? '' : s.ghost}`} aria-pressed={src === k} onClick={() => { setSrc(k); setLimit(PAGE); }}>{label}</button>
              ))}
            </div>
            <span className={s.small} data-testid="rec-count">{ready ? `${shown.length}件` : '読み込んでいます…'}</span>
            <div className={h.list}>
              {shown.slice(0, limit).map(r => <RecordFull key={r.id} rec={r} />)}
            </div>
            {ready && shown.length === 0 && <span className={s.small}>見つかりませんでした。</span>}
            {shown.length > limit && <button className={`${s.btn} ${s.ghost}`} onClick={() => setLimit(n => n + PAGE)}>さらに表示する</button>}
          </>
        )}
        <div className={s.row}>
          <Link className={h.link} href="/history/reflect">いまの気持ちから振り返る</Link>
          <Link className={h.link} href="/history/evolution">時間の流れを見る</Link>
          <Link className={h.link} href="/reflection">月の振り返り</Link>
        </div>
      </div>
    </div>
  );
}
