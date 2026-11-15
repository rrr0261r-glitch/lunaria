// Phase 4 の端末保存(Reflect の記録・下書き・仮説・保留への「いまの考え」)。
// 既存の Journal / Journey のキーには書き込まない(Journey の Discovery へ送るときだけ、下書きにカードを足す)。

import { listNotes, readLog } from '@/lib/journal/store';
import { normalizeDraft, uid, newDraft, type DItem, type DKind, type Draft } from '@/lib/mvp/journey';
import { cardsOf, fromJournal, fromJourney, fromReflect, type CardEntry, type HistoryRecord, type ReflectEntry } from './model';
import type { Hypothesis } from './hypotheses';
import { scopedStorage } from '@/lib/account/scope';

export const H_PREFIX = 'lunaria_history_v1:';
const JOURNEY_DRAFT = 'lunaria_mvp_draft_v1:';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>;
/** いまの持ち主(アカウント)の保存領域 */
const ls = (): Store | null => { try { return typeof window !== 'undefined' ? scopedStorage() : null; } catch { return null; } };

function load<T>(key: string, fallback: T, st: Store | null = ls()): T {
  if (!st) return fallback;
  try { const r = st.getItem(key); return r ? (JSON.parse(r) as T) : fallback; } catch { return fallback; }
}
function save(key: string, v: unknown, st: Store | null = ls()): boolean {
  if (!st) return false;
  try { st.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
}

export const reflectStore = {
  list: (st?: Store | null) => { const v = load<ReflectEntry[]>(H_PREFIX + 'reflect', [], st); return Array.isArray(v) ? v : []; },
  saveAll: (v: ReflectEntry[], st?: Store | null) => save(H_PREFIX + 'reflect', v, st),
  /** 途中保存(いまの気持ちの下書き) */
  draft: (st?: Store | null) => load<{ text: string; savedAt: string } | null>(H_PREFIX + 'reflect_draft', null, st),
  saveDraft: (text: string, st?: Store | null) => save(H_PREFIX + 'reflect_draft', { text, savedAt: new Date().toISOString() }, st),
};

export const hypStore = {
  list: (st?: Store | null) => { const v = load<Hypothesis[]>(H_PREFIX + 'hypotheses', [], st); return Array.isArray(v) ? v : []; },
  saveAll: (v: Hypothesis[], st?: Store | null) => save(H_PREFIX + 'hypotheses', v, st),
};

export interface Revisit { id: string; targetId: string; at: string; text: string }
export const revisitStore = {
  list: (st?: Store | null) => { const v = load<Revisit[]>(H_PREFIX + 'revisits', [], st); return Array.isArray(v) ? v : []; },
  saveAll: (v: Revisit[], st?: Store | null) => save(H_PREFIX + 'revisits', v, st),
};

/** Journey の下書き(いま開いているもの + 保管庫)。壊れていれば読み飛ばす */
export function journeyDrafts(st: Store | null = ls()): Draft[] {
  const cur = load<Draft | null>(JOURNEY_DRAFT + 'current', null, st);
  const arc = load<Draft[]>(JOURNEY_DRAFT + 'archive', [], st);
  const all = [...(cur && typeof cur === 'object' ? [cur] : []), ...(Array.isArray(arc) ? arc : [])];
  // 同じ Journey が「いま」と保管庫の両方にあるときは、新しく更新された方だけを使う(カード・保留の重複を防ぐ)
  const byId = new Map<string, Draft>();
  for (const raw of all) {
    if (!raw || typeof raw.id !== 'string') continue;
    let d: Draft;
    try { d = normalizeDraft(raw); } catch { continue; }
    const prev = byId.get(d.id);
    if (!prev || (d.updatedAt ?? '') > (prev.updatedAt ?? '')) byId.set(d.id, d);
  }
  return [...byId.values()];
}

/** 保留した選択(Journey の保留カード・決めずに終えた Journey・保留した仮説) */
export interface HeldEntry { id: string; at: string; label: string; text: string; href: string }

export interface LocalHistory { records: HistoryRecord[]; cards: CardEntry[]; held: HeldEntry[]; journeyInsights: { id: string; text: string; at: string }[] }

/** この端末にある記録をすべて読む(読み取りのみ) */
export function loadLocal(st: Store | null = ls()): LocalHistory {
  const records: HistoryRecord[] = [];
  for (const { date, note } of listNotes(st)) {
    const r = fromJournal(date, note, readLog(date, st)[0]?.at ?? null);
    if (r) records.push(r);
  }
  const ds = journeyDrafts(st);
  const cards: CardEntry[] = [];
  const held: HeldEntry[] = [];
  const journeyInsights: LocalHistory['journeyInsights'] = [];
  for (const d of ds) {
    records.push(...fromJourney(d));
    cards.push(...cardsOf(d));
    for (const c of cardsOf(d)) if (c.status === 'held') held.push({ id: `card:${c.id}`, at: c.at, label: 'Journey の保留したカード', text: c.text, href: '/journey' });
    if (d.endReason === 'undecided' && d.endedAt) {
      const first = d.messages.find(m => m.role === 'user')?.content ?? d.future.text;
      held.push({ id: `journey:${d.id}`, at: d.endedAt, label: '決めずに終えた Journey', text: (first || '(言葉はまだありません)').slice(0, 120), href: '/journey' });
    }
    for (const i of d.insights ?? []) {
      if (i.status === 'confirmed') journeyInsights.push({ id: i.id, text: i.text, at: d.updatedAt });
      if (i.status === 'held') held.push({ id: `insight:${i.id}`, at: d.updatedAt, label: 'Journey で保留した仮説', text: i.text, href: '/journey' });
    }
  }
  for (const e of reflectStore.list(st)) { const r = fromReflect(e); if (r) records.push(r); }
  for (const h of hypStore.list(st)) if (h.status === 'held') held.push({ id: `hyp:${h.id}`, at: h.updatedAt, label: '保留した仮説', text: h.userText ?? h.text, href: `/history/discovery#${h.id}` });
  return { records, cards, held: held.sort((a, b) => a.at.localeCompare(b.at)), journeyInsights };
}

/**
 * 仮説を Journey の Discovery カードとして送る(未確認のまま。Journey 側で本人が承認する)。
 * いま開いている Journey が無ければ新しく作る。足したカードの id を返す。
 */
export function sendToJourneyCard(text: string, kind: DKind, userAuthored: boolean, st: Store | null = ls()): { journeyId: string; itemId: string } | null {
  const raw = load<Draft | null>(JOURNEY_DRAFT + 'current', null, st);
  const d = raw ? normalizeDraft(raw) : newDraft();
  const item: DItem = {
    id: uid('d'), kind, text: text.slice(0, 80),
    origin: userAuthored ? 'statement' : 'ai_hypothesis', source: userAuthored ? 'user_statement' : 'ai_hypothesis',
    quote: null, messageId: null, status: 'draft', edited: userAuthored,
  };
  const next: Draft = { ...d, discovery: [...d.discovery, item], updatedAt: new Date().toISOString() };
  return save(JOURNEY_DRAFT + 'current', next, st) ? { journeyId: d.id, itemId: item.id } : null;
}
