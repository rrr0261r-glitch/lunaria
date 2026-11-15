import { generateText, extractJson } from '@/lib/ai/openai';
import { isMockMode } from '@/lib/ai/mode';
import { requireUser } from '@/lib/ai/guard';
import { NextRequest, NextResponse } from 'next/server';
import { buildPrompt, type ExploreAction, type ExploreContext } from '@/lib/explore/prompts';
import { parseOrganize, parsePerspectives, parseQuestion, parseSummary } from '@/lib/explore/schema';

// APIキーはサーバー側(環境変数)だけで使う。クライアントには出さない。
const ACTIONS: ExploreAction[] = ['organize', 'question', 'perspectives', 'summary'];
const MAX_TEXT = 4000;

function isContext(x: unknown): x is ExploreContext {
  if (!x || typeof x !== 'object') return false;
  const c = x as Record<string, unknown>;
  return (
    typeof c.firstText === 'string' &&
    Array.isArray(c.organize) &&
    Array.isArray(c.turns) &&
    Array.isArray(c.selections)
  );
}

function corpus(c: ExploreContext): string {
  return [c.firstText, ...c.turns.map(t => t.answer), ...c.selections.flatMap(s => s.added)].join('\n');
}

function mock(action: ExploreAction, c: ExploreContext): unknown {
  const first = c.firstText.slice(0, 20);
  switch (action) {
    case 'organize':
      return {
        items: [
          { kind: 'wish', text: first, basis: 'quoted', quote: first },
          { kind: 'constraint', text: '時間や余力に限りがあるのかもしれない', basis: 'inferred' },
          { kind: 'gap', text: 'まだ語られていないことがありそう', basis: 'inferred' },
        ],
      };
    case 'question':
      return {
        intent: 'いまの気持ちの中心がどこにあるのかを、あなたの言葉で確かめたいので',
        question: `「${first}」について、いちばん引っかかっているのはどんなところですか？`,
      };
    case 'perspectives':
      return {
        options: [
          { viewpoint: 'situation', label: '今の状況が影響している' },
          { viewpoint: 'relationship', label: '周りの人との関係が関わっている' },
          { viewpoint: 'values', label: '大事にしたいものが揺れている' },
          { viewpoint: 'self', label: '自分でもまだ言葉になっていない' },
        ],
      };
    case 'summary':
      return { findings: [{ text: '気持ちの中心を探している途中', quote: first }], unresolved: ['まだ決めていないこと'] };
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  const b = body as { action?: unknown; context?: unknown };
  if (typeof b.action !== 'string' || !(ACTIONS as string[]).includes(b.action) || !isContext(b.context)) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  const action = b.action as ExploreAction;
  const ctx = b.context;
  if (ctx.firstText.trim().length === 0 || corpus(ctx).length > MAX_TEXT * 4 || ctx.firstText.length > MAX_TEXT) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }

  let parsed: unknown;
  // APIキー未設定・モック指定のときは費用のかからないモック応答(画面側で「モック」と表示する)
  const mocked = isMockMode();
  if (mocked) {
    parsed = mock(action, ctx);
  } else {
    // 実API(有料)を使うときだけ、ログイン済みユーザーからの呼び出しかを確かめる
    const g = await requireUser(req.headers.get('authorization'));
    if (!g.ok) return NextResponse.json({ error: g.status === 401 ? 'unauthorized' : 'auth_unavailable' }, { status: g.status });
    try {
      const { text } = await generateText({ prompt: buildPrompt(action, ctx), maxTokens: 1024 });
      parsed = extractJson(text);
      if (parsed === null) throw new Error('bad_json');
    } catch {
      return NextResponse.json({ error: 'ai_failed' }, { status: 502 });
    }
  }

  const result =
    action === 'organize'
      ? parseOrganize(parsed, ctx.firstText)
      : action === 'question'
        ? parseQuestion(parsed)
        : action === 'perspectives'
          ? parsePerspectives(parsed)
          : parseSummary(parsed, corpus(ctx));

  if (!result.ok) {
    return NextResponse.json({ error: 'invalid_ai_response', reason: result.reason }, { status: 502 });
  }
  return NextResponse.json({ action, data: result.data, mock: mocked });
}
