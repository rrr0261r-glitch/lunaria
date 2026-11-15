'use client';
import { getOrCreateSession } from '@/lib/auth';

/** モック応答を受け取ったことを画面に知らせるイベント名(「実際のAIではありません」と表示するため) */
export const AI_MOCK_EVENT = 'lunaria:ai-mock';
/** AI の回数制限に達したことを画面に知らせるイベント名 */
export const AI_LIMIT_EVENT = 'lunaria:ai-limit';

/** AI ルートに付ける認証ヘッダー。実APIを使うときサーバーが本人確認する(未ログインなら匿名ログイン) */
export async function authHeader(): Promise<Record<string, string>> {
  try {
    const session = await getOrCreateSession();
    return session ? { Authorization: `Bearer ${session.access_token}` } : {};
  } catch { return {}; }
}

/** サーバーの AI ルートを呼ぶ。失敗したら null(呼び出し側が入力を保ったまま案内する) */
export async function ai<T>(action: string, context: unknown): Promise<T | null> {
  return (await aiMeta<T>(action, context))?.data ?? null;
}

/** ai() と同じ。応答がモック(実際のAIではない)だったかも返す */
export async function aiMeta<T>(action: string, context: unknown): Promise<{ data: T; mock: boolean } | null> {
  try {
    const res = await fetch('/api/mvp/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ action, context }),
    });
    if (res.status === 429 && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(AI_LIMIT_EVENT));
    if (!res.ok) return null;
    const body = (await res.json()) as { data: T; mock?: boolean };
    if (body.mock && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(AI_MOCK_EVENT));
    return { data: body.data, mock: !!body.mock };
  } catch { return null; }
}

export const todayStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
