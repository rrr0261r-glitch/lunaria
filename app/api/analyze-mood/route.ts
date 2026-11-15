import { authorizeAi, readJsonBody } from '@/lib/ai/gate';
import { generateText, extractJson } from '@/lib/ai/openai';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const fallback = { x: 0, y: 0, color: 'hsl(200, 25%, 58%)' };
  const read = await readJsonBody(req, 20_000);
  if (!read.ok) return read.res;
  const text = (read.body as { text?: unknown }).text;
  if (typeof text !== 'string' || !text.trim() || text.length > 4000) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  // モック(キー未設定)は従来どおり既定の座標を返す。実APIはログイン確認と回数制限のあとで
  const auth = await authorizeAi(req);
  if (!auth.ok) return auth.res;
  if (auth.mocked) return NextResponse.json({ ...fallback, mock: true });
  try {
    const { text: out } = await generateText({
      maxTokens: 256,
      prompt: `以下のテキストから感情の座標を読み取ってください。

テキスト：「${text}」

以下のJSON形式のみで返してください。他の文字は一切含めないこと。

{
  "x": -0.3,
  "y": 0.5,
  "color": "hsl(200, 25%, 60%)"
}

xは感情の温度：-1(つめたい・孤独・内向き) 〜 1(あたたかい・つながり・外向き)
yは感情の高さ：-1(たかぶり・興奮・緊張) 〜 1(しずか・落ち着き・疲労)
colorはその感情に合うくすんだ自然な色(HSL形式)
彩度は20〜45%、明度は45〜70%の範囲で、派手にしないこと`,
    });
    const data = extractJson(out);
    if (data === null) return NextResponse.json(fallback);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(fallback);
  }
}