'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadCloud, type CloudState } from '@/lib/history/cloud';
import { mergeHistory, type HistoryRecord } from '@/lib/history/model';
import { hypStore, loadLocal, type LocalHistory } from '@/lib/history/store';
import type { Hypothesis } from '@/lib/history/hypotheses';

export const CLOUD_NOTE: Record<CloudState | 'loading', string> = {
  loading: 'クラウドの記録を確認しています…',
  off: 'この端末の記録だけを表示しています。',
  signed_out: 'この端末の記録だけを表示しています(ログインすると、同期済みの Journey の記録も並びます)。',
  loaded: 'この端末の記録と、クラウドに同期済みのあなたの Journey の記録を並べています。',
  failed: 'クラウドの記録を読み込めませんでした。この端末の記録だけを表示しています。',
};

/** 端末 + クラウド(本人の行だけ)の記録と、Phase 4 の仮説を読む */
export function useHistory() {
  const [local, setLocal] = useState<LocalHistory | null>(null);
  const [hyps, setHyps] = useState<Hypothesis[]>([]);
  const [cloud, setCloud] = useState<{ state: CloudState | 'loading'; viewerId: string | null; records: HistoryRecord[] }>({ state: 'loading', viewerId: null, records: [] });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => { setLocal(loadLocal()); setHyps(hypStore.list()); }, 0);
    return () => clearTimeout(t);
  }, [tick]);

  // 別端末の記録がクラウドから復元されたら読み直す
  useEffect(() => {
    const on = () => setTick(n => n + 1);
    window.addEventListener('lunaria:restored', on);
    return () => window.removeEventListener('lunaria:restored', on);
  }, []);

  useEffect(() => {
    let alive = true;
    loadCloud().then(c => { if (alive) setCloud(c); });
    return () => { alive = false; };
  }, []);

  const records = useMemo(() => (local ? mergeHistory([local.records, cloud.records], cloud.viewerId) : []), [local, cloud]);
  const liveIds = useMemo(() => new Set(records.map(r => r.id)), [records]);

  /** 仮説を更新して端末に保存する。保存できなければ false */
  const updateHyps = useCallback((fn: (prev: Hypothesis[]) => Hypothesis[]) => {
    const next = fn(hypStore.list());
    const ok = hypStore.saveAll(next);
    setHyps(next);
    return ok;
  }, []);

  return { ready: !!local, local, records, liveIds, cloud, hyps, updateHyps, reload: () => setTick(n => n + 1) };
}

/** AI に渡す形(本文は長すぎないよう切る。新しい順に最大 n 件) */
export const forAi = (rs: HistoryRecord[], n = 60) => rs.slice(0, n).map(r => ({ id: r.id, date: r.date, text: r.text.slice(0, 1200) }));
