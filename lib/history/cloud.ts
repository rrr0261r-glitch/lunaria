'use client';
// Phase 4: 同期済みの Journey の記録をクラウドから読む(読み取りのみ)。
// ・すでにあるセッションだけを使う(ここでは匿名ログインを新しく作らない)
// ・RLS に加えて user_id でも絞り、返ってきた行も model 側で所有者を確かめる(二重の防御)
import { supabase } from '@/lib/supabase';
import { fromCloudRows, type CloudRow, type HistoryRecord } from './model';
import { GUEST, currentScope } from '@/lib/account/scope';

export type CloudState = 'off' | 'signed_out' | 'loaded' | 'failed';

export async function loadCloud(): Promise<{ state: CloudState; viewerId: string | null; records: HistoryRecord[] }> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { state: 'off', viewerId: null, records: [] };
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user?.id ?? null;
    if (!uid) return { state: 'signed_out', viewerId: null, records: [] };
    // 端末の持ち主(scope)とセッションが一致するときだけ読む(別アカウントの記録を混ぜない)
    const scope = currentScope();
    if (scope === GUEST ? session!.user.is_anonymous !== true : scope !== uid) return { state: 'signed_out', viewerId: null, records: [] };
    const cols = 'id,user_id,idempotency_key,created_at,updated_at,status,payload';
    const [m, f, r] = await Promise.all([
      supabase.from('conversation_messages').select(`${cols},role,content`).eq('user_id', uid).eq('role', 'user').neq('status', 'deleted').limit(500),
      supabase.from('future_visions').select(`${cols},content`).eq('user_id', uid).neq('status', 'deleted').limit(200),
      supabase.from('reflections').select(cols).eq('user_id', uid).neq('status', 'deleted').limit(500),
    ]);
    if (m.error || f.error || r.error) return { state: 'failed', viewerId: uid, records: [] };
    return {
      state: 'loaded', viewerId: uid,
      records: [
        ...fromCloudRows('conversation_messages', (m.data ?? []) as CloudRow[]),
        ...fromCloudRows('future_visions', (f.data ?? []) as CloudRow[]),
        ...fromCloudRows('reflections', (r.data ?? []) as CloudRow[]),
      ],
    };
  } catch {
    return { state: 'failed', viewerId: null, records: [] };
  }
}
