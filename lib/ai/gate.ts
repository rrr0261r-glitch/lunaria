// サーバー専用: AI ルートの共通の入口。すべての AI ルートはここを通す。
//  1) 入力サイズ(本文のバイト数)を確かめる → 413
//  2) JSON として読む → 400
//  3) モックなら費用ゼロなのでそのまま通す(回数制限・ログインは不要)
//  4) 実API なら: ログイン済みユーザーか(Supabase でトークン確認)→ 401 / 503
//  5) ユーザー単位の回数制限 → 429(Retry-After 付き)
import { NextResponse } from 'next/server';
import { isMockMode } from './mode';
import { requireUser } from './guard';
import { checkRateLimit, type CountFn } from './ratelimit';

export const MAX_BODY_BYTES = 100_000;

export type Gate =
  | { ok: true; mocked: boolean; userId: string | null; token: string | null; body: unknown }
  | { ok: false; res: NextResponse };

const fail = (status: number, error: string, headers?: Record<string, string>): Gate => ({ ok: false, res: NextResponse.json({ error }, { status, headers }) });

let countOverride: CountFn | undefined;
/** テスト用: 回数の数え方(DB)を差し替える */
export function __setCountForTest(c: CountFn | undefined) { countOverride = c; }

/** 本文を、サイズを確かめてから JSON として読む */
export async function readJsonBody(req: Request, max = MAX_BODY_BYTES): Promise<{ ok: true; body: unknown } | { ok: false; res: NextResponse }> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > max) return fail(413, 'too_large') as { ok: false; res: NextResponse };
  let text: string;
  try { text = await req.text(); } catch { return fail(400, 'bad_request') as { ok: false; res: NextResponse }; }
  if (new TextEncoder().encode(text).length > max) return fail(413, 'too_large') as { ok: false; res: NextResponse };
  try { const body = JSON.parse(text); if (body && typeof body === 'object') return { ok: true, body }; } catch { /* 下へ */ }
  return fail(400, 'bad_request') as { ok: false; res: NextResponse };
}

/** モックならそのまま。実API ならログイン確認と回数制限(入力の検証が済んでから呼ぶ) */
export async function authorizeAi(req: Request): Promise<{ ok: true; mocked: boolean; userId: string | null; token: string | null } | { ok: false; res: NextResponse }> {
  if (isMockMode()) return { ok: true, mocked: true, userId: null, token: null };
  const g = await requireUser(req.headers.get('authorization'));
  if (!g.ok) return fail(g.status, g.status === 401 ? 'unauthorized' : 'auth_unavailable') as { ok: false; res: NextResponse };
  const lim = await checkRateLimit(g.userId, g.token, { count: countOverride });
  if (!lim.ok) return fail(429, 'rate_limited', { 'Retry-After': String(lim.retryAfter) }) as { ok: false; res: NextResponse };
  return { ok: true, mocked: false, userId: g.userId, token: g.token };
}

/** 本文の読み込み + 認可をまとめて行う(検証の少ないルート向け) */
export async function aiGate(req: Request, o: { maxBytes?: number; readBody?: boolean } = {}): Promise<Gate> {
  let body: unknown = null;
  if (o.readBody !== false) {
    const b = await readJsonBody(req, o.maxBytes);
    if (!b.ok) return b;
    body = b.body;
  }
  const a = await authorizeAi(req);
  return a.ok ? { ...a, body } : a;
}

/** ログに出してよい形に(本文・プロンプト・個人の記録は出さない) */
export function safeErrorKind(e: unknown): string {
  if (e && typeof e === 'object' && 'kind' in e && typeof (e as { kind: unknown }).kind === 'string') return (e as { kind: string }).kind;
  if (e instanceof SyntaxError) return 'bad_json';
  return e instanceof Error ? e.name : 'unknown';
}
