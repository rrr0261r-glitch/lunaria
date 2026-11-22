import { authorizeAi, safeErrorKind } from '@/lib/ai/gate';
import { generateText, extractJson } from '@/lib/ai/openai';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { FEATURES } from '@/lib/features';
import { getMoonInfo, getSunSign, isMercuryRetrograde, findConjunctions } from '@/lib/astro';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const HEART_CORE = `
【LUNARIA憲法・絶対遵守】
・断定しない。「〜かもしれません」「〜のような気がします」を基調とする
・未来を予言しない
・恐怖で惹きつけない。不安を煽らない
・必ず希望で終える
・「絶対」「必ず」「危険」「注意」などの強い言葉を使わない
・比喩は自然(月、光、水、草花、季節)から借りる
・特定の占い師や占術ブランドの名前・作風を模倣しない。LUNARIA独自の声で書く
`;

function todayStr() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`;
}

export async function GET(req: NextRequest) {
  // 今日のメッセージは一時的に止めている(lib/features.ts)。AI も daily_energy への書き込みも行わない
  if (!FEATURES.dailyMessage) return NextResponse.json({ error: 'disabled' }, { status: 404 });
  try {
    const today = todayStr();

    // キャッシュ確認（全ユーザー共通・1日1回）
    const { data: cached } = await supabase
      .from('daily_energy')
      .select('content')
      .eq('date', today)
      .maybeSingle();

    if (cached?.content) {
      return NextResponse.json({ ...cached.content, cached: true });
    }

    // 天体計算（コスト0）
    const now = new Date();
    const moon = getMoonInfo(now);
    const sunSign = getSunSign(now);
    const mercuryRetro = isMercuryRetrograde(now);
    const conjunctions = findConjunctions(now);

    const astroText = `
月相: ${moon.phase}（輝面率${Math.round(moon.illumination * 100)}%）
太陽星座: ${sunSign}
水星逆行: ${mercuryRetro ? 'あり' : 'なし'}
惑星の合: ${conjunctions.length > 0 ? conjunctions.map(c => `${c.bodyA}と${c.bodyB}`).join('、') : 'なし'}
`;

    const systemPrompt = `あなたはLUNARIAの「今日の空」を綴るライターです。
今日の月相と星の配置をもとに、今日という一日をやさしく照らす短い言葉を書いてください。
個人ではなく、今日という日そのものに向けた、静かであたたかい天気予報のような言葉です。

${HEART_CORE}`;

    const userPrompt = `
【今日の星空】
${astroText}

【出力形式:JSONのみ、前置き不要】
{
  "word": "今日のことば（40字以内、詩的に）",
  "advice": "今日、意識するといいこと（30字以内、やさしく）"
}
`;

    // キャッシュが無いときだけ AI を使う。実APIはログイン確認と回数制限のあとで
    const auth = await authorizeAi(req);
    if (!auth.ok) return auth.res;
    if (auth.mocked) return NextResponse.json({ error: 'ai_unavailable', mock: true }, { status: 503 });
    const { text } = await generateText({ system: systemPrompt, prompt: userPrompt, maxTokens: 512 });
    const parsed = extractJson(text);
    if (parsed === null) throw new Error('bad_json');

    const result = {
      ...parsed,
      moonPhase: moon.phase,
      sunSign,
    };

    // キャッシュ保存
    await supabase.from('daily_energy').upsert({ date: today, content: result });

    return NextResponse.json(result);
  } catch (err) {
    console.error('[daily] failed', safeErrorKind(err)); // 本文・プロンプトはログに出さない
    return NextResponse.json({ error: 'generation failed' }, { status: 500 });
  }
}