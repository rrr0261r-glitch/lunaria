// ══════════════════════════════════════════════════════
// 探索 v0 — セッションの作成と、ちいさな更新ヘルパー
// すべて「新しいオブジェクトを返す」形にして、React の state と相性よくしている。
// ══════════════════════════════════════════════════════

import {
  EXPLORE_SCHEMA_VERSION,
  type Author,
  type ExploreSession,
  type LogEvent,
  type LogType,
  type OrganizeItem,
} from './types';

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createSession(): ExploreSession {
  const at = nowIso();
  const s: ExploreSession = {
    schemaVersion: EXPLORE_SCHEMA_VERSION,
    id: newId('ex'),
    createdAt: at,
    updatedAt: at,
    completedAt: null,
    stage: 'entry',
    firstText: '',
    moodBefore: null,
    moodAfter: null,
    organize: [],
    organizeFromAi: false,
    questions: [],
    perspectives: [],
    summary: null,
    log: [],
  };
  return withLog(s, 'session_start', 'system', {});
}

/** ログを1件足して updatedAt も更新する */
export function withLog(
  s: ExploreSession,
  type: LogType,
  actor: Author | 'system',
  data: Record<string, unknown> = {},
): ExploreSession {
  const at = nowIso();
  const ev: LogEvent = { at, type, actor, data };
  return { ...s, updatedAt: at, log: [...s.log, ev] };
}

export function touch(s: ExploreSession): ExploreSession {
  return { ...s, updatedAt: nowIso() };
}

export function activeOrganize(s: ExploreSession): OrganizeItem[] {
  return s.organize.filter(i => !i.deleted);
}

/** 本人が書いた言葉だけを集める(AI の引用が「本当に本人の言葉か」を確かめるために使う) */
export function userCorpus(s: ExploreSession): string {
  const parts: string[] = [s.firstText];
  for (const q of s.questions) if (q.answer) parts.push(q.answer);
  for (const r of s.perspectives) for (const a of r.userAdded) parts.push(a.text);
  for (const i of s.organize) if (i.source === 'user_added' || i.edited) parts.push(i.text);
  return parts.join('\n');
}

/** API に渡す文脈(本人の言葉 / 整理 / これまでの問いと答え) */
export function buildContext(s: ExploreSession) {
  return {
    firstText: s.firstText,
    organize: activeOrganize(s).map(i => ({
      kind: i.kind,
      text: i.text,
      source: i.source,
    })),
    turns: s.questions
      .filter(q => !q.skipped && q.answer)
      .map(q => ({ question: q.question, answer: q.answer as string })),
    selections: s.perspectives.map(r => ({
      selected: r.offered.filter(o => r.selectedIds.includes(o.id)).map(o => o.label),
      added: r.userAdded.map(a => a.text),
      noneFit: r.noneFit,
      notSure: r.notSure,
    })),
  };
}

/** 配列をシャッフル(選択肢の並び順が、特定の観点を先頭に置かないように) */
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
