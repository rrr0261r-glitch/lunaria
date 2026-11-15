// Journal(今日・暦・振り返り)の端末保存を1か所にまとめる。
//
// 以前は「今日」と「暦」がそれぞれ同じキー(lunaria_note_YYYY-MM-DD)を丸ごと上書きしていたため、
// 片方で保存するともう片方の内容(気分の点 / 気づき・感謝など)が消えていた。
// ここでは必ず既存の内容にマージし、書き換え前の版を追記型の履歴に残す(削除しない)。
//
// キーの形式は従来どおりなので、旧データはそのまま読める(移行不要)。

export const NOTE_PREFIX = 'lunaria_note_';
/** 変更履歴。NOTE_PREFIX で始めない(一覧の読み込みに混ざらないように) */
export const LOG_PREFIX = 'lunaria_journal_log_v1:';

import { scopedStorage } from '@/lib/account/scope';

export type JournalSource = 'today' | 'calendar' | 'compass' | 'migration' | 'sync' | 'adopt';

export interface JournalNote {
  moodX?: number; moodY?: number; moodColor?: string; moodText?: string;
  kidzuki?: string; emotion?: string; karada?: string; kansha?: string; negai?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

export interface JournalRevision { at: string; source: JournalSource; before: JournalNote | null; after: JournalNote }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>;
/** いまの持ち主(アカウント)の保存領域。ほかのアカウントの記録は見えない(lib/account/scope.ts) */
const store = (): Store | null => {
  try { return typeof window !== 'undefined' ? scopedStorage() : null; } catch { return null; }
};

export const noteKey = (date: string) => `${NOTE_PREFIX}${date}`;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export function readNote(date: string, st: Store | null = store()): JournalNote | null {
  if (!st) return null;
  try {
    const raw = st.getItem(noteKey(date));
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as JournalNote) : null;
  } catch { return null; }
}

export function readLog(date: string, st: Store | null = store()): JournalRevision[] {
  if (!st) return [];
  try { const v = JSON.parse(st.getItem(LOG_PREFIX + date) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

/**
 * 既存の内容にマージして保存する。undefined の項目は既存を残す(空文字は「本人が消した」として保存)。
 * 書き換え前と後を履歴に追記する。成功したら保存後の内容、失敗したら null。
 */
export function writeNote(date: string, patch: JournalNote, source: JournalSource, st: Store | null = store()): JournalNote | null {
  if (!st || !isDate(date)) return null;
  const before = readNote(date, st);
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  const after: JournalNote = { ...(before ?? {}), ...clean, updatedAt: new Date().toISOString() };
  try {
    // 先に履歴を残す(本体の保存に失敗しても、以前の版は失われない)
    const log = readLog(date, st);
    log.push({ at: after.updatedAt as string, source, before, after });
    st.setItem(LOG_PREFIX + date, JSON.stringify(log));
  } catch { /* 容量不足などで履歴が書けなくても本体の保存は試みる */ }
  try { st.setItem(noteKey(date), JSON.stringify(after)); return after; } catch { return null; }
}

/** 全ての日付の記録(古い順)。壊れた行は読み飛ばす */
export function listNotes(st: Store | null = store()): { date: string; note: JournalNote }[] {
  if (!st) return [];
  const out: { date: string; note: JournalNote }[] = [];
  for (let i = 0; i < st.length; i++) {
    const k = st.key(i);
    if (!k || !k.startsWith(NOTE_PREFIX)) continue;
    const date = k.slice(NOTE_PREFIX.length);
    if (!isDate(date)) continue;
    const note = readNote(date, st);
    if (note) out.push({ date, note });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** 根拠として使えるように、記録を1行の本人の言葉にする(AIの解釈は混ぜない) */
export function noteText(n: JournalNote): string {
  const parts: [string, unknown][] = [['今日のことば', n.moodText], ['気づき', n.kidzuki], ['感情', n.emotion], ['からだ', n.karada], ['感謝', n.kansha], ['願い', n.negai]];
  return parts.filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => `${k}: ${(v as string).trim()}`).join(' / ');
}

/** Journey の根拠参照に渡す Journal 記録(新しい順に最大 n 件、本文があるものだけ) */
export function journalRecords(n = 30, st: Store | null = store()): { id: string; type: 'journal'; date: string; text: string }[] {
  return listNotes(st)
    .map(({ date, note }) => ({ id: `journal:${date}`, type: 'journal' as const, date, text: noteText(note) }))
    .filter(r => r.text)
    .slice(-n)
    .reverse();
}
