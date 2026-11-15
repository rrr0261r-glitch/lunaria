// サーバー専用: OpenAI 呼び出し + 検証 + 使用量ログ。キーはサーバー環境変数のみ。
import { createClient } from '@supabase/supabase-js';
import { extractJson } from './json';
import { aiModel, generateText, AiError } from '@/lib/ai/openai';
import type { Result } from './types';


export interface CallOptions<T> {
  action: string;
  prompt: string;
  /** 構造化データとして検証する。失敗したら ok:false を返す */
  parse: (raw: unknown) => Result<T>;
  maxTokens?: number;
  /** ユーザーの JWT(あれば ai_usage に本人名義で記録する) */
  accessToken?: string | null;
}

async function logUsage(
  accessToken: string | null | undefined,
  row: { action: string; input_tokens?: number; output_tokens?: number; ok: boolean; error_kind?: string },
) {
  // 観測は best-effort。失敗しても本処理は止めない。
  console.info('[ai_usage]', JSON.stringify({ ...row, model: aiModel() }));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!accessToken || !url || !key) return;
  try {
    const sb = createClient(url, key, { global: { headers: { Authorization: `Bearer ${accessToken}` } } });
    await sb.from('ai_usage').insert({ ...row, model: aiModel() });
  } catch { /* 無視 */ }
}

export async function callAiJson<T>(o: CallOptions<T>): Promise<Result<T>> {
  try {
    const { text, usage } = await generateText({ prompt: o.prompt, maxTokens: o.maxTokens ?? 1024 });
    const json = extractJson(text);
    if (json === null) {
      await logUsage(o.accessToken, { action: o.action, ...usage, ok: false, error_kind: 'bad_json' });
      return { ok: false, error: 'bad_json' };
    }
    const parsed = o.parse(json);
    await logUsage(o.accessToken, { action: o.action, ...usage, ok: parsed.ok, error_kind: parsed.ok ? undefined : 'invalid' });
    return parsed.ok ? parsed : { ok: false, error: `invalid: ${parsed.error}` };
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : 'api_error';
    if (kind !== 'ai_unavailable') await logUsage(o.accessToken, { action: o.action, ok: false, error_kind: kind });
    return { ok: false, error: kind };
  }
}
