import { isQuoteOf } from '@/lib/explore/schema';
import { parseQuestion } from '@/lib/explore/schema';
import { isDKind, type DKind } from './journey';
import type { Result } from './types';

const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** 質問は1つ・意図つき・誘導なし(v0の検証を再利用)。ready は「整理に進めそう」の提案 */
export function parseTurn(raw: unknown): Result<{ intent: string; question: string; ready: boolean }> {
  const q = parseQuestion(raw);
  if (!q.ok) return { ok: false, error: q.reason };
  const ready = isRec(raw) && raw.ready === true;
  return { ok: true, data: { ...q.data, ready } };
}

export interface AiDiscoveryItem { kind: DKind; text: string; origin: 'statement' | 'summary' | 'ai_hypothesis'; quote: string | null }

/** 発言(statement)は、本人の文章に引用が実在するときだけ。無ければ AI仮説に落とす */
export function parseDiscovery(raw: unknown, userText: string): Result<AiDiscoveryItem[]> {
  if (!isRec(raw) || !Array.isArray(raw.items)) return { ok: false, error: 'items がありません' };
  const out: AiDiscoveryItem[] = [];
  const per: Record<string, number> = {};
  for (const it of raw.items) {
    if (!isRec(it) || !isDKind(it.kind)) continue;
    // 旧 ID(possibility)で返ってきたら、AIの仮説として「空白」に入れる
    const kind: DKind = it.kind === 'possibility' ? 'unconfirmed' : it.kind;
    const legacy = it.kind === 'possibility';
    const text = typeof it.text === 'string' ? it.text.trim() : '';
    if (text.length < 1 || text.length > 80) continue;
    per[kind] = (per[kind] ?? 0) + 1;
    if (per[kind] > 4) continue;
    let origin: AiDiscoveryItem['origin'] = it.origin === 'statement' || it.origin === 'summary' ? it.origin : 'ai_hypothesis';
    let quote: string | null = null;
    if (typeof it.quote === 'string' && it.quote.trim() && isQuoteOf(it.quote.trim(), userText)) quote = it.quote.trim();
    if (origin === 'statement' && !quote) origin = 'ai_hypothesis';
    if (legacy) origin = 'ai_hypothesis';
    out.push({ kind, text, origin, quote });
    if (out.length >= 16) break;
  }
  if (out.length === 0) return { ok: false, error: '項目がありません' };
  return { ok: true, data: out };
}

// ───────── Phase 3: Strategy / Action Plan ─────────
import type { Level } from './journey';
import { LEVEL_FACTOR } from './journey';

const PROB = /(成功率|成功確率|達成率|確率)[^。]{0,8}\d|\d+(\.\d+)?\s*[%％]|必ず成功|確実に(成功|達成)/;
const strs = (x: unknown, max: number, minLen: number, maxLen: number): string[] | null => {
  if (!Array.isArray(x)) return null;
  const out = x.filter((s): s is string => typeof s === 'string').map(s => s.trim()).filter(s => s.length >= minLen && s.length <= maxLen);
  return out.slice(0, max);
};
const one = (x: unknown, min: number, max: number): string | null => (typeof x === 'string' && x.trim().length >= min && x.trim().length <= max ? x.trim() : null);

export interface AiRoute {
  title: string; policy: string; milestones: string[]; period: string; burden: string;
  obstacles: string[]; countermeasures: string[]; alternatives: string[]; unverified: string[];
}

/** 3つの異なるルート。同じ項目で比較できる形か・根拠のない確率が無いかを確かめる */
export function parseRoutes(raw: unknown): Result<AiRoute[]> {
  if (!isRec(raw) || !Array.isArray(raw.routes)) return { ok: false, error: 'routes がありません' };
  const out: AiRoute[] = [];
  for (const r of raw.routes) {
    if (!isRec(r)) continue;
    const title = one(r.title, 2, 40), policy = one(r.policy, 5, 200), period = one(r.period, 2, 60), burden = one(r.burden, 2, 120);
    const milestones = strs(r.milestones, 5, 2, 80), obstacles = strs(r.obstacles, 4, 2, 100), countermeasures = strs(r.countermeasures, 4, 2, 100);
    const alternatives = strs(r.alternatives, 3, 2, 100), unverified = strs(r.unverified ?? [], 4, 2, 100);
    if (!title || !policy || !period || !burden || !milestones || milestones.length < 2 || !obstacles?.length || !countermeasures?.length || !alternatives?.length || !unverified) continue;
    const all = [title, policy, period, burden, ...milestones, ...obstacles, ...countermeasures, ...alternatives, ...unverified].join('\n');
    if (PROB.test(all)) continue;
    out.push({ title, policy, milestones, period, burden, obstacles, countermeasures, alternatives, unverified });
  }
  const titles = new Set(out.map(o => o.title));
  if (out.length < 3 || titles.size < 3) return { ok: false, error: '3つの異なるルートになっていません' };
  return { ok: true, data: out.slice(0, 3) };
}

export interface PlanCtx { today: string; deadline: string; weeklyHours: number; level: Level }
export interface AiPlan {
  milestones: { title: string; due: string | null; obstacle: string; countermeasure: string; alternative: string }[];
  tasks: { milestone: number; title: string; due: string; priority: 1 | 2 | 3; minutes: number }[];
  firstIndex: number; trimmed: number;
}
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const clampDate = (d: string, lo: string, hi: string) => (d < lo ? lo : d > hi ? hi : d);

/** 計画の検証と、現実に実行できる量への調整(固定のタスク上限は設けず、時間×挑戦レベルで決める) */
export function parsePlan(raw: unknown, c: PlanCtx): Result<AiPlan> {
  if (!isRec(raw) || !Array.isArray(raw.milestones) || !Array.isArray(raw.tasks)) return { ok: false, error: '形が違います' };
  if (!isDate(c.today) || !isDate(c.deadline) || c.deadline < c.today) return { ok: false, error: '期限が不正です' };
  if (!(c.weeklyHours > 0)) return { ok: false, error: '週の時間が不正です' };
  const ms: AiPlan['milestones'] = [];
  for (const m of raw.milestones) {
    if (!isRec(m)) continue;
    const title = one(m.title, 2, 60);
    if (!title) continue;
    ms.push({ title, due: isDate(m.due) ? clampDate(m.due, c.today, c.deadline) : null, obstacle: one(m.obstacle, 2, 120) ?? '', countermeasure: one(m.countermeasure, 2, 120) ?? '', alternative: one(m.alternative, 2, 120) ?? '' });
    if (ms.length >= 6) break;
  }
  if (ms.length < 2) return { ok: false, error: 'マイルストーンが足りません' };
  let tasks: AiPlan['tasks'] = [];
  for (const t of raw.tasks) {
    if (!isRec(t)) continue;
    const title = one(t.title, 2, 80);
    const mi = typeof t.milestone === 'number' && Number.isInteger(t.milestone) && t.milestone >= 0 && t.milestone < ms.length ? t.milestone : null;
    const minutes = typeof t.minutes === 'number' ? Math.round(t.minutes) : NaN;
    const pr = t.priority === 1 || t.priority === 2 || t.priority === 3 ? t.priority : 2;
    if (!title || mi === null || !(minutes >= 5 && minutes <= 600)) continue;
    const due = isDate(t.due) ? clampDate(t.due, c.today, c.deadline) : c.deadline;
    tasks.push({ milestone: mi, title, due, priority: pr as 1 | 2 | 3, minutes });
  }
  if (tasks.length === 0) return { ok: false, error: 'タスクがありません' };
  if (PROB.test(JSON.stringify(raw))) return { ok: false, error: '根拠のない確率の表現があります' };
  // 先頭タスク(最初の一歩): 優先度が高く期限が早いもの
  const order = (a: number, b: number) => tasks[a].priority - tasks[b].priority || (tasks[a].due < tasks[b].due ? -1 : tasks[a].due > tasks[b].due ? 1 : a - b);
  const idx = tasks.map((_, i) => i).sort(order);
  const weeks = Math.max(1, Math.ceil((Date.parse(c.deadline) - Date.parse(c.today)) / (7 * 86400000)));
  const capacity = c.weeklyHours * 60 * weeks * LEVEL_FACTOR[c.level];
  let total = tasks.reduce((s, t) => s + t.minutes, 0);
  const keep = new Set(idx);
  let trimmed = 0;
  for (const i of [...idx].reverse()) { // 優先度の低い・期限の遅いものから外す
    if (total <= capacity || keep.size <= 1) break;
    keep.delete(i); total -= tasks[i].minutes; trimmed++;
  }
  const first = idx.find(i => keep.has(i)) ?? 0;
  const kept = tasks.map((t, i) => ({ t, i })).filter(x => keep.has(x.i));
  tasks = kept.map(x => x.t);
  return { ok: true, data: { milestones: ms, tasks, firstIndex: kept.findIndex(x => x.i === first), trimmed } };
}

// ───────── Phase 5: Reflection / My Evolution ─────────
import type { Execution, InsightKind } from './journey';

/** 振り返りの追加の問い。未着手のとき理由を問い詰めない(「なぜ/どうして/理由」を含む質問は却下) */
export function parseReflectTurn(raw: unknown, execution: Execution): Result<{ intent: string; question: string; ready: boolean }> {
  const r = parseTurn(raw);
  if (!r.ok) return r;
  if (execution === 'not_started' && /なぜ|どうして|理由|原因|できなかった/.test(r.data.question)) return { ok: false, error: '未着手の理由を問い詰める質問です' };
  return r;
}

const JUDGE = /(性格|タイプ|向いていない|向いている人|才能|能力が(高|低)|怠け|だらしな|意志が弱|本当は|心の底|内心|価値観は)/;
export interface AiInsight { kind: InsightKind; text: string; evidence: { type: 'reflection' | 'task' | 'journal'; id: string }[] }
export interface Rec { id: string; type: 'reflection' | 'task' | 'journal' }

/** My Evolution の仮説。根拠(実在する行動・記録)が必須。性格・能力の断定は却下。変化が無ければ空でよい */
export function parseInsights(raw: unknown, records: Rec[]): Result<{ insights: AiInsight[]; note: string | null }> {
  if (!isRec(raw) || !Array.isArray(raw.insights)) return { ok: false, error: 'insights がありません' };
  const byId = new Map(records.map(r => [r.id, r.type]));
  const out: AiInsight[] = [];
  for (const it of raw.insights) {
    if (!isRec(it) || !['strength', 'change', 'possibility'].includes(it.kind as string)) continue;
    const text = one(it.text, 4, 120);
    if (!text || JUDGE.test(text) || PROB.test(text)) continue;
    const ev = (Array.isArray(it.evidence) ? it.evidence : [])
      .filter((e): e is Record<string, unknown> => isRec(e) && typeof e.id === 'string' && byId.has(e.id as string))
      .map(e => ({ type: byId.get(e.id as string)!, id: e.id as string }));
    const uniq = ev.filter((e, i) => ev.findIndex(x => x.id === e.id) === i);
    if (uniq.length === 0) continue; // 根拠のない仮説は出さない
    out.push({ kind: it.kind as InsightKind, text, evidence: uniq });
    if (out.length >= 5) break;
  }
  const note = one(raw.note, 2, 160);
  return { ok: true, data: { insights: out, note: out.length === 0 ? (note ?? 'まだ、変化と言える記録は見つかっていません。') : null } };
}

// ───────── Phase 3: 別の見方を見る ─────────
import { parsePerspectives as parseExplorePerspectives } from '@/lib/explore/schema';
import type { Viewpoint } from './journey';

/** 3〜4件の並列な見方(内面だけに偏らない)。「どれでもない/わからない/自分で書く」は画面側で必ず足す */
export function parseJourneyPerspectives(raw: unknown): Result<{ viewpoint: Viewpoint; label: string }[]> {
  const r = parseExplorePerspectives(raw);
  if (!r.ok) return { ok: false, error: r.reason };
  const out = r.data.slice(0, 4);
  if (new Set(out.map(o => o.viewpoint)).size < 3) return { ok: false, error: '観点が偏っています' };
  if (!out.some(o => o.viewpoint === 'situation' || o.viewpoint === 'environment' || o.viewpoint === 'relationship')) return { ok: false, error: '状況・環境・人間関係の観点がありません' };
  if (out.some(o => JUDGE.test(o.label))) return { ok: false, error: '断定的な表現があります' };
  return { ok: true, data: out };
}
