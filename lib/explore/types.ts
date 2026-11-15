// ══════════════════════════════════════════════════════
// 探索 v0 — データ構造
//
// 方針
//  ・本人の入力(author: 'user')と AI の生成(author: 'ai')を、必ず区別して持つ
//  ・すべて JSON にできる素のデータだけ(後で Supabase に移しやすい)
//  ・schemaVersion を持たせて、将来の移行に備える
// ══════════════════════════════════════════════════════

export const EXPLORE_SCHEMA_VERSION = 1 as const;

export type Stage = 'entry' | 'organize' | 'question' | 'perspectives' | 'summary';

export const STAGES: Stage[] = ['entry', 'organize', 'question', 'perspectives', 'summary'];

/** 気持ちの点置き(0〜10)。置かなかった項目は null。 */
export interface MoodPoints {
  moyamoya: number | null; // モヤモヤ
  wakuwaku: number | null; // ワクワク
  fuan: number | null; // 不安
  ikeru: number | null; // いける気がする
}

export type Author = 'user' | 'ai';

// ───────── ② 整理 ─────────

export type OrganizeKind = 'wish' | 'constraint' | 'stuck' | 'tradeoff' | 'gap';

export const ORGANIZE_KINDS: OrganizeKind[] = ['wish', 'constraint', 'stuck', 'tradeoff', 'gap'];

export const ORGANIZE_LABELS: Record<OrganizeKind, string> = {
  wish: '願い',
  constraint: '制約',
  stuck: '行き詰まり',
  tradeoff: '天秤',
  gap: '空白・未確認',
};

export interface OrganizeItem {
  id: string;
  kind: OrganizeKind;
  text: string;
  /**
   * 'user_quote'   … 本人の言葉(quote に原文の一部を持つ)
   * 'ai_inference' … AI の推測
   * 'user_added'   … 本人が自分で足した
   */
  source: 'user_quote' | 'ai_inference' | 'user_added';
  /** source が user_quote のとき、本人の原文からの抜き出し */
  quote: string | null;
  /** 本人が書き換えた場合 true(元の文は originalText に残す) */
  edited: boolean;
  originalText: string | null;
  /** 本人が「合っている」と確認した */
  confirmed: boolean;
  /** 本人が消した(ログのため、データ自体は残す) */
  deleted: boolean;
}

// ───────── ③ 問い ─────────

export interface QuestionTurn {
  id: string;
  /** 'ai' が出した「なぜ聞くか」 */
  intent: string;
  /** 'ai' が出した問い */
  question: string;
  askedAt: string;
  /** 本人の回答(author: user)。まだなら null */
  answer: string | null;
  answeredAt: string | null;
  skipped: boolean;
}

// ───────── ④ 別の見方 ─────────

export type ViewpointKind =
  | 'self' // 自分の内面
  | 'situation' // 状況・出来事
  | 'environment' // 環境・組織
  | 'values' // 価値観・願い
  | 'relationship' // 人間関係
  | 'body'; // からだ・体調

export const VIEWPOINT_LABELS: Record<ViewpointKind, string> = {
  self: '自分の内面',
  situation: '状況',
  environment: '環境',
  values: '価値観',
  relationship: '人間関係',
  body: 'からだ',
};

export interface PerspectiveOption {
  id: string;
  viewpoint: ViewpointKind;
  label: string;
}

export interface PerspectiveRound {
  id: string;
  /** どの問いについての別の見方か(問いが無いとき null) */
  questionId: string | null;
  /** 'ai' が提示したもの(表示した順のまま保存) */
  offered: PerspectiveOption[];
  offeredAt: string;
  /** 'user' が選んだもの(offered の id) */
  selectedIds: string[];
  /** 'user' が自分で足した言葉 */
  userAdded: { id: string; text: string }[];
  /** 「どれも違う」 */
  noneFit: boolean;
  /** 「まだ分からない」 */
  notSure: boolean;
  decidedAt: string | null;
}

// ───────── ⑤ 今日の整理 ─────────

export interface Finding {
  id: string;
  /** 'ai' の仮説 */
  text: string;
  quote: string | null;
  /** 'proposed' = まだ本人が確認していない / 'confirmed' = 本人が「そう思う」 / 'rejected' = 本人が「違う」 */
  status: 'proposed' | 'confirmed' | 'rejected';
}

export interface Unresolved {
  id: string;
  text: string;
  source: 'ai' | 'user';
  deleted: boolean;
}

export interface SummaryState {
  generatedAt: string | null;
  findings: Finding[];
  unresolved: Unresolved[];
  /** AI の生成に失敗したとき true */
  aiFailed: boolean;
}

// ───────── 検証ログ ─────────

export type LogType =
  | 'session_start'
  | 'mood_before'
  | 'first_text'
  | 'ai_organize'
  | 'organize_edit'
  | 'organize_add'
  | 'organize_delete'
  | 'organize_confirm'
  | 'ai_question'
  | 'user_answer'
  | 'user_skip_question'
  | 'ai_perspectives'
  | 'user_perspective_decision'
  | 'ai_summary'
  | 'finding_decision'
  | 'unresolved_edit'
  | 'mood_after'
  | 'ai_error'
  | 'session_complete';

export interface LogEvent {
  at: string;
  type: LogType;
  actor: Author | 'system';
  /** イベントごとの中身(JSON にできるもの) */
  data: Record<string, unknown>;
}

// ───────── セッション ─────────

export interface ExploreSession {
  schemaVersion: typeof EXPLORE_SCHEMA_VERSION;
  id: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  stage: Stage;
  /** 本人の最初の自由記述(author: user) */
  firstText: string;
  moodBefore: MoodPoints | null;
  moodAfter: MoodPoints | null;
  organize: OrganizeItem[];
  /** AI の整理を一度でも受け取ったか(失敗時に手動で進めた場合は false) */
  organizeFromAi: boolean;
  questions: QuestionTurn[];
  perspectives: PerspectiveRound[];
  summary: SummaryState | null;
  log: LogEvent[];
}

export const EMPTY_MOOD: MoodPoints = {
  moyamoya: null,
  wakuwaku: null,
  fuan: null,
  ikeru: null,
};

export const MOOD_LABELS: { key: keyof MoodPoints; label: string }[] = [
  { key: 'moyamoya', label: 'モヤモヤ' },
  { key: 'wakuwaku', label: 'ワクワク' },
  { key: 'fuan', label: '不安' },
  { key: 'ikeru', label: 'いける気がする' },
];
