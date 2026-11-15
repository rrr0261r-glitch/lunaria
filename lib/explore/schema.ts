// ══════════════════════════════════════════════════════
// 探索 v0 — スキーマ検証
//
// AI が返した JSON は、そのまま信用しない。
// ここで形・長さ・ルール(誘導しない、本人の言葉は原文にある、など)を確かめる。
// 追加ライブラリは使わず、小さな型ガードで書いている。
// ══════════════════════════════════════════════════════

import {
  EXPLORE_SCHEMA_VERSION,
  ORGANIZE_KINDS,
  STAGES,
  type ExploreSession,
  type OrganizeKind,
  type ViewpointKind,
} from './types';

export type Result<T> = { ok: true; data: T } | { ok: false; reason: string };

const fail = <T>(reason: string): Result<T> => ({ ok: false, reason });

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown, min: number, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length < min || t.length > max) return null;
  return t;
}

/** 本人の原文に含まれているかを確かめるための正規化(空白・全角半角の差を無視) */
export function normalizeForMatch(s: string): string {
  return s.normalize('NFKC').replace(/\s+/g, '');
}

export function isQuoteOf(quote: string, source: string): boolean {
  const q = normalizeForMatch(quote);
  if (q.length === 0) return false;
  return normalizeForMatch(source).includes(q);
}

// ───────── AI の返答 ─────────

export interface AiOrganizeItem {
  kind: OrganizeKind;
  text: string;
  quote: string | null; // 原文にあると確かめられたときだけ入る
}

/**
 * 整理。
 *  ・basis が quoted でも、quote が本人の原文に無ければ「AIの推測」に落とす
 *  ・各 kind は最大4件、全体で最大16件
 */
export function parseOrganize(raw: unknown, userText: string): Result<AiOrganizeItem[]> {
  if (!isRecord(raw) || !Array.isArray(raw.items)) return fail('items がありません');
  const out: AiOrganizeItem[] = [];
  const perKind: Record<string, number> = {};
  for (const it of raw.items) {
    if (!isRecord(it)) continue;
    const kind = it.kind;
    if (typeof kind !== 'string' || !(ORGANIZE_KINDS as string[]).includes(kind)) continue;
    const text = str(it.text, 1, 80);
    if (!text) continue;
    perKind[kind] = (perKind[kind] ?? 0) + 1;
    if (perKind[kind] > 4) continue;
    let quote: string | null = null;
    if (it.basis === 'quoted' && typeof it.quote === 'string') {
      const q = it.quote.trim();
      if (q.length > 0 && q.length <= 120 && isQuoteOf(q, userText)) quote = q;
    }
    out.push({ kind: kind as OrganizeKind, text, quote });
    if (out.length >= 16) break;
  }
  if (out.length === 0) return fail('整理できる項目がありません');
  return { ok: true, data: out };
}

export interface AiQuestion {
  intent: string;
  question: string;
}

const LEADING_PATTERNS = [
  /〜?すべき/,
  /した方が(いい|良い)/,
  /したほうが(いい|良い)/,
  /ですよね[?？]?$/,
  /ではないでしょうか/,
  /のはずです/,
  /に違いありません/,
];

/**
 * 問い。
 *  ・質問は1つ(？が2つ以上なら却下)
 *  ・意図は短く
 *  ・誘導っぽい言い回しが入っていたら却下
 */
export function parseQuestion(raw: unknown): Result<AiQuestion> {
  if (!isRecord(raw)) return fail('形が違います');
  const intent = str(raw.intent, 8, 160);
  const question = str(raw.question, 6, 120);
  if (!intent) return fail('intent がありません');
  if (!question) return fail('question がありません');
  const marks = (question.match(/[？?]/g) ?? []).length;
  if (marks > 1) return fail('質問が複数あります');
  if (LEADING_PATTERNS.some(p => p.test(question))) return fail('誘導的な言い回しです');
  return { ok: true, data: { intent, question } };
}

export interface AiPerspective {
  viewpoint: ViewpointKind;
  label: string;
}

const VIEWPOINTS: ViewpointKind[] = [
  'self',
  'situation',
  'environment',
  'values',
  'relationship',
  'body',
];

/**
 * 別の見方。
 *  ・3〜5件
 *  ・観点は3種類以上、かつ内面(self)だけに偏らない(状況・環境・人間関係のどれかを1つ以上)
 */
export function parsePerspectives(raw: unknown): Result<AiPerspective[]> {
  if (!isRecord(raw) || !Array.isArray(raw.options)) return fail('options がありません');
  const out: AiPerspective[] = [];
  const seen = new Set<string>();
  for (const o of raw.options) {
    if (!isRecord(o)) continue;
    const vp = o.viewpoint;
    if (typeof vp !== 'string' || !(VIEWPOINTS as string[]).includes(vp)) continue;
    const label = str(o.label, 3, 60);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push({ viewpoint: vp as ViewpointKind, label });
    if (out.length >= 5) break;
  }
  if (out.length < 3) return fail('選択肢が少なすぎます');
  const kinds = new Set(out.map(o => o.viewpoint));
  if (kinds.size < 3) return fail('観点が偏っています');
  const outer = out.some(o => o.viewpoint === 'situation' || o.viewpoint === 'environment' || o.viewpoint === 'relationship');
  if (!outer) return fail('状況・環境・人間関係の観点がありません');
  return { ok: true, data: out };
}

export interface AiSummary {
  findings: { text: string; quote: string | null }[];
  unresolved: string[];
}

/** 今日の整理。見えてきたことは最大4件、未解決は最大4件 */
export function parseSummary(raw: unknown, userCorpus: string): Result<AiSummary> {
  if (!isRecord(raw)) return fail('形が違います');
  const findings: AiSummary['findings'] = [];
  if (Array.isArray(raw.findings)) {
    for (const f of raw.findings) {
      if (!isRecord(f)) continue;
      const text = str(f.text, 4, 120);
      if (!text) continue;
      let quote: string | null = null;
      if (typeof f.quote === 'string') {
        const q = f.quote.trim();
        if (q.length > 0 && q.length <= 120 && isQuoteOf(q, userCorpus)) quote = q;
      }
      findings.push({ text, quote });
      if (findings.length >= 4) break;
    }
  }
  const unresolved: string[] = [];
  if (Array.isArray(raw.unresolved)) {
    for (const u of raw.unresolved) {
      const t = str(u, 3, 100);
      if (t) unresolved.push(t);
      if (unresolved.length >= 4) break;
    }
  }
  if (findings.length === 0 && unresolved.length === 0) return fail('中身がありません');
  return { ok: true, data: { findings, unresolved } };
}

// ───────── 保存データ(localStorage)の確認 ─────────

/**
 * 保存されていたセッションが、今のコードで読める形かを確かめる。
 * 読めないときは null(画面を壊さず、そのセッションだけ無視する)。
 */
export function parseStoredSession(raw: unknown): ExploreSession | null {
  if (!isRecord(raw)) return null;
  if (raw.schemaVersion !== EXPLORE_SCHEMA_VERSION) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (typeof raw.createdAt !== 'string' || typeof raw.updatedAt !== 'string') return null;
  if (typeof raw.stage !== 'string' || !(STAGES as string[]).includes(raw.stage)) return null;
  if (typeof raw.firstText !== 'string') return null;
  if (!Array.isArray(raw.organize) || !Array.isArray(raw.questions)) return null;
  if (!Array.isArray(raw.perspectives) || !Array.isArray(raw.log)) return null;
  return raw as unknown as ExploreSession;
}
