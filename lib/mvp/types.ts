// MVP v1.0 共通の型(Phase 1)。DB(supabase/migrations/0001_mvp_core.sql)と対応。

export type Status = 'draft' | 'confirmed' | 'held' | 'deleted' | 'archived';

/** 本人の発言 / AIの要約 / AIの仮説 / 外部情報(未確認・確認済み)を区別する */
export type SourceType =
  | 'user_statement'
  | 'ai_summary'
  | 'ai_hypothesis'
  | 'external_unverified'
  | 'external_verified';

export type MvpTable =
  | 'journeys' | 'explore_sessions' | 'conversation_messages' | 'discovery_items'
  | 'future_visions' | 'strategy_routes' | 'action_plans' | 'milestones'
  | 'action_tasks' | 'reflections' | 'insight_candidates' | 'confirmed_insights'
  | 'plan_revisions' | 'activity_events';

export interface BaseRow {
  id: string;
  user_id: string;
  journey_id?: string | null;
  created_at: string;
  updated_at: string;
  status: Status;
  source_type: SourceType | null;
  source_reference: unknown;
  confirmed_at: string | null;
  version: number;
  idempotency_key: string | null;
  payload: Record<string, unknown>;
}

/** AI の仮説は、本人が確認するまで「確定した事実」として後続処理に渡さない */
export function isUsableAsFact(r: Pick<BaseRow, 'status' | 'source_type'>): boolean {
  if (r.status !== 'confirmed') return false;
  return r.source_type !== 'ai_hypothesis' && r.source_type !== 'external_unverified';
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
