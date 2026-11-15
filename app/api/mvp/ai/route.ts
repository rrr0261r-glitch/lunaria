import { NextRequest, NextResponse } from 'next/server';
import { callAiJson } from '@/lib/mvp/ai';
import { buildMvpPrompt, type MvpAction, type MvpContext } from '@/lib/mvp/prompts';
import type { Result } from '@/lib/mvp/types';
import { parseDiscovery, parseInsights, parsePlan, parseReflectTurn, parseRoutes, parseTurn } from '@/lib/mvp/schema';
import type { Execution, Level } from '@/lib/mvp/journey';

const ACTIONS: MvpAction[] = ['explore_turn', 'discovery', 'future_turn', 'routes', 'plan', 'reflect_turn', 'insights'];
const LEVELS = ['own_pace', 'steady', 'serious'];
const mockOn = () => process.env.MVP_MOCK === '1' || process.env.EXPLORE_MOCK === '1';

function userText(c: MvpContext) {
  return [...(c.messages ?? []).filter(m => m.role === 'user').map(m => m.content), ...(c.turns ?? []).map(t => t.answer), c.vision ?? ''].join('\n');
}

function mock(a: MvpAction, c: MvpContext): unknown {
  const first = (c.messages ?? []).find(m => m.role === 'user')?.content.slice(0, 20) ?? '';
  if (a === 'explore_turn') {
    const n = (c.messages ?? []).filter(m => m.role === 'user').length;
    return { intent: 'いまの気持ちの中心を、あなたの言葉で確かめたいので', question: `「${first}」の中で、いちばん気になっているのはどんなところですか？`, ready: n >= 2 };
  }
  if (a === 'discovery') return { items: [
    { kind: 'wish', text: first, origin: 'statement', quote: first },
    { kind: 'constraint', text: '時間に限りがあるようだ', origin: 'summary' },
    { kind: 'hesitation', text: 'どこから始めるか迷っている', origin: 'ai_hypothesis' },
    { kind: 'unconfirmed', text: '期限はまだ決まっていない', origin: 'summary' },
    { kind: 'possibility', text: '小さく試せる形があるかもしれない', origin: 'ai_hypothesis' },
  ] };
  if (a === 'routes') {
    const mk = (title: string, policy: string) => ({ title, policy, milestones: ['小さく試す', '手応えを確かめる', '本格化する'], period: '半年〜1年が目安', burden: '週に数時間。費用はルートにより変わる', obstacles: ['時間の確保', '進め方への迷い'], countermeasures: ['週の枠を先に決める', '節目で見直す'], alternatives: ['期間を延ばす'], unverified: ['必要な費用の相場は未確認'] });
    return { routes: [mk('段階的に進める', '小さな一歩から積み上げる'), mk('集中して一気に進める', '期間を決めて集中的に取り組む'), mk('周囲の力を借りて進める', '人に相談し協力を得ながら進める')] };
  }
  if (a === 'plan') {
    const t0 = c.today ?? '2026-11-14';
    const add = (n: number) => new Date(Date.parse(t0) + n * 86400000).toISOString().slice(0, 10);
    return { milestones: [
      { title: '土台を整える', due: add(30), obstacle: '時間が取れない', countermeasure: '週の固定枠を作る', alternative: '短い時間で進める' },
      { title: '小さく試す', due: add(75), obstacle: '迷って止まる', countermeasure: '期限つきの小さな実験にする', alternative: '相談する' },
    ], tasks: [
      { milestone: 0, title: '最初の一歩: 現状を書き出す', due: add(3), priority: 1, minutes: 30 },
      { milestone: 0, title: '週の作業枠を決める', due: add(7), priority: 1, minutes: 20 },
      { milestone: 0, title: '情報を集める', due: add(20), priority: 2, minutes: 120 },
      { milestone: 1, title: '小さな実験をする', due: add(50), priority: 2, minutes: 240 },
      { milestone: 1, title: '結果を振り返る', due: add(70), priority: 3, minutes: 60 },
    ] };
  }
  if (a === 'reflect_turn') {
    return c.reflect?.execution === 'not_started'
      ? { intent: '次の一歩を考える手がかりがほしいので', question: 'いまのあなたにとって、取り組みやすい形はどんなものですか？' }
      : { intent: '実際にやってみて感じたことを知りたいので', question: 'やってみて、いちばん印象に残ったことは何ですか？' };
  }
  if (a === 'insights') {
    const rec = (c.records ?? []).find(r => r.type === 'reflection' && !/未着手/.test(r.text));
    return rec
      ? { insights: [{ kind: 'change', text: '小さな一歩を実際に試す行動が記録に残っている', evidence: [{ id: rec.id }] }], note: '' }
      : { insights: [], note: 'まだ、変化と言える記録は見つかっていません。' };
  }
  return { intent: '望む理由を本人の言葉で整理したいので', question: 'その未来が叶ったとき、どんな気持ちでいたいですか？' };
}

export async function POST(req: NextRequest) {
  let body: { action?: unknown; context?: MvpContext };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const action = body.action as MvpAction;
  const ctx = body.context;
  if (!ACTIONS.includes(action) || !ctx || typeof ctx !== 'object') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (JSON.stringify(ctx).length > 60000) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const msgs = ctx.messages ?? [];
  if (msgs.length > 60 || msgs.some(m => typeof m.content !== 'string' || m.content.length > 4000) || (ctx.vision ?? '').length > 4000)
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if ((action === 'explore_turn' || action === 'discovery') && !msgs.some(m => m.role === 'user'))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });

  if (action === 'routes' && !(ctx.vision ?? '').trim()) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const planOk = action !== 'plan' || (typeof ctx.today === 'string' && typeof ctx.deadline === 'string' && typeof ctx.weeklyHours === 'number' && LEVELS.includes(ctx.level ?? '') && !!ctx.route && !!ctx.goal);
  if (!planOk) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (action === 'reflect_turn' && !(ctx.reflect && typeof ctx.reflect.taskTitle === 'string' && ['done', 'partial', 'not_started', 'other_action'].includes(ctx.reflect.execution)))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (action === 'insights' && !(Array.isArray(ctx.records) && ctx.records.some(r => r.type === 'reflection') && ctx.records.length <= 80))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const parse = (raw: unknown): Result<unknown> =>
    action === 'discovery' ? parseDiscovery(raw, userText(ctx))
    : action === 'routes' ? parseRoutes(raw)
    : action === 'reflect_turn' ? parseReflectTurn(raw, ctx.reflect!.execution as Execution)
    : action === 'insights' ? parseInsights(raw, (ctx.records ?? []).map(r => ({ id: r.id, type: r.type })))
    : action === 'plan' ? parsePlan(raw, { today: ctx.today!, deadline: ctx.deadline!, weeklyHours: ctx.weeklyHours!, level: ctx.level as Level })
    : parseTurn(raw);
  const result = mockOn()
    ? parse(mock(action, ctx))
    : await callAiJson({
        action: `mvp_${action}`,
        prompt: buildMvpPrompt(action, ctx),
        parse,
        accessToken: req.headers.get('authorization')?.replace(/^Bearer /, '') ?? null,
        maxTokens: 1200,
      });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.error === 'ai_unavailable' ? 503 : 502 });
  return NextResponse.json({ action, data: result.data });
}
