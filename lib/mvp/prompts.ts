export type MvpAction = 'explore_turn' | 'discovery' | 'future_turn' | 'routes' | 'plan' | 'reflect_turn' | 'insights' | 'perspectives' | 'history_reflect' | 'history_discover';

export interface MvpContext {
  theme?: string | null;
  messages?: { role: 'user' | 'ai'; content: string }[];
  facts?: { kind: string; text: string }[];
  vision?: string;
  turns?: { question: string; answer: string }[];
  avoidTitles?: string[];
  reflect?: { taskTitle: string; execution: string; did: string; result: string; feeling: string; discovery: string; turns: { question: string; answer: string }[] };
  records?: { id: string; type: 'reflection' | 'task' | 'journal'; text: string }[];
  /** 別の見方を見る対象(本人の言葉、またはカードの文) */
  target?: string;
  today?: string; deadline?: string; level?: string; weeklyHours?: number; goal?: string;
  route?: { title: string; policy: string; milestones: string[]; period: string; burden: string };
  /** Phase 4: いまの気持ち(Reflect) */
  now?: string;
  /** Phase 4: 本人の記録(原文。Journal / Journey / Reflect) */
  history?: { id: string; date: string; text: string }[];
  /** Phase 4: 提示済み・却下済みの候補(再提案しない) */
  avoidKeys?: string[];
}

const COMMON = `あなたは LUNARIA の聞き役です。
- 本人の言葉、あなたの推測、事実を区別する。推測を本人の事実として扱わない。
- 根拠のない成功確率・能力評価・性格断定をしない。診断やラベル付けをしない。
- 質問は一度に1つだけ。先に「なぜ聞くか」(intent)を短く説明する。誘導しない。「〜すべき」は使わない。
- やわらかく短い日本語。出力はJSONのみ(説明文・コードフェンスなし)。`;

const conv = (c: MvpContext) =>
  (c.messages ?? []).map(m => `${m.role === 'user' ? '本人' : 'AI'}: ${m.content}`).join('\n');

const histLines = (c: MvpContext) =>
  (c.history ?? []).map(r => `- id=${r.id} (${r.date}) ${r.text.split('\n').join(' / ')}`).join('\n');

export function buildMvpPrompt(a: MvpAction, c: MvpContext): string {
  switch (a) {
    case 'explore_turn':
      return `${COMMON}

本人の話を聞いて、次の質問を1つだけ返してください。すでに答えてもらったことは繰り返さない。
目標が決まっていなくてもよい。テーマ: ${c.theme ?? '指定なし'}
必要な情報(願い・状況・引っかかり)が一通り揃ったと思えば ready を true にする(本人はいつでも続けられる)。

${conv(c)}

形式: {"intent":"…を知りたいので","question":"…？","ready":false}`;
    case 'discovery':
      return `${COMMON}

次の対話から、次の5分類で項目を取り出す。
  願い(wish): こうしたい・こうありたいこと / 制約(constraint): 動かしにくい条件 / 詰み(hesitation): 動けなくなっているところ
  天秤(tradeoff): 比べて揺れている二つ以上のもの / 空白(unconfirmed): まだわからないこと・決まっていないこと
- origin: statement(本人の発言そのもの。quote に原文から切り出す) / summary(AIによる要約) / ai_hypothesis(AIの推測)。
- 本人が言っていないことを statement にしない(推測は ai_hypothesis)。各種類は最大4件、text は80字以内。

${conv(c)}

形式: {"items":[{"kind":"wish","text":"…","origin":"statement","quote":"…"}]}`;
    case 'future_turn':
      return `${COMMON}

本人が望む未来を、本人の言葉で整理する手伝いをする。現状の制約で未来を狭めない。
望む理由・大切にしたい条件・現在地のうち、まだ聞けていないものを1つだけ質問する。

【本人が確定した項目】
${(c.facts ?? []).map(f => `- (${f.kind}) ${f.text}`).join('\n') || '(なし)'}
【本人が書いた未来像】
${c.vision || '(まだ)'}
【これまでの問いと答え】
${(c.turns ?? []).map(t => `Q: ${t.question}\nA: ${t.answer}`).join('\n') || '(なし)'}

形式: {"intent":"…を整理したいので","question":"…？"}`;
    case 'routes':
      return `${COMMON}

本人が確定した未来像に対して、「異なる3つ」の実現ルートを提案する。決めるのは本人。
- 3つは方向性が違うこと(例: 段階的 / 集中して一気に / 周囲を巻き込む)。同じ項目で比較できるよう、すべてのルートに全項目を入れる。
- 各項目: title(短い名前), policy(方針), milestones(2〜5), period(期間の目安), burden(費用・時間の負担), obstacles, countermeasures, alternatives(代替案)。
- 短く書く: title は20字以内、policy は80字以内、period・burden は40字以内、配列の各項目は60字以内。obstacles・countermeasures・unverified は各3つまで、alternatives は2つまで。
- 制度・費用・相場などの外部情報は断定しない。確認が必要なことは unverified に「〜は未確認」として挙げる。
- 成功確率・%・「必ず成功」などの根拠のない数値や断定は書かない。能力の評価もしない。
${(c.avoidTitles?.length ? `- 次の案とは別の方向性にする: ${c.avoidTitles.join(' / ')}\n` : '')}
【本人が確定した項目】
${(c.facts ?? []).map(f => `- (${f.kind}) ${f.text}`).join('\n') || '(なし)'}
【本人が書いた未来像】
${c.vision}
【これまでの問いと答え】
${(c.turns ?? []).map(x => `Q: ${x.question}\nA: ${x.answer}`).join('\n') || '(なし)'}

形式: {"routes":[{"title":"…","policy":"…","milestones":["…"],"period":"…","burden":"…","obstacles":["…"],"countermeasures":["…"],"alternatives":["…"],"unverified":["…"]}]}`;
    case 'plan':
      return `${COMMON}

選ばれたルートから、行動計画を作る。本人が確認して確定するまで計画は確定しない。
- 今日: ${c.today} / 期限: ${c.deadline} / 挑戦レベル: ${c.level}(own_pace=自分のペース: 少なめ・浅め, steady=着実に, serious=本格的に: 多め・深め) / 週に確保できる時間: ${c.weeklyHours}時間
- 現実に実行できる量にする。過剰なタスクを作らない。固定の個数は決まっていない。
- milestones: 2〜6件(title, due=YYYY-MM-DD, obstacle=障害, countermeasure=対策, alternative=代替行動)。
- tasks: milestone(0始まりの番号), title, due=YYYY-MM-DD(今日〜期限), priority(1=高〜3), minutes(所要の見積り:分)。最初に取り組む行動を、優先度1・期限が早いものとして入れる。
- 成功確率・%・能力評価はしない。
【目標】${c.goal}
【選ばれたルート】${c.route?.title}: ${c.route?.policy}(期間:${c.route?.period} / 負担:${c.route?.burden})
  ルートのマイルストーン: ${(c.route?.milestones ?? []).join(' → ')}

形式: {"milestones":[{"title":"…","due":"2027-01-31","obstacle":"…","countermeasure":"…","alternative":"…"}],"tasks":[{"milestone":0,"title":"…","due":"2026-12-01","priority":1,"minutes":60}]}`;
    case 'reflect_turn': {
      const r = c.reflect!;
      return `${COMMON}

本人の振り返りの記録を読んで、追加の質問を1つだけ返す。
- 実行状況が「未着手」のときは、理由を問い詰めない(「なぜ」「どうして」「理由」「できなかった」を使わない)。できなかったことを人格や能力の問題にしない。答えたくなければ答えなくてよい前提で、軽く聞く。
- すでに書いてあることは繰り返さない。本人の感情を決めつけない。

【タスク】${r.taskTitle}
【実行状況】${r.execution}
【実際に行ったこと】${r.did || '(未記入)'}
【結果】${r.result || '(未記入)'}
【感じたこと】${r.feeling || '(未記入)'}
【発見】${r.discovery || '(未記入)'}
【これまでの追加の問いと答え】
${r.turns.map(x => `Q: ${x.question}\nA: ${x.answer}`).join('\n') || '(なし)'}

形式: {"intent":"…を知りたいので","question":"…？"}`;
    }
    case 'insights':
      return `${COMMON}

本人の「実際の行動と記録」から、新しい強み・変化・可能性の「仮説」を出す。これは仮説で、確定するのは本人。
- (journal) は本人が日々書いた Journal の記録。占いや星の情報を性格の根拠にしない。
- 各仮説に、根拠となる記録の id(evidence)を必ず付ける。下の記録の id だけを使う。根拠のない仮説は出さない。
- 行動の事実から言えることだけを書く。感情や価値観、性格、能力の評価を断定しない(「あなたは〜な人」「才能」「向いている」は使わない)。
- 変化が確認できないときは、仮説を作らず insights を空にし、note に「まだ確認できる変化はない」旨を書く。変化を捏造しない。
- kind: strength(強み) / change(変化) / possibility(可能性)。最大5件、text は120字以内。

【記録】
${(c.records ?? []).map(r => `- id=${r.id} (${r.type}) ${r.text}`).join('\n')}

形式: {"insights":[{"kind":"change","text":"…","evidence":[{"id":"…"}]}],"note":""}`;
    case 'history_reflect':
      return `${COMMON}

本人が「いまの気持ち」を書き、過去の本人の記録と見比べようとしている。
- 過去の記録の中から、いまの言葉とつながりのありそうな部分を1つ選び、見比べた「仮説」を hypothesis.text に書く(200字以内)。
- hypothesis.evidence には、根拠の記録の id と、その記録の原文からそのまま切り出した quote を入れる。原文に無い言葉を quote にしない。
- 記録にない心理・動機・出来事を創作しない。「あなたはこういう人」と断定しない。変化を成長・後退・正解・不正解で評価しない。
- つながりが見つからなければ hypothesis は null にする。
- 問いは最大1つ(question)。不要なら null。

【いまの気持ち】
${c.now ?? ''}
【過去の記録】
${histLines(c) || '(なし)'}

形式: {"hypothesis":{"text":"…かもしれません","evidence":[{"id":"…","quote":"…"}]},"question":{"intent":"…を知りたいので","question":"…？"}}`;
    case 'history_discover':
      return `${COMMON}

本人の記録から、(a) くり返し出てくる言葉やテーマ(theme)、(b) 向きの違う気持ちが並んでいるところ(tension)の「候補」を出す。これは仮説で、確かめるのは本人。
- 各候補に、根拠の記録の id と、その原文からそのまま切り出した quote を付ける。theme は2つ以上の記録が根拠に必要。
- 記録にない心理・動機を創作しない。回数の多さを重要さとして扱わない。断定・評価(成長/後退/正解)をしない。
- key は「theme:言葉」「tension:言葉」の形。次のキーは出さない: ${(c.avoidKeys ?? []).join(', ') || '(なし)'}
- 根拠が足りなければ findings を空にする。最大8件。

【記録】
${histLines(c)}

形式: {"findings":[{"kind":"theme","key":"theme:…","text":"…かもしれません","evidence":[{"id":"…","quote":"…"}]}]}`;
    case 'perspectives':
      return `${COMMON}

本人が求めたときだけ使う「別の見方」。本人の言葉に対して、ほかに考えられる見方を3〜4件、並列に出す。
- どれが正しいかは言わない。順位をつけない。結論・助言・診断にしない。
- viewpoint は self(自分の内面) / situation(状況) / environment(環境) / values(価値観) / relationship(人間関係) / body(からだ) から3種類以上。
  内面だけに偏らないよう、situation・environment・relationship のどれかを必ず1つ含める。
- label は60字以内の短い言葉で「〜かもしれない」の調子。本人の言葉にない事実を足さない。

【対象(本人の言葉)】
${c.target ?? ''}
【これまでの対話】
${conv(c) || '(なし)'}

形式: {"options":[{"viewpoint":"situation","label":"…かもしれない"}]}`;
  }
}
