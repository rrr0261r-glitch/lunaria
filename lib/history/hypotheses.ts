// Phase 4: Reflect / Discovery の「仮説」。本人が確認・編集・保留・却下できる。
//
//  ・AI(またはルール)の文と、本人が書き直した文を分けて持つ(text / userText)
//  ・却下した仮説は消さずに残し、同じ候補を二度と出さない・確定事項として使わない
//  ・根拠の記録が消えた仮説は「根拠なし」として扱い、確定事項として使わない

import type { Evidence, FindingKind } from './analyze';

export type HypKind = FindingKind | 'reflect';
export type HypStatus = 'proposed' | 'confirmed' | 'held' | 'rejected';
export const HYP_KIND_LABEL: Record<HypKind, string> = { theme: 'くり返し出てくる言葉', tension: '向きの違う気持ち', reflect: '過去と今の見比べ' };
export const HYP_STATUS_LABEL: Record<HypStatus, string> = { proposed: '未確認', confirmed: 'あなたが確認', held: '保留', rejected: '却下' };

export interface ViewChoice {
  options: { viewpoint: string; label: string }[];
  selected: string[]; own: string; noneFit: boolean; notSure: boolean; at: string;
}

export interface Hypothesis {
  id: string;
  /** 同じ候補を見分けるキー(例: theme:仕事)。却下済みのキーは再提案しない */
  key: string;
  kind: HypKind;
  /** AI(ルール)が出した文。変更しない */
  text: string;
  /** 本人が書き直した文(あれば、こちらを表示・使用する) */
  userText: string | null;
  evidence: Evidence[];
  status: HypStatus;
  createdAt: string; updatedAt: string;
  origin: 'ai' | 'mock';
  /** 「別の見方」で本人が選んだ・書いたもの */
  view: ViewChoice | null;
  /** Journey の Discovery カードに送った先 */
  linkedCard: { journeyId: string; itemId: string } | null;
}

export const shownText = (h: Hypothesis) => h.userText ?? h.text;

/** 根拠の記録がまだ存在するか */
export const evidenceAlive = (h: Hypothesis, liveIds: Set<string>) => h.evidence.some(e => liveIds.has(e.id));

/** 本人が確認し、根拠がまだある仮説だけを「確定事項」として後続(Evolution・AI への文脈)で使う */
export function usableAsFact(list: Hypothesis[], liveIds: Set<string>): Hypothesis[] {
  return list.filter(h => h.status === 'confirmed' && evidenceAlive(h, liveIds));
}

/** 新しい候補のうち、まだ出していないものだけ(却下・確認・保留済みのキーは除く) */
export function onlyNew<T extends { key: string }>(cands: T[], existing: Hypothesis[]): T[] {
  const seen = new Set(existing.map(h => h.key));
  return cands.filter(c => !seen.has(c.key));
}

/** AI に「出さないで」と伝えるキー(提示済みすべて) */
export const avoidKeys = (list: Hypothesis[]) => list.map(h => h.key);

export function newHypothesis(p: { key: string; kind: HypKind; text: string; evidence: Evidence[]; origin: 'ai' | 'mock' }, id: string, at = new Date().toISOString()): Hypothesis {
  return { id, ...p, userText: null, status: 'proposed', createdAt: at, updatedAt: at, view: null, linkedCard: null };
}

export type HypAction =
  | { type: 'confirm' } | { type: 'hold' } | { type: 'reject' } | { type: 'reopen' }
  | { type: 'edit'; text: string } | { type: 'view'; view: ViewChoice } | { type: 'link'; journeyId: string; itemId: string };

/** 状態の変更。編集は「本人の言葉」として確認済みにする(元の文は text に残る) */
export function applyHyp(h: Hypothesis, a: HypAction, at = new Date().toISOString()): Hypothesis {
  const base = { ...h, updatedAt: at };
  switch (a.type) {
    case 'confirm': return { ...base, status: 'confirmed' };
    case 'hold': return { ...base, status: 'held' };
    case 'reject': return { ...base, status: 'rejected' };
    case 'reopen': return { ...base, status: 'proposed' };
    case 'edit': { const t = a.text.trim(); return t ? { ...base, userText: t, status: 'confirmed' } : h; }
    case 'view': return { ...base, view: a.view };
    case 'link': return { ...base, linkedCard: { journeyId: a.journeyId, itemId: a.itemId } };
  }
}
