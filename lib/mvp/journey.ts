// Phase 2: Explore → Discovery → Future の下書きデータ(端末に常に保存。確定データはSupabaseへ同期)
import { isUsableAsFact, type SourceType } from './types';

export type Stage = 'explore' | 'discovery' | 'future' | 'strategy' | 'plan' | 'compass' | 'reflect' | 'evolution';
export type Execution = 'done' | 'partial' | 'not_started' | 'other_action';
export const EXEC_LABELS: Record<Execution, string> = { done: '完了', partial: '一部実行', not_started: '未着手', other_action: '別の行動を実行' };
export type InsightKind = 'strength' | 'change' | 'possibility';
export const INSIGHT_LABELS: Record<InsightKind, string> = { strength: '強みの仮説', change: '変化の仮説', possibility: '可能性の仮説' };
export type TaskState = 'todo' | 'doing' | 'done';
export const TASK_STATE_LABELS: Record<TaskState, string> = { todo: '未着手', doing: '進行中', done: '完了' };
export type Level = 'own_pace' | 'steady' | 'serious';
export const LEVEL_LABELS: Record<Level, string> = { own_pace: '自分のペースで', steady: '着実に進みたい', serious: '本格的に挑戦したい' };
export const LEVEL_FACTOR: Record<Level, number> = { own_pace: 0.5, steady: 0.7, serious: 0.9 };
/**
 * Discovery の5分類(正式名称: 願い / 制約 / 詰み / 天秤 / 空白)。
 * 内部 ID は過去の記録・DB と互換のまま: hesitation=詰み, unconfirmed=空白, tradeoff=天秤(Phase 5 で追加)。
 * possibility(旧「可能性の仮説」)は過去の記録にだけ残る旧 ID。表示上は「空白」にまとめる(保存値は変えない)。
 */
export type DKind = 'wish' | 'constraint' | 'hesitation' | 'tradeoff' | 'unconfirmed' | 'possibility';
export type DStatus = 'draft' | 'confirmed' | 'held' | 'deleted';

export const DKIND_LABELS: Record<DKind, string> = {
  wish: '願い', constraint: '制約', hesitation: '詰み', tradeoff: '天秤', unconfirmed: '空白', possibility: '空白',
};
/** 画面に並べる5分類(この順) */
export const DKINDS: DKind[] = ['wish', 'constraint', 'hesitation', 'tradeoff', 'unconfirmed'];
export const DKIND_HINTS: Record<DKind, string> = {
  wish: 'こうしたい・こうありたいこと', constraint: '動かしにくい条件', hesitation: '動けなくなっているところ',
  tradeoff: '比べて揺れているもの', unconfirmed: 'まだわからないこと・決まっていないこと', possibility: 'まだわからないこと・決まっていないこと',
};
/** 旧 ID を表示上の分類にまとめる(保存値は変えない) */
export const displayKind = (k: DKind): DKind => (k === 'possibility' ? 'unconfirmed' : k);
/** AI や古いデータから来た kind を受け付けるか(旧 ID も読める) */
export const isDKind = (k: unknown): k is DKind => typeof k === 'string' && k in DKIND_LABELS;
export const THEMES = ['仕事・キャリア', '新しい挑戦', '暮らし・生き方'] as const;

export interface Msg { id: string; role: 'user' | 'ai'; content: string; intent?: string; at: string }
export interface DItem {
  id: string; kind: DKind; text: string;
  origin: 'statement' | 'summary' | 'ai_hypothesis';
  source: Extract<SourceType, 'user_statement' | 'ai_summary' | 'ai_hypothesis'>;
  quote: string | null; messageId: string | null; status: DStatus; edited: boolean;
}
export interface FutureTurn { id: string; intent: string; question: string; answer: string | null }
export interface Route {
  id: string; title: string; policy: string; milestones: string[]; period: string; burden: string;
  obstacles: string[]; countermeasures: string[]; alternatives: string[];
  /** 未確認の外部情報(制度・費用・相場など)。事実として扱わない */
  unverified: string[];
  source: 'ai' | 'user_edited' | 'user_created'; archived: boolean;
}
export interface PMilestone { id: string; title: string; due: string | null; obstacle: string; countermeasure: string; alternative: string }
export interface PTask { id: string; milestoneId: string; title: string; due: string | null; priority: 1 | 2 | 3; minutes: number; source: 'ai' | 'user'; state?: TaskState; doneAt?: string | null }
export interface PlanBody { goal: string; deadline: string; level: Level | null; weeklyHours: number | null; milestones: PMilestone[]; tasks: PTask[]; firstTaskId: string | null }
export interface Revision { id: string; at: string; reason: string; snapshot: PlanBody }
export interface Reflection {
  id: string; taskId: string; execution: Execution; did: string; result: string; feeling: string; discovery: string;
  at: string; followups: FutureTurn[];
}
/** 根拠の参照先。journal は Journal(今日・暦)の記録 = 共通の履歴 */
export type EvidenceType = 'reflection' | 'task' | 'journal';
export interface EvidenceRef { type: EvidenceType; id: string }

/** 「別の見方を見る」の観点 */
export type Viewpoint = 'self' | 'situation' | 'environment' | 'values' | 'relationship' | 'body';
export const VIEWPOINT_LABELS: Record<Viewpoint, string> = {
  self: '自分の内面', situation: '状況', environment: '環境', values: '価値観', relationship: '人間関係', body: 'からだ',
};
/** 別の見方の記録。AIが出した選択肢と、本人が選んだ/書いた/選ばなかった、を区別して残す */
export interface PerspectiveLog {
  id: string; at: string; stage: Stage; target: string; targetId: string | null;
  options: { viewpoint: Viewpoint; label: string }[];
  selected: string[]; own: string; noneFit: boolean; notSure: boolean;
}
export interface Insight {
  id: string; kind: InsightKind; text: string; evidence: EvidenceRef[]; status: DStatus; edited: boolean;
  source: 'ai_hypothesis' | 'user_statement'; wasConfirmed: boolean;
}
export interface Draft {
  id: string; createdAt: string; updatedAt: string; stage: Stage;
  theme: string | null; messages: Msg[]; ready: boolean;
  discovery: DItem[]; discoveryGenerated: boolean;
  future: { text: string; turns: FutureTurn[]; status: 'draft' | 'confirmed' };
  strategy: { routes: Route[]; selectedId: string | null; reason: string; generated: boolean };
  compass: { nextReflectionOn: string | null; reflectionEdited: boolean; observationDays: number };
  reflections: Reflection[];
  insights: Insight[];
  evolution: { generated: boolean; note: string | null };
  choices: { id: string; at: string; choice: 'continue' | 'adjust' | 'review_goal' }[];
  /** 目標の意味から見直したときの、見直し前の状態(過去は消さず残す) */
  history: { id: string; at: string; kind: 'goal_review'; snapshot: { futureText: string; plan: PlanBody; routeId: string | null } }[];
  plan: PlanBody & { status: 'draft' | 'confirmed'; firstConfirmedAt: string | null; generated: boolean; revisions: Revision[]; trimmed: number };
  perspectives: PerspectiveLog[];
  /** いったん休んでいる(再開すればそのまま続きから) */
  pausedAt: string | null;
  /** 決めずに終えた/終えた日時。終えても記録は消さず保管する */
  endedAt: string | null; endReason: 'undecided' | null;
  /** 一度でも案内(Explore→Discovery)を通ったか。以後は自由移動を前面に出す */
  guided: boolean;
  /** モック応答(実際のAIではない)を一度でも受け取ったか */
  mockUsed: boolean;
}

export const uid = (p: string) =>
  `${p}_${Date.now().toString(36)}_${(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36)).slice(0, 8)}`;

export function newDraft(): Draft {
  const at = new Date().toISOString();
  return { id: uid('j'), createdAt: at, updatedAt: at, stage: 'explore', theme: null, messages: [], ready: false,
    discovery: [], discoveryGenerated: false, future: { text: '', turns: [], status: 'draft' },
    strategy: { routes: [], selectedId: null, reason: '', generated: false },
    compass: { nextReflectionOn: null, reflectionEdited: false, observationDays: 14 },
    reflections: [], insights: [], evolution: { generated: false, note: null }, choices: [], history: [],
    perspectives: [], pausedAt: null, endedAt: null, endReason: null, guided: false, mockUsed: false,
    plan: { goal: '', deadline: '', level: null, weeklyHours: null, milestones: [], tasks: [], firstTaskId: null, status: 'draft', firstConfirmedAt: null, generated: false, revisions: [], trimmed: 0 } };
}

/** 古い下書き(Phase 2まで)を読んでも壊れないよう、足りない項目を補う */
export function normalizeDraft(raw: Draft): Draft {
  const base = newDraft();
  return { ...base, ...raw, future: { ...base.future, ...raw.future }, strategy: { ...base.strategy, ...(raw.strategy ?? {}) }, plan: { ...base.plan, ...(raw.plan ?? {}) }, compass: { ...base.compass, ...(raw.compass ?? {}) }, evolution: { ...base.evolution, ...(raw.evolution ?? {}) } };
}

export const userTexts = (d: Draft) => d.messages.filter(m => m.role === 'user').map(m => m.content);

/** 後続のAI処理に渡してよいのは「本人が確定した」項目だけ */
export function confirmedFacts(d: Draft): DItem[] {
  return d.discovery.filter(i => isUsableAsFact({ status: i.status, source_type: i.source }));
}

const REFLECTION_DAYS: Record<Level, number> = { own_pace: 14, steady: 7, serious: 5 };

/** 振り返り日の提案(ルールベース。本人がいつでも変更できる)。
 *  挑戦レベルごとの間隔を基本に、最初の一歩の期限が早ければその翌日、期限(deadline)を超えない。 */
export function suggestReflectionDate(level: Level, today: string, deadline: string | null, firstTaskDue: string | null): string {
  const add = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
  let date = add(today, REFLECTION_DAYS[level]);
  if (firstTaskDue && firstTaskDue >= today) {
    const afterFirst = add(firstTaskDue, 1);
    if (afterFirst < date) date = afterFirst;
  }
  if (deadline && deadline >= today && date > deadline) date = deadline;
  return date;
}

/** 本人が確定した自己認識(承認済みのものだけ) */
export const confirmedInsights = (d: Draft): Insight[] => d.insights.filter(i => i.status === 'confirmed');

export const STAGES: [Stage, string][] = [['explore', 'Explore'], ['discovery', 'Discovery'], ['future', 'Future'], ['strategy', 'Strategy'], ['plan', 'Plan'], ['compass', 'Compass'], ['reflect', 'Reflect'], ['evolution', 'Evolution']];

/** 各画面を開くのに足りないもの。null なら開ける。
 *  自由に移動できるが、前提が無い画面では「何があれば使えるか」と戻り先を案内する(エラーにしない)。 */
export function stagePrereq(d: Draft, st: Stage): { need: string; goto: Stage } | null {
  switch (st) {
    case 'strategy': return d.future.text.trim() ? null : { need: '望む未来(Future)を書くと、実現ルートを比べられます。', goto: 'future' };
    case 'plan': return d.strategy.selectedId ? null : { need: 'ルート(Strategy)を1つ選ぶと、行動計画を作れます。', goto: 'strategy' };
    case 'compass': return d.plan.status === 'confirmed' ? null : { need: '行動計画(Plan)を確定すると、ここに今の優先事項が並びます。', goto: 'plan' };
    case 'reflect': return d.plan.tasks.length > 0 ? null : { need: '振り返る行動(Plan のタスク)がまだありません。Journal・Journey の記録全体からの振り返りは、下の「記録全体から振り返る」からいつでもできます。', goto: 'plan' };
    default: return null;
  }
}

/** 初回の案内: Explore → Discovery のあと、次に役立ちそうな画面を「提案」する(強制しない) */
export function suggestNext(d: Draft): Stage[] {
  if (d.stage === 'explore') return d.messages.some(m => m.role === 'user') ? ['discovery'] : [];
  if (d.stage === 'discovery') return d.future.text.trim() ? ['strategy', 'reflect'] : ['future', 'evolution'];
  return [];
}

/** 何か書かれているか(空の下書きを保管庫に積まない) */
export const hasContent = (d: Draft) => d.messages.length > 0 || d.discovery.length > 0 || !!d.future.text.trim() || d.reflections.length > 0;
