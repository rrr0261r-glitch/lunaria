// サーバー専用: 実API(有料)を呼ぶ前に、呼び出し元が LUNARIA のログイン済み(匿名含む)ユーザーかを確かめる。
// モックのときは費用が発生しないので確認しない。
import { createClient } from '@supabase/supabase-js';

export type GuardResult = { ok: true; userId: string; token: string } | { ok: false; status: 401 | 503 };

export function bearer(h: string | null): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(h ?? '');
  return m ? m[1].trim() || null : null;
}

/** Supabase にトークンを確認してもらう(署名・期限切れの検証は Supabase 側) */
let testVerify: ((token: string) => GuardResult) | null = null;
/** テスト用: トークンの確認を差し替える(本物の Supabase に問い合わせない) */
export function __setVerifyForTest(f: ((token: string) => GuardResult) | null) { testVerify = f; }

export async function requireUser(authorization: string | null): Promise<GuardResult> {
  const token = bearer(authorization);
  if (!token) return { ok: false, status: 401 };
  if (testVerify) return testVerify(token);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { ok: false, status: 503 };
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user) return { ok: false, status: 401 };
    return { ok: true, userId: data.user.id, token };
  } catch {
    return { ok: false, status: 503 };
  }
}
