// Phase 4: Reflect / Discovery の AI 応答の検証。モック応答も同じ検証を通す。
//  ・根拠(evidence)は、渡した記録の id で、quote がその記録の原文に実在するものだけ
//  ・根拠の無い発見は捨てる。断定・評価の表現も捨てる
//  ・問いは1つまで(parseQuestion: 「？」が2つ以上・誘導は却下)
import { isQuoteOf, parseQuestion } from '@/lib/explore/schema';
import type { Result } from '@/lib/mvp/types';
import { isJudgemental, type Evidence, type Finding, type Rec, type ReflectView } from './analyze';

const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown, min: number, max: number) => (typeof x === 'string' && x.trim().length >= min && x.trim().length <= max ? x.trim() : null);

function evidenceOf(raw: unknown, byId: Map<string, Rec>): Evidence[] {
  if (!Array.isArray(raw)) return [];
  const out: Evidence[] = [];
  for (const e of raw) {
    if (!isRec(e) || typeof e.id !== 'string') continue;
    const r = byId.get(e.id);
    const q = str(e.quote, 1, 200);
    if (!r || !q || !isQuoteOf(q, r.text)) continue; // 原文に無い引用 = 根拠にならない
    if (!out.some(x => x.id === e.id && x.quote === q)) out.push({ id: e.id, quote: q });
  }
  return out;
}

export function parseHistoryReflect(raw: unknown, records: Rec[]): Result<ReflectView> {
  if (!isRec(raw)) return { ok: false, error: '形が違います' };
  const byId = new Map(records.map(r => [r.id, r]));
  let hypothesis: ReflectView['hypothesis'] = null;
  if (isRec(raw.hypothesis)) {
    const text = str(raw.hypothesis.text, 4, 200);
    const evidence = evidenceOf(raw.hypothesis.evidence, byId);
    if (text && !isJudgemental(text) && evidence.length > 0) hypothesis = { text, evidence };
  }
  let question: ReflectView['question'] = null;
  if (raw.question != null) {
    const q = parseQuestion(raw.question);
    if (q.ok && !isJudgemental(q.data.question)) question = q.data;
  }
  return { ok: true, data: { hypothesis, question } };
}

export function parseHistoryFindings(raw: unknown, records: Rec[], avoid: string[] = []): Result<Finding[]> {
  if (!isRec(raw) || !Array.isArray(raw.findings)) return { ok: false, error: 'findings がありません' };
  const byId = new Map(records.map(r => [r.id, r]));
  const out: Finding[] = [];
  for (const f of raw.findings) {
    if (!isRec(f) || (f.kind !== 'theme' && f.kind !== 'tension')) continue;
    const text = str(f.text, 4, 200);
    if (!text || isJudgemental(text)) continue;
    const evidence = evidenceOf(f.evidence, byId);
    const ids = new Set(evidence.map(e => e.id));
    // くり返し = 2つ以上の記録。違う向きの気持ち = 引用が2つ以上(同じ記録の中でもよい)
    if (f.kind === 'theme' ? ids.size < 2 : evidence.length < 1) continue;
    const key = str(f.key, 1, 80) ?? `${f.kind}:${text.slice(0, 40)}`;
    if (avoid.includes(key) || out.some(o => o.key === key)) continue;
    out.push({ kind: f.kind, key, text, evidence });
    if (out.length >= 8) break;
  }
  return { ok: true, data: out };
}
