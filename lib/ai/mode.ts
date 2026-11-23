// サーバー専用: アプリ内AI(OpenAI)を「実API」で動かすか「モック」で動かすかを決める。
// 課金事故を避けるため、少しでも条件が欠けていればモックに倒す。
//
//   LUNARIA_AI_MODE=mock    … 常にモック(キーがあっても呼ばない)
//   LUNARIA_AI_MODE=openai  … キーがあれば実API。キーが無ければモック
//   (未設定)                … キーがあれば実API(従来どおり)。無ければモック
//   MVP_MOCK=1 / EXPLORE_MOCK=1 … 開発・テスト用の強制モック(最優先)
//   VERCEL_ENV=preview      … Vercel のプレビューは常にモック(費用を出さない。プレビューで実AIは使わない)

export type AiMode = 'openai' | 'mock';
export type AiModeReason = 'forced_mock' | 'no_key' | 'configured';

export interface AiModeInfo { mode: AiMode; reason: AiModeReason }

type Env = Record<string, string | undefined>;

export function resolveAiMode(env: Env = process.env): AiModeInfo {
  const forced = env.MVP_MOCK === '1' || env.EXPLORE_MOCK === '1' || (env.LUNARIA_AI_MODE ?? '').toLowerCase() === 'mock' || env.VERCEL_ENV === 'preview';
  if (forced) return { mode: 'mock', reason: 'forced_mock' };
  if (!(env.OPENAI_API_KEY ?? '').trim()) return { mode: 'mock', reason: 'no_key' };
  return { mode: 'openai', reason: 'configured' };
}

export const isMockMode = (env: Env = process.env) => resolveAiMode(env).mode === 'mock';

/** 画面に出す説明(モック応答は実際のAIの洞察ではないことを明示する) */
export const MOCK_NOTICE = 'モック応答です(実際のAIではありません)';
