'use client';
// Phase 5: 同期の実行(ブラウザ)。状態は持ち主ごとの保存領域に残す(ほかのアカウントの状態は見えない)。
import { supabase } from '@/lib/supabase';
import { getOrCreateSession } from '@/lib/auth';
import { GUEST, currentScope, recordKeyCount, scopedStorage, keysIn, type Store } from '@/lib/account/scope';
import { syncRecords, type Remote, type Row, type SyncTable } from './engine';

export type SyncStatus = 'local' | 'pending' | 'synced' | 'retry';
export interface SyncState { status: SyncStatus; at: string | null; error: string | null; pushed?: number; restored?: number }
export const SYNC_STATE_EVENT = 'lunaria:sync-state';
export const SYNC_NOW_EVENT = 'lunaria:sync-now';
export const SYNC_LABEL: Record<SyncStatus, string> = { local: 'この端末に保存済み', pending: '同期待ち', synced: 'クラウドと同期済み', retry: '再試行が必要' };
const STATE_KEY = 'lunaria_sync_v1:state';

const raw = (): Store | null => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } };

export function readSyncState(): SyncState {
  try { const v = JSON.parse(scopedStorage(currentScope(), raw(), false).getItem(STATE_KEY) || 'null'); if (v && typeof v.status === 'string') return v; } catch { /* 無視 */ }
  return { status: 'local', at: null, error: null };
}
export function writeSyncState(s: SyncState) {
  try { scopedStorage(currentScope(), raw(), false).setItem(STATE_KEY, JSON.stringify(s)); } catch { /* 無視 */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNC_STATE_EVENT, { detail: s }));
}

/** Supabase(本人のセッション + RLS)。user_id でも絞る */
export function supabaseRemote(uid: string): Remote {
  return {
    async select(table: SyncTable) {
      const { data, error } = await supabase.from(table).select('*').eq('user_id', uid).limit(5000);
      if (error) return { ok: false, error: error.message };
      // 念のため、他人の行が返ってきても使わない
      return { ok: true, data: ((data ?? []) as Row[]).filter(r => r.user_id === uid) };
    },
    async upsert(table: SyncTable, rows: Row[], ignoreDuplicates = false) {
      if (rows.length === 0) return { ok: true, data: true };
      const { error } = await supabase.from(table).upsert(rows, { onConflict: 'user_id,idempotency_key', ignoreDuplicates });
      return error ? { ok: false, error: error.message } : { ok: true, data: true };
    },
  };
}

let running: Promise<SyncState> | null = null;

/** 同期を1回実行する(同時に複数は走らせない) */
export function runSync(): Promise<SyncState> {
  if (!running) running = doSync().finally(() => { running = null; });
  return running;
}

async function doSync(): Promise<SyncState> {
  const at = new Date().toISOString();
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) { const s: SyncState = { status: 'local', at: null, error: null }; writeSyncState(s); return s; }
  const scope = currentScope();
  const st = scopedStorage(scope, raw(), false); // 復元の書き込みで、また同期が走らないように通知しない
  const rawSt = raw();
  // 未ログインで記録が無いなら、匿名ユーザーを作ってまで同期しない
  if (scope === GUEST && rawSt && recordKeyCount(rawSt, GUEST) === 0) { const s: SyncState = { status: 'local', at: null, error: null }; writeSyncState(s); return s; }
  try {
    const session = scope === GUEST ? await getOrCreateSession() : (await supabase.auth.getSession()).data.session;
    const user = session?.user;
    // 端末の持ち主とセッションが一致しないときは送らない(別アカウントの領域へ書かない)
    const match = !!user && (scope === GUEST ? user.is_anonymous === true : user.id === scope);
    if (!user || !match) { const s: SyncState = { ...readSyncState(), status: 'retry', error: 'account_mismatch' }; writeSyncState(s); return s; }
    const r = await syncRecords(st, supabaseRemote(user.id));
    const s: SyncState = r.ok ? { status: 'synced', at, error: null, pushed: r.data.pushed, restored: r.data.restored } : { ...readSyncState(), status: 'retry', error: 'sync_failed' };
    writeSyncState(s);
    if (r.ok && r.data.restored + r.data.updated > 0 && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('lunaria:restored'));
    return s;
  } catch {
    const s: SyncState = { ...readSyncState(), status: 'retry', error: 'sync_failed' };
    writeSyncState(s);
    return s;
  }
}

/** いまの持ち主の記録キーの数(画面表示用) */
export const localRecordCount = () => { const st = raw(); return st ? keysIn(st, currentScope()).length : 0; };
