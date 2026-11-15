'use client';
// Phase 5: アカウントの切り替えを見張り、記録の同期を走らせる(全ページ共通)。
//  ・ログイン/ログアウト/別アカウントへの切り替え → ページを読み込み直す(画面に残った前の人の状態を捨てる)
//  ・記録が変わった・通信が戻った・「もう一度同期する」 → 少し待って同期。失敗したら間隔をあけて再試行
//  ・未ログインで書いた記録が端末にあり、ログイン中なら、引き継ぐかを確認する案内を出す(自動では引き継がない)
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { GUEST, LOCAL_CHANGE_EVENT, currentScope } from '@/lib/account/scope';
import { shouldAsk } from '@/lib/account/adopt';
import { SYNC_NOW_EVENT, readSyncState, runSync, writeSyncState } from '@/lib/sync/client';
import { AI_LIMIT_EVENT } from '@/lib/mvp/client';

const RETRY_MS = [15_000, 60_000, 300_000];

export default function AccountSync() {
  const path = usePathname();
  const [ask, setAsk] = useState(false);
  const [limit, setLimit] = useState(false);
  const scope0 = useRef<string | null>(null);

  useEffect(() => {
    scope0.current = currentScope();
    const recheck = () => {
      const now = currentScope();
      if (scope0.current !== null && now !== scope0.current) {
        try { sessionStorage.clear(); } catch { /* 無視 */ }
        window.location.reload();
      }
    };
    const { data } = supabase.auth.onAuthStateChange(() => setTimeout(recheck, 0));
    const onStorage = (e: StorageEvent) => { if (!e.key || /^sb-.+-auth-token$/.test(e.key)) recheck(); }; // 別のタブでの切り替え
    window.addEventListener('storage', onStorage);
    const t = setTimeout(() => { try { setAsk(currentScope() !== GUEST && shouldAsk(window.localStorage, currentScope())); } catch { /* 無視 */ } }, 0);
    return () => { data.subscription.unsubscribe(); window.removeEventListener('storage', onStorage); clearTimeout(t); };
  }, []);

  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    const go = async () => {
      if (retry) { clearTimeout(retry); retry = null; }
      const s = await runSync();
      if (s.status === 'retry' && attempt < RETRY_MS.length) retry = setTimeout(go, RETRY_MS[attempt++]);
      if (s.status === 'synced') attempt = 0;
    };
    const soon = (ms = 1500) => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(go, ms);
    };
    const onChange = () => { const s = readSyncState(); if (s.status !== 'pending') writeSyncState({ ...s, status: 'pending' }); soon(); };
    const onNow = () => { attempt = 0; soon(0); };
    window.addEventListener(LOCAL_CHANGE_EVENT, onChange);
    window.addEventListener('online', onNow);
    window.addEventListener(SYNC_NOW_EVENT, onNow);
    soon(1200);
    return () => {
      window.removeEventListener(LOCAL_CHANGE_EVENT, onChange); window.removeEventListener('online', onNow); window.removeEventListener(SYNC_NOW_EVENT, onNow);
      if (debounce) clearTimeout(debounce); if (retry) clearTimeout(retry);
    };
  }, []);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const on = () => { setLimit(true); if (t) clearTimeout(t); t = setTimeout(() => setLimit(false), 8000); };
    window.addEventListener(AI_LIMIT_EVENT, on);
    return () => { window.removeEventListener(AI_LIMIT_EVENT, on); if (t) clearTimeout(t); };
  }, []);

  const bar: React.CSSProperties = { position: 'fixed', left: 12, right: 12, top: 10, zIndex: 120, maxWidth: 520, margin: '0 auto', padding: '10px 14px', borderRadius: 12, fontSize: 12, lineHeight: 1.7, background: '#f6f1e3', border: '1px solid #d8c99c', color: '#5a4d2c', boxShadow: '0 2px 10px rgba(0,0,0,.06)' };
  return (
    <>
      {ask && path !== '/account' && (
        <div role="note" style={bar} data-testid="adopt-banner">
          ログインせずに書いた記録が、この端末に残っています。このアカウントに引き継ぐかどうかを選べます(選ぶまで、ほかのアカウントの記録とは混ざりません)。{' '}
          <Link href="/account" style={{ color: 'inherit', textDecoration: 'underline' }}>確認する</Link>
        </div>
      )}
      {limit && (
        <div role="alert" style={{ ...bar, top: ask ? 70 : 10 }} data-testid="ai-limit">
          AIの利用回数の上限に達しました。少し時間をおいてから、もう一度お試しください。書いた内容は保存されています。
        </div>
      )}
    </>
  );
}
