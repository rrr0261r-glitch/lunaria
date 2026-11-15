'use client';
// 記録(Journal / Reflect / 仮説 / 保留への考え)の同期状態と、再試行ボタン
import { useEffect, useState } from 'react';
import { SYNC_LABEL, SYNC_NOW_EVENT, SYNC_STATE_EVENT, readSyncState, type SyncState } from '@/lib/sync/client';

export default function SyncBadge() {
  const [s, setS] = useState<SyncState | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setS(readSyncState()), 0);
    const on = (e: Event) => setS((e as CustomEvent<SyncState>).detail ?? readSyncState());
    window.addEventListener(SYNC_STATE_EVENT, on);
    return () => { clearTimeout(t); window.removeEventListener(SYNC_STATE_EVENT, on); };
  }, []);
  if (!s) return null;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 11, color: '#6b7a6c' }} aria-live="polite">
      <span data-testid="records-sync" style={{ padding: '2px 8px', borderRadius: 999, background: s.status === 'retry' ? '#f6ebdf' : '#e2e8df', color: s.status === 'retry' ? '#8a5a3a' : '#566657' }}>
        記録の保存: {SYNC_LABEL[s.status]}
      </span>
      {s.status === 'synced' && s.at && <span>最終同期 {new Date(s.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
      {s.status === 'retry' && (
        <>
          <span>{s.error === 'account_mismatch' ? 'ログインの状態を確認してください。' : 'クラウドに送れませんでした(この端末には保存済み)。'}</span>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT))}
            style={{ minHeight: 36, borderRadius: 999, border: '1px solid rgba(90,110,92,.45)', background: 'transparent', color: '#4a5a4c', padding: '4px 12px', font: 'inherit', fontSize: 12, cursor: 'pointer' }}>
            もう一度同期する
          </button>
        </>
      )}
    </div>
  );
}
