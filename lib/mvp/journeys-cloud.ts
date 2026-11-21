'use client';
// My Journey: 同期済みの Journey をクラウドから読む(読み取りのみ)。
// ・すでにあるセッションだけを使う(ここでは匿名ログインを新しく作らない)
// ・端末の持ち主(scope)とセッションが一致するときだけ読む。RLS に加えて user_id でも絞る(二重の防御)
// ・一覧は summary だけ(軽い)。全体(snapshot)は開いた1件だけ取り寄せる
import { supabase } from '@/lib/supabase';
import { GUEST, currentScope } from '@/lib/account/scope';
import { normalizeDraft, type Draft, type JourneySummary } from './journey';
import type { CloudSummaryRow } from './journey-store';

export type CloudListState = 'off' | 'signed_out' | 'loaded' | 'failed';

async function viewer(): Promise<string | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const { data: { session } } = await supabase.auth.getSession();
  const id = session?.user?.id ?? null;
  if (!id) return null;
  const scope = currentScope();
  if (scope === GUEST ? session!.user.is_anonymous !== true : scope !== id) return null;
  return id;
}

const isSummary = (x: unknown): x is JourneySummary =>
  !!x && typeof x === 'object' && typeof (x as JourneySummary).startedAt === 'string' && Array.isArray((x as JourneySummary).reached);

export async function loadCloudJourneys(): Promise<{ state: CloudListState; rows: CloudSummaryRow[] }> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { state: 'off', rows: [] };
  try {
    const uid = await viewer();
    if (!uid) return { state: 'signed_out', rows: [] };
    const { data, error } = await supabase.from('journeys')
      .select('idempotency_key,user_id,status,updated_at,summary:payload->summary,client_updated_at:payload->>client_updated_at')
      .eq('user_id', uid).neq('status', 'deleted').order('updated_at', { ascending: false }).limit(200);
    if (error) return { state: 'failed', rows: [] };
    const rows = ((data ?? []) as Record<string, unknown>[])
      .filter(r => r.user_id === uid && typeof r.idempotency_key === 'string')
      .map<CloudSummaryRow>(r => ({
        key: r.idempotency_key as string, status: String(r.status), updatedAt: String(r.updated_at),
        clientUpdatedAt: typeof r.client_updated_at === 'string' ? r.client_updated_at : null,
        summary: isSummary(r.summary) ? r.summary : null,
      }));
    return { state: 'loaded', rows };
  } catch {
    return { state: 'failed', rows: [] };
  }
}

/** 1件の全体を取り寄せる。無い(古い同期・別の人)なら null */
export async function loadCloudSnapshot(key: string): Promise<Draft | null> {
  try {
    const uid = await viewer();
    if (!uid) return null;
    const { data, error } = await supabase.from('journeys').select('user_id,snapshot:payload->snapshot').eq('user_id', uid).eq('idempotency_key', key).limit(1);
    if (error || !data?.[0]) return null;
    const row = data[0] as { user_id?: string; snapshot?: unknown };
    const snap = row.snapshot as Draft | null;
    if (row.user_id !== uid || !snap || typeof snap !== 'object' || snap.id !== key) return null;
    return normalizeDraft(snap);
  } catch {
    return null;
  }
}
