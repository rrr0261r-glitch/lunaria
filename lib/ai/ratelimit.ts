// サーバー専用: 実API(有料)を使うときの、ユーザー単位の回数制限。
//
// 2段構え
//  1) サーバーのメモリ(同じインスタンスへの連続した呼び出しをすぐ止める。分・時間・日)
//  2) ai_usage テーブル(本人のトークン + RLS で、自分の直近の呼び出し回数を数える)
//     → サーバーレスで複数インスタンスに分かれても、時間・日の上限は守られる
// DB が数えられないときは 1) だけで判定する(記録できない障害で全員が使えなくなるのを避ける)。
// 上限は環境変数で変えられる: AI_LIMIT_PER_MINUTE / AI_LIMIT_PER_HOUR / AI_LIMIT_PER_DAY

import { createClient } from '@supabase/supabase-js';

export interface Limits { minute: number; hour: number; day: number }
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; };
export const limits = (env: Record<string, string | undefined> = process.env): Limits => ({
  minute: num(env.AI_LIMIT_PER_MINUTE, 6), hour: num(env.AI_LIMIT_PER_HOUR, 40), day: num(env.AI_LIMIT_PER_DAY, 150),
});

export type LimitResult = { ok: true } | { ok: false; window: 'minute' | 'hour' | 'day'; retryAfter: number };

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const mem = new Map<string, number[]>();
export function __resetRateLimitForTest() { mem.clear(); }

/** 本人の直近の呼び出し回数(DB)。数えられなければ null */
export type CountFn = (userId: string, token: string, sinceIso: string) => Promise<number | null>;

export const countFromDb: CountFn = async (userId, token, sinceIso) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
    const { count, error } = await sb.from('ai_usage').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', sinceIso);
    return error || typeof count !== 'number' ? null : count;
  } catch { return null; }
};

/** 上限内なら、この呼び出しを数えて ok を返す */
export async function checkRateLimit(userId: string, token: string, o: { now?: number; count?: CountFn; env?: Record<string, string | undefined> } = {}): Promise<LimitResult> {
  const now = o.now ?? Date.now();
  const L = limits(o.env);
  const list = (mem.get(userId) ?? []).filter(x => x > now - DAY);
  const inMin = list.filter(x => x > now - MIN).length;
  const inHour = list.filter(x => x > now - HOUR).length;
  const retry = (win: number) => Math.max(1, Math.ceil(((list.find(x => x > now - win) ?? now) + win - now) / 1000));
  if (inMin >= L.minute) return { ok: false, window: 'minute', retryAfter: retry(MIN) };
  if (inHour >= L.hour) return { ok: false, window: 'hour', retryAfter: retry(HOUR) };
  if (list.length >= L.day) return { ok: false, window: 'day', retryAfter: retry(DAY) };
  const count = o.count ?? countFromDb;
  const [dbHour, dbDay] = await Promise.all([count(userId, token, new Date(now - HOUR).toISOString()), count(userId, token, new Date(now - DAY).toISOString())]);
  if (dbHour !== null && dbHour >= L.hour) return { ok: false, window: 'hour', retryAfter: 600 };
  if (dbDay !== null && dbDay >= L.day) return { ok: false, window: 'day', retryAfter: 3600 };
  list.push(now);
  mem.set(userId, list);
  return { ok: true };
}
