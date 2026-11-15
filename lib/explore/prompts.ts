// 探索 v0 — AI への指示文(サーバー側でだけ使う)
// 共通の約束: 答えを出さない / 決めない / 誘導しない / 本人の言葉と推測を分ける / JSONだけ返す

export type ExploreAction = 'organize' | 'question' | 'perspectives' | 'summary';

export interface ExploreContext {
  firstText: string;
  organize: { kind: string; text: string; source: string }[];
  turns: { question: string; answer: string }[];
  selections: { selected: string[]; added: string[]; noneFit: boolean; notSure: boolean }[];
}

const COMMON = `あなたは LUNARIA の「探索」を手伝う、静かな聞き役です。
守ること:
- 人生の選択を決めない。答えや結論や助言を出さない。「〜すべき」「〜した方がいい」は使わない。
- 本人が言っていないことを事実として扱わない。推測は推測として分ける。
- 過去の発言と食い違う推測は、事実にしない。
- やわらかく短い日本語。診断やラベル付け(「あなたは〜タイプ」)はしない。
- 出力はJSONのみ。説明文やコードフェンスは付けない。`;

function ctxBlock(c: ExploreContext): string {
  const lines: string[] = [`【本人の最初の言葉】\n${c.firstText}`];
  if (c.organize.length) {
    lines.push(
      '【現在の整理】\n' +
        c.organize.map(i => `- (${i.kind}/${i.source === 'ai_inference' ? 'AI推測' : '本人'}) ${i.text}`).join('\n'),
    );
  }
  if (c.turns.length) {
    lines.push('【これまでの問いと本人の答え】\n' + c.turns.map(t => `Q: ${t.question}\nA: ${t.answer}`).join('\n'));
  }
  if (c.selections.length) {
    lines.push(
      '【別の見方で本人が選んだもの】\n' +
        c.selections
          .map(s =>
            s.noneFit ? '- どれも違う' : s.notSure ? '- まだ分からない' : `- 選択: ${[...s.selected, ...s.added].join(' / ')}`,
          )
          .join('\n'),
    );
  }
  return lines.join('\n\n');
}

export function buildPrompt(action: ExploreAction, c: ExploreContext): string {
  const ctx = ctxBlock(c);
  switch (action) {
    case 'organize':
      return `${COMMON}

次の文章を、本人の言葉に沿って分けてください。
kind: wish(願い) / constraint(制約) / stuck(行き詰まり) / tradeoff(天秤:あちらを立てればこちらが立たない) / gap(空白・未確認:まだ語られていないこと)
- basis は "quoted"(原文の一部をそのまま引用できる)か "inferred"(AIの推測)。
- quoted のとき quote は原文からそのまま切り出す(言い換えない)。
- 原文に無いことは inferred にし、gap に寄せる。1種類あたり最大4件。text は80字以内。

${ctx}

形式:
{"items":[{"kind":"wish","text":"…","basis":"quoted","quote":"…"}]}`;
    case 'question':
      return `${COMMON}

次に聞くことを「1つだけ」選んでください。まず、なぜそれを聞くのかの意図(intent)を本人に向けて説明し、その後に問い(question)を1つだけ書きます。
- question は？を1つまで。はい/いいえで答えさせない。答えを誘導しない。
- すでに答えてもらったことは繰り返さない。

${ctx}

形式:
{"intent":"…を整理したいので、…","question":"…？"}`;
    case 'perspectives':
      return `${COMMON}

本人の求めに応じて「別の見方」の選択肢を3〜5件出します。どれが正しいかは言わない。
- viewpoint: self / situation / environment / values / relationship / body のうち3種類以上を使い、situation・environment・relationship のどれかを必ず1つ含める。
- label は60字以内の短い言葉。決めつけない。

${ctx}

形式:
{"options":[{"viewpoint":"situation","label":"…"}]}`;
    case 'summary':
      return `${COMMON}

今日の整理を作ります。結論は出さない。
- findings: 会話から「見えてきたこと」を最大4件。quote は本人の言葉からそのまま引用できる場合のみ。
- unresolved: まだ決まっていない/分からないことを最大4件。

${ctx}

形式:
{"findings":[{"text":"…","quote":"…"}],"unresolved":["…"]}`;
  }
}
