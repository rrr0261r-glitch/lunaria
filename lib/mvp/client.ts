'use client';
import { supabase } from '@/lib/supabase';

/** サーバーの AI ルートを呼ぶ。失敗したら null(呼び出し側が入力を保ったまま案内する) */
export async function ai<T>(action: string, context: unknown): Promise<T | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/mvp/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ action, context }),
    });
    if (!res.ok) return null;
    return ((await res.json()) as { data: T }).data;
  } catch { return null; }
}

export const todayStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
