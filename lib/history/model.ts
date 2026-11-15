// Phase 4: Journal と Journey(と Reflect)の記録を、本人の歴史として横断的に読むための共通モデル。
//
// ・読み取り専用の変換。既存の保存形式(lunaria_note_* / Journey の下書き / Supabase の行)には書き込まない。
// ・text は「本人の原文」だけ。AI の要約・仮説・AIが作ったタスク名は混ぜない。
// ・id は記録元の id から決まる安定した値。端末とクラウドで同じ記録は同じ id になり、重複表示しない。
// ・所有者: 端末の記録は 'local'、クラウドの行は user_id。表示する人(viewer)以外の user_id は捨てる。

import type { JournalNote } from '@/lib/journal/store';
import type { DKind, Draft } from '@/lib/mvp/journey';

export type HistorySource = 'journal' | 'journey' | 'reflect';
export type RecordKind = 'journal_note' | 'journey_message' | 'journey_future' | 'journey_reflection' | 'reflect_entry';

/** 端末にだけある記録の所有者 */
export const LOCAL_OWNER = 'local';

export interface RecordPart { label: string; text: string }

export interface HistoryRecord {
  /** 安定した id(例: journal:2026-11-10 / journey:msg:m_xxx / reflect:rs_xxx) */
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  /** 表示・並べ替え用の日付(YYYY-MM-DD, 日本時間) */
  date: string;
  /** 本人の原文(項目ごとに改行。見出しは含めない) */
  text: string;
  /** 見出しつきの原文(表示用) */
  parts: RecordPart[];
  source: HistorySource;
  kind: RecordKind;
  /** 記録元の表示名 */
  label: string;
  /** 元の記録へ戻るための情報 */
  ref: { date?: string; journeyId?: string; itemId?: string };
  origin: 'device' | 'cloud';
  /** 原文ではない補足(表示だけ。分析には使わない) */
  context?: string;
  moodColor?: string;
}

const SOURCE_LABEL: Record<HistorySource, string> = { journal: 'Journal', journey: 'Journey', reflect: 'Reflect' };
export const sourceLabel = (s: HistorySource) => SOURCE_LABEL[s];

/** ISO 日時 → 日本時間の日付 */
export function jstDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso.slice(0, 10);
  return new Date(t + 9 * 3600000).toISOString().slice(0, 10);
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const mk = (parts: RecordPart[]) => parts.filter(p => p.text);

function rec(r: Omit<HistoryRecord, 'text'>): HistoryRecord | null {
  const parts = mk(r.parts);
  if (parts.length === 0) return null; // 本文の無い記録(全部消された等)は出さない
  return { ...r, parts, text: parts.map(p => p.text).join('\n') };
}

// ───────── Journal ─────────

const JOURNAL_FIELDS: [keyof JournalNote, string][] = [
  ['moodText', '今日のことば'], ['kidzuki', '気づき'], ['emotion', '感情'], ['karada', 'からだ'], ['kansha', '感謝'], ['negai', '願い'],
];

/** Journal の1日分 → 記録。createdAt は変更履歴の最初の時刻(無ければその日の日付) */
export function fromJournal(date: string, note: JournalNote, firstAt?: string | null): HistoryRecord | null {
  const updated = clean(note.updatedAt) || `${date}T00:00:00+09:00`;
  return rec({
    id: `journal:${date}`, ownerId: LOCAL_OWNER, createdAt: firstAt || updated, updatedAt: updated, date,
    parts: JOURNAL_FIELDS.map(([k, label]) => ({ label, text: clean(note[k]) })),
    source: 'journal', kind: 'journal_note', label: 'Journal(今日・暦)', ref: { date }, origin: 'device',
    moodColor: typeof note.moodColor === 'string' ? note.moodColor : undefined,
  });
}

// ───────── Journey(本人の発言・未来像・振り返りだけ。AIの質問や要約は入れない) ─────────

export function fromJourney(d: Draft): HistoryRecord[] {
  const out: (HistoryRecord | null)[] = [];
  for (const m of d.messages ?? []) {
    if (m.role !== 'user') continue;
    out.push(rec({
      id: `journey:msg:${m.id}`, ownerId: LOCAL_OWNER, createdAt: m.at, updatedAt: m.at, date: jstDate(m.at),
      parts: [{ label: 'Explore で話したこと', text: clean(m.content) }],
      source: 'journey', kind: 'journey_message', label: 'Journey・Explore', ref: { journeyId: d.id, itemId: m.id }, origin: 'device',
    }));
  }
  const fut = d.future;
  if (fut && (clean(fut.text) || fut.turns?.some(t => clean(t.answer)))) {
    const at = d.messages?.find(m => m.role === 'user')?.at ?? d.createdAt;
    out.push(rec({
      id: `journey:future:${d.id}`, ownerId: LOCAL_OWNER, createdAt: at, updatedAt: d.updatedAt, date: jstDate(at),
      parts: [{ label: '望む未来', text: clean(fut.text) }, ...(fut.turns ?? []).map(t => ({ label: '問いへの答え', text: clean(t.answer) }))],
      source: 'journey', kind: 'journey_future', label: 'Journey・Future', ref: { journeyId: d.id }, origin: 'device',
    }));
  }
  for (const r of d.reflections ?? []) {
    const task = d.plan?.tasks?.find(t => t.id === r.taskId)?.title;
    out.push(rec({
      id: `journey:reflection:${r.id}`, ownerId: LOCAL_OWNER, createdAt: r.at, updatedAt: r.at, date: jstDate(r.at),
      parts: [
        { label: '行ったこと', text: clean(r.did) }, { label: '結果', text: clean(r.result) },
        { label: '感じたこと', text: clean(r.feeling) }, { label: '発見', text: clean(r.discovery) },
        ...(r.followups ?? []).map(q => ({ label: '追加の問いへの答え', text: clean(q.answer) })),
      ],
      source: 'journey', kind: 'journey_reflection', label: 'Journey・振り返り', ref: { journeyId: d.id, itemId: r.id }, origin: 'device',
      context: task ? `タスク: ${task}` : undefined,
    }));
  }
  return out.filter((x): x is HistoryRecord => !!x);
}

// ───────── Reflect(Phase 4 の自由記述) ─────────

export interface ReflectEntry {
  id: string; at: string; updatedAt: string; text: string;
  status: 'active' | 'deleted';
  /** 訂正前の版(消さずに残す) */
  revisions: { at: string; text: string }[];
  relatedIds: string[];
  hypothesisId: string | null;
  /** AIの問いへの本人の答え(任意) */
  answer: { question: string; text: string; at: string } | null;
}

export function fromReflect(e: ReflectEntry): HistoryRecord | null {
  if (e.status === 'deleted') return null;
  return rec({
    id: `reflect:${e.id}`, ownerId: LOCAL_OWNER, createdAt: e.at, updatedAt: e.updatedAt, date: jstDate(e.at),
    parts: [{ label: 'いまの気持ち', text: clean(e.text) }, ...(e.answer ? [{ label: '問いへの答え', text: clean(e.answer.text) }] : [])],
    source: 'reflect', kind: 'reflect_entry', label: 'Reflect', ref: { itemId: e.id }, origin: 'device',
  });
}

// ───────── クラウド(Supabase。本人のセッション + RLS で読んだ行) ─────────

export interface CloudRow {
  id: string; user_id: string; idempotency_key: string | null; created_at: string; updated_at: string; status: string;
  role?: string; content?: string | null; payload?: Record<string, unknown> | null;
}

/** 同期済みの Journey の行 → 記録。id は端末側と同じ規則(idempotency_key = 端末の id)なので重複しない */
export function fromCloudRows(table: 'conversation_messages' | 'future_visions' | 'reflections', rows: CloudRow[]): HistoryRecord[] {
  const out: (HistoryRecord | null)[] = [];
  for (const r of rows) {
    if (!r || r.status === 'deleted' || !r.idempotency_key || typeof r.user_id !== 'string') continue;
    const base = { ownerId: r.user_id, createdAt: r.created_at, updatedAt: r.updated_at || r.created_at, date: jstDate(r.created_at), origin: 'cloud' as const };
    if (table === 'conversation_messages') {
      if (r.role !== 'user') continue;
      out.push(rec({ ...base, id: `journey:msg:${r.idempotency_key}`, parts: [{ label: 'Explore で話したこと', text: clean(r.content) }], source: 'journey', kind: 'journey_message', label: 'Journey・Explore', ref: { itemId: r.idempotency_key } }));
    } else if (table === 'future_visions') {
      const jid = r.idempotency_key.replace(/:f$/, '');
      const turns = Array.isArray(r.payload?.turns) ? (r.payload!.turns as { answer?: unknown }[]) : [];
      out.push(rec({ ...base, id: `journey:future:${jid}`, parts: [{ label: '望む未来', text: clean(r.content) }, ...turns.map(t => ({ label: '問いへの答え', text: clean(t?.answer) }))], source: 'journey', kind: 'journey_future', label: 'Journey・Future', ref: { journeyId: jid } }));
    } else {
      const p = r.payload ?? {};
      const fu = Array.isArray(p.followups) ? (p.followups as { answer?: unknown }[]) : [];
      const at = clean(p.at) || r.created_at;
      out.push(rec({ ...base, createdAt: at, date: jstDate(at), id: `journey:reflection:${r.idempotency_key}`,
        parts: [{ label: '行ったこと', text: clean(p.did) }, { label: '結果', text: clean(p.result) }, { label: '感じたこと', text: clean(p.feeling) }, { label: '発見', text: clean(p.discovery) }, ...fu.map(q => ({ label: '追加の問いへの答え', text: clean(q?.answer) }))],
        source: 'journey', kind: 'journey_reflection', label: 'Journey・振り返り', ref: { itemId: r.idempotency_key } }));
    }
  }
  return out.filter((x): x is HistoryRecord => !!x);
}

// ───────── 統合 ─────────

/**
 * 複数の取得元をまとめる。
 *  ・viewer 以外の所有者の記録は捨てる(端末の記録 'local' は、その端末の本人のもの)
 *  ・同じ id は1件に(新しく更新された方。同時刻なら端末の方)
 *  ・新しい順
 */
export function mergeHistory(lists: HistoryRecord[][], viewerId: string | null): HistoryRecord[] {
  const byId = new Map<string, HistoryRecord>();
  for (const list of lists) {
    for (const r of list) {
      if (r.ownerId !== LOCAL_OWNER && r.ownerId !== viewerId) continue;
      const prev = byId.get(r.id);
      if (!prev) { byId.set(r.id, r); continue; }
      const newer = r.updatedAt > prev.updatedAt || (r.updatedAt === prev.updatedAt && r.origin === 'device' && prev.origin === 'cloud');
      if (newer) byId.set(r.id, { ...r, createdAt: prev.createdAt < r.createdAt ? prev.createdAt : r.createdAt });
    }
  }
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

/** 検索(空白区切りの語をすべて含むもの。大文字小文字・全角半角を区別しない) */
export function searchHistory(records: HistoryRecord[], q: string, source: HistorySource | 'all' = 'all'): HistoryRecord[] {
  const norm = (s: string) => s.normalize('NFKC').toLowerCase();
  const terms = norm(q).split(/\s+/).filter(Boolean);
  return records.filter(r => (source === 'all' || r.source === source) && terms.every(t => norm(r.text + '\n' + r.date).includes(t)));
}

/** Journey の Discovery カード(既存の5分類)。Evolution・Discovery で本人の確認状態つきで並べる */
export interface CardEntry {
  id: string; journeyId: string; kind: DKind; text: string; status: 'draft' | 'confirmed' | 'held';
  source: 'user_statement' | 'ai_summary' | 'ai_hypothesis'; at: string;
}
export function cardsOf(d: Draft): CardEntry[] {
  const at = d.updatedAt ?? d.createdAt;
  return (d.discovery ?? []).filter(i => i.status !== 'deleted').map(i => ({ id: i.id, journeyId: d.id, kind: i.kind, text: i.text, status: i.status as CardEntry['status'], source: i.source, at }));
}
