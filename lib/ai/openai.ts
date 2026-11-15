// サーバー専用: アプリ内AI(OpenAI)の共通呼び出し。
// キー・モデル・タイムアウト・エラー分類はここだけに持つ。各 route はこの関数を呼ぶ。
// OPENAI_API_KEY は NEXT_PUBLIC_ を付けない(ブラウザに出さない)。
import OpenAI from 'openai';
import { resolveAiMode } from './mode';

/** モデル名は環境変数で切り替える(未設定時の既定。公式の最新名を確認して変更すること) */
export const DEFAULT_MODEL = 'gpt-5.6-terra';
export const aiModel = () => process.env.OPENAI_MODEL || DEFAULT_MODEL;
/** 実APIを呼んでよい状態か(モード判定は lib/ai/mode.ts に一元化) */
export const aiAvailable = () => resolveAiMode().mode === 'openai';

export type AiErrorKind = 'ai_unavailable' | 'timeout' | 'refusal' | 'empty' | 'api_error';

export class AiError extends Error {
  constructor(public kind: AiErrorKind) {
    super(kind);
  }
}

export interface GenerateOptions {
  prompt: string;
  system?: string;
  maxTokens: number;
  timeoutMs?: number;
}

export interface GenerateResult {
  text: string;
  usage: { input_tokens: number; output_tokens: number };
  model: string;
}

/** テストで SDK クライアントを差し替えるための口 */
type ClientLike = Pick<OpenAI, 'responses'>;
let override: ClientLike | null = null;
export function __setClientForTest(c: ClientLike | null) {
  override = c;
}

/** 1回の呼び出しの上限時間(ms)。AI_TIMEOUT_MS で変えられる */
export const aiTimeoutMs = () => { const n = Number(process.env.AI_TIMEOUT_MS); return Number.isFinite(n) && n > 0 ? n : 45_000; };

export async function generateText(o: GenerateOptions): Promise<GenerateResult> {
  if (!override && !aiAvailable()) throw new AiError('ai_unavailable');
  const model = aiModel();
  const timeoutMs = o.timeoutMs ?? aiTimeoutMs();
  const client: ClientLike =
    override ?? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: timeoutMs, maxRetries: 1 });
  const effort = process.env.OPENAI_REASONING_EFFORT as 'minimal' | 'low' | 'medium' | 'high' | undefined;
  try {
    // SDK のタイムアウトに加えて、全体の上限時間でも打ち切る(応答が届かないまま待ち続けない)
    let timer: ReturnType<typeof setTimeout> | undefined;
    const res = await Promise.race([client.responses.create({
      model,
      instructions: o.system,
      input: o.prompt,
      max_output_tokens: o.maxTokens,
      store: false, // OpenAI側にアプリケーション状態を残さない
      ...(effort ? { reasoning: { effort } } : {}),
    }), new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new AiError('timeout')), timeoutMs); })]).finally(() => clearTimeout(timer));
    const refused = res.output?.some(
      it => it.type === 'message' && it.content.some(c => c.type === 'refusal'),
    );
    if (refused) throw new AiError('refusal');
    const text = res.output_text ?? '';
    if (!text.trim()) throw new AiError('empty');
    return {
      text,
      usage: { input_tokens: res.usage?.input_tokens ?? 0, output_tokens: res.usage?.output_tokens ?? 0 },
      model,
    };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError(e instanceof OpenAI.APIConnectionTimeoutError ? 'timeout' : 'api_error');
  }
}

export { extractJson } from '@/lib/mvp/json';
