// 保存層。確定データは Supabase(本人のセッション経由 + RLS)。localStorage は下書きだけ。
import { supabase } from '@/lib/supabase';
import type { BaseRow, MvpTable, Result } from './types';
import { scopedStorage } from '@/lib/account/scope';

const DRAFT_PREFIX = 'lunaria_mvp_draft_v1:';

/** 下書き(未確定の入力)。保存失敗は false を返し、呼び出し側が本人に知らせる */
export const drafts = {
  save(key: string, value: unknown): boolean {
    try { scopedStorage().setItem(DRAFT_PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
  },
  load<T>(key: string): T | null {
    try { const r = scopedStorage().getItem(DRAFT_PREFIX + key); return r ? (JSON.parse(r) as T) : null; } catch { return null; }
  },
  clear(key: string) {
    try { scopedStorage().removeItem(DRAFT_PREFIX + key); } catch { /* 無視 */ }
  },
};

/** 同じ操作の再送で二重保存しないためのキー(操作ごとに1回だけ作り、再送時は同じものを使う) */
export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export type NewRow = Partial<Omit<BaseRow, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'version'>> & Record<string, unknown>;

export const mvpRepo = {
  /** idempotency_key が同じなら、既存の行を返す(重複保存しない) */
  async create(table: MvpTable, row: NewRow & { idempotency_key: string }): Promise<Result<BaseRow>> {
    const { data, error } = await supabase.from(table).upsert(row, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: false }).select().single();
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: data as BaseRow };
  },
  /** まとめて upsert(idempotency_key が同じ行は更新される=何度同期しても重複しない) */
  async createMany(table: MvpTable, rows: (NewRow & { idempotency_key: string })[]): Promise<Result<BaseRow[]>> {
    if (rows.length === 0) return { ok: true, data: [] };
    const { data, error } = await supabase.from(table).upsert(rows, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: false }).select();
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: (data ?? []) as BaseRow[] };
  },
  /** 行は消さず status で表す(履歴を残す) */
  async setStatus(table: MvpTable, id: string, status: BaseRow['status']): Promise<Result<BaseRow>> {
    const patch: Record<string, unknown> = { status };
    if (status === 'confirmed') patch.confirmed_at = new Date().toISOString();
    const { data, error } = await supabase.from(table).update(patch).eq('id', id).select().single();
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: data as BaseRow };
  },
  async list(table: MvpTable, journeyId?: string): Promise<Result<BaseRow[]>> {
    let q = supabase.from(table).select('*').neq('status', 'deleted').order('created_at');
    if (journeyId) q = q.eq('journey_id', journeyId);
    const { data, error } = await q;
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: (data ?? []) as BaseRow[] };
  },
};
