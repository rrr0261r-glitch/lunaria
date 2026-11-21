import { NextRequest, NextResponse } from 'next/server';
import { callAiJson } from '@/lib/mvp/ai';
import { buildMvpPrompt, type MvpAction, type MvpContext } from '@/lib/mvp/prompts';
import type { Result } from '@/lib/mvp/types';
import { parseDiscovery, parseInsights, parseJourneyPerspectives, parsePlan, parseReflectTurn, parseRoutes, parseTurn } from '@/lib/mvp/schema';
import { authorizeAi, readJsonBody } from '@/lib/ai/gate';
import type { Execution, Level } from '@/lib/mvp/journey';
import { discoverFindings, reflectView } from '@/lib/history/analyze';
import { parseHistoryFindings, parseHistoryReflect } from '@/lib/history/schema';

const ACTIONS: MvpAction[] = ['explore_turn', 'discovery', 'future_turn', 'routes', 'plan', 'reflect_turn', 'insights', 'perspectives', 'history_reflect', 'history_discover'];
const LEVELS = ['own_pace', 'steady', 'serious'];
/** 出力の上限(トークン)。ルート3案・行動計画は長い JSON になり 1200 だと途中で切れる(実APIで確認) */
const maxTokensFor = (a: MvpAction) => (a === 'routes' || a === 'plan' ? 3000 : 1200);
// モック: MVP_MOCK=1 / LUNARIA_AI_MODE=mock / APIキー未設定 のとき(費用ゼロ。応答に mock:true を付け、画面で明示する)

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
    { kind: 'tradeoff', text: '安定と新しい挑戦のあいだで揺れているのかもしれない', origin: 'ai_hypothesis' },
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
    const jr = (c.records ?? []).find(r => r.type === 'journal');
    const out = [
      ...(rec ? [{ kind: 'change', text: '小さな一歩を実際に試す行動が記録に残っている', evidence: [{ id: rec.id }] }] : []),
      ...(jr ? [{ kind: 'possibility', text: '日々の記録に書いた言葉が、いまの取り組みの手がかりになるかもしれない', evidence: [{ id: jr.id }] }] : []),
    ];
    return out.length ? { insights: out, note: '' } : { insights: [], note: 'まだ、変化と言える記録は見つかっていません。' };
  }
  // Phase 4: 決定的なルールベース(lib/history/analyze.ts)。根拠は本人の原文から切り出す
  if (a === 'history_reflect') {
    const v = reflectView(c.now ?? '', c.history ?? []);
    return { hypothesis: v.hypothesis, question: v.question };
  }
  if (a === 'history_discover') return { findings: discoverFindings(c.history ?? [], c.avoidKeys ?? []) };
  if (a === 'perspectives') {
    const t = (c.target ?? '').slice(0, 16);
    return { options: [
      { viewpoint: 'situation', label: `「${t}」は、いまの状況や時期の影響が大きいのかもしれない` },
      { viewpoint: 'values', label: '大切にしたいことが2つあって、引っぱり合っているのかもしれない' },
      { viewpoint: 'relationship', label: 'まわりの人の期待が、気持ちに影響しているのかもしれない' },
      { viewpoint: 'body', label: '疲れや体調が、迷いを大きく感じさせているのかもしれない' },
    ] };
  }
  return { intent: '望む理由を本人の言葉で整理したいので', question: 'その未来が叶ったとき、どんな気持ちでいたいですか？' };
}

export async function POST(req: NextRequest) {
  // 入力サイズ(本文 100KB まで)→ JSON → 中身の検証 → (実APIのときだけ)ログイン確認と回数制限
  const read = await readJsonBody(req);
  if (!read.ok) return read.res;
  const body = read.body as { action?: unknown; context?: MvpContext };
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
  if (action === 'perspectives' && !(typeof ctx.target === 'string' && ctx.target.trim() && ctx.target.length <= 1000))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (action === 'insights' && !(Array.isArray(ctx.records) && ctx.records.length > 0 && ctx.records.length <= 80
    && ctx.records.every(r => r && typeof r.id === 'string' && ['reflection', 'task', 'journal'].includes(r.type) && typeof r.text === 'string')))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const hist = ctx.history;
  const histOk = Array.isArray(hist) && hist.length <= 80
    && hist.every(r => r && typeof r.id === 'string' && r.id.length <= 200 && typeof r.date === 'string' && typeof r.text === 'string' && r.text.length <= 2000);
  if (action === 'history_reflect' && !(typeof ctx.now === 'string' && ctx.now.trim() && ctx.now.length <= 4000 && histOk))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (action === 'history_discover' && !(histOk && hist!.length > 0 && (ctx.avoidKeys ?? []).every(k => typeof k === 'string')))
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const parse = (raw: unknown): Result<unknown> =>
    action === 'history_reflect' ? parseHistoryReflect(raw, hist ?? [])
    : action === 'history_discover' ? parseHistoryFindings(raw, hist ?? [], ctx.avoidKeys ?? [])
    :
    action === 'discovery' ? parseDiscovery(raw, userText(ctx))
    : action === 'routes' ? parseRoutes(raw)
    : action === 'reflect_turn' ? parseReflectTurn(raw, ctx.reflect!.execution as Execution)
    : action === 'insights' ? parseInsights(raw, (ctx.records ?? []).map(r => ({ id: r.id, type: r.type })))
    : action === 'perspectives' ? parseJourneyPerspectives(raw)
    : action === 'plan' ? parsePlan(raw, { today: ctx.today!, deadline: ctx.deadline!, weeklyHours: ctx.weeklyHours!, level: ctx.level as Level })
    : parseTurn(raw);
  // 実API(有料)を使うときだけ、ログイン済みユーザーか・回数の上限内かを確かめる
  const auth = await authorizeAi(req);
  if (!auth.ok) return auth.res;
  const mocked = auth.mocked, token = auth.token;
  const result = mocked
    ? parse(mock(action, ctx))
    : await callAiJson({
        action: `mvp_${action}`,
        prompt: buildMvpPrompt(action, ctx),
        parse,
        accessToken: token,
        maxTokens: maxTokensFor(action),
      });
  // 不正な応答(JSON でない・検証に通らない)は 502、時間切れは 504。中身は返さない
  if (!result.ok) return NextResponse.json({ error: result.error.startsWith('invalid') ? 'invalid_ai_response' : result.error }, { status: result.error === 'ai_unavailable' ? 503 : result.error === 'timeout' ? 504 : 502 });
  return NextResponse.json({ action, data: result.data, mock: mocked });
}
