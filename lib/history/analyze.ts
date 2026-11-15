// Phase 4: 記録の決定的(ルールベース)な分析。サーバーのモック応答と、端末内の表示の両方で使う。
//
// 原則
//  ・本人の原文にある言葉だけを根拠にする(抜き出す文は必ず原文の部分文字列)。心理や動機を創作しない。
//  ・変化を「成長/後退」「良い/悪い」で評価しない。頻度を重要度として扱わない(並びは時系列)。
//  ・記録が少ないときは傾向を作らない。

export interface Rec { id: string; date: string; text: string }

/** 傾向を出すのに最低限必要な記録の数と日数 */
export const MIN_RECORDS = 3;
export const MIN_DAYS = 2;

export function sufficiency(records: Rec[]): { ok: boolean; records: number; days: number } {
  const days = new Set(records.map(r => r.date)).size;
  return { ok: records.length >= MIN_RECORDS && days >= MIN_DAYS, records: records.length, days };
}

// ───────── 気持ちの言葉 ─────────
// tone は「向きが違う言葉が並んでいるか」を見るためだけに使う。画面で良し悪しとして出さない。
type Tone = 'light' | 'heavy' | 'neutral';
export const EMOTIONS: { key: string; label: string; tone: Tone; words: string[] }[] = [
  { key: 'anxiety', label: '不安', tone: 'heavy', words: ['不安', '心配', 'こわい', '怖', '焦り', '焦っ', 'あせ'] },
  { key: 'tired', label: '疲れ', tone: 'heavy', words: ['疲れ', 'つかれ', 'しんど', 'だるい', '消耗'] },
  { key: 'sad', label: 'かなしさ', tone: 'heavy', words: ['悲し', 'かなし', '寂し', 'さみし', 'さびし', 'つらい', '辛い'] },
  { key: 'anger', label: '苛立ち', tone: 'heavy', words: ['イライラ', 'いらいら', '腹が立', '腹立', 'むかつ'] },
  { key: 'joy', label: 'うれしさ', tone: 'light', words: ['楽しい', '楽しか', 'たのし', '嬉し', 'うれし', 'ワクワク', 'わくわく', '幸せ'] },
  { key: 'calm', label: '落ち着き', tone: 'light', words: ['穏やか', '落ち着', '安心', 'ほっと', 'ホッと', 'リラックス'] },
  { key: 'hope', label: '期待', tone: 'light', words: ['楽しみ', '期待', '希望', 'やってみたい'] },
  { key: 'unsure', label: '迷い', tone: 'neutral', words: ['迷っ', '迷い', '迷う', '悩', 'わからない', '分からない', 'もやもや', 'モヤモヤ'] },
];

export interface EmotionHit { key: string; label: string; tone: Tone; word: string; index: number }

/** 否定(「楽しくない」等)は、反対の気持ちとも決めつけず、単に数えない */
const NEGATED = /^(く|け|じゃ|では)?(な[いかく]|無い)/;

export function emotionsIn(text: string): EmotionHit[] {
  const out: EmotionHit[] = [];
  for (const e of EMOTIONS) {
    for (const w of e.words) {
      let i = text.indexOf(w);
      while (i >= 0) {
        if (!NEGATED.test(text.slice(i + w.length, i + w.length + 4)) && !out.some(h => h.key === e.key)) {
          out.push({ key: e.key, label: e.label, tone: e.tone, word: w, index: i });
        }
        i = text.indexOf(w, i + w.length);
      }
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

// ───────── テーマになりそうな言葉 ─────────

const STOP = new Set(['今日', '明日', '昨日', '自分', '本当', '最近', '今回', '少し', '何か', '一日', '毎日', '感情', '感謝', '気持', '時間帯', '今年', '今月', '今週', '一緒', '全部', '色々', '大丈夫', '感じ', '以上', '結果', '発見', '問題']);
const EMO_WORDS = new Set(EMOTIONS.flatMap(e => e.words));

/** 漢字・カタカナの2文字以上の連なり(と英数字3文字以上)。気持ちの言葉と、ありふれた語は除く */
export function keywords(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.normalize('NFKC').matchAll(/[\p{Script=Han}\p{Script=Katakana}ー]{2,}|[A-Za-z0-9]{3,}/gu)) {
    const w = m[0].toLowerCase();
    if (STOP.has(w) || EMO_WORDS.has(w) || /^ー+$/.test(w) || [...EMO_WORDS].some(e => w.includes(e) && e.length >= 2)) continue;
    out.add(w);
  }
  return [...out];
}

/** 原文の部分文字列として、語のまわりを切り出す(本人の言葉をそのまま見せるため) */
export function excerpt(text: string, term: string | null, width = 36): string {
  const t = text.replace(/\n+/g, ' ');
  if (!term) return t.length <= width * 2 ? t : t.slice(0, width * 2);
  const i = t.indexOf(term);
  if (i < 0) return t.length <= width * 2 ? t : t.slice(0, width * 2);
  const from = Math.max(0, i - width), to = Math.min(t.length, i + term.length + width);
  return t.slice(from, to);
}

// ───────── 関連する記録(Reflect) ─────────

export interface Related { record: Rec; terms: string[]; emotions: string[]; quote: string }

/** いまの言葉と共通の言葉・気持ちがある過去の記録。共通点が無いものは出さない */
export function relatedRecords(now: string, records: Rec[], limit = 5, excludeIds: string[] = []): Related[] {
  const kw = new Set(keywords(now));
  const em = new Set(emotionsIn(now).map(e => e.key));
  const scored: (Related & { score: number })[] = [];
  for (const r of records) {
    if (excludeIds.includes(r.id)) continue;
    const terms = keywords(r.text).filter(k => kw.has(k));
    const hits = emotionsIn(r.text).filter(e => em.has(e.key));
    const score = terms.length * 2 + hits.length;
    if (score === 0) continue;
    const anchor = terms[0] ? findRaw(r.text, terms[0]) : hits[0]?.word ?? null;
    scored.push({ record: r, terms, emotions: hits.map(h => h.label), quote: excerpt(r.text, anchor), score });
  }
  return scored.sort((a, b) => b.score - a.score || b.record.date.localeCompare(a.record.date)).slice(0, limit)
    .map(({ score: _s, ...x }) => x); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** keywords() は NFKC + 小文字化しているので、原文での表記を探し直す */
function findRaw(text: string, kw: string): string | null {
  if (text.includes(kw)) return kw;
  const i = text.normalize('NFKC').toLowerCase().indexOf(kw);
  return i >= 0 ? text.slice(i, i + kw.length) : null;
}

// ───────── Reflect の見方(仮説)と、問いは1つまで ─────────

export interface Evidence { id: string; quote: string }
export interface ReflectView {
  hypothesis: { text: string; evidence: Evidence[] } | null;
  question: { intent: string; question: string } | null;
}

export function reflectView(now: string, records: Rec[]): ReflectView {
  const rel = relatedRecords(now, records, 5);
  const nowEm = emotionsIn(now);
  const withTerm = rel.find(r => r.terms.length > 0);
  if (!withTerm) {
    const emoOnly = rel[0];
    if (!emoOnly || nowEm.length === 0) return { hypothesis: null, question: null };
    const w = emotionsIn(emoOnly.record.text).find(e => nowEm.some(n => n.key === e.key))!;
    return {
      hypothesis: { text: `${emoOnly.record.date}の記録にも「${w.word}」という言葉があります。似た気持ちになる場面が、ほかにもあるのかもしれません。`, evidence: [{ id: emoOnly.record.id, quote: excerpt(emoOnly.record.text, w.word) }] },
      question: { intent: '似た気持ちのときの共通点を、あなたの言葉で確かめたいので', question: 'そのときと今とで、似ていると感じるところはありますか？' },
    };
  }
  const r = withTerm.record;
  const term = findRaw(r.text, withTerm.terms[0]) ?? withTerm.terms[0];
  const past = emotionsIn(r.text);
  const ev = [{ id: r.id, quote: excerpt(r.text, term) }];
  const nowW = nowEm[0], pastW = past[0];
  if (nowW && pastW && !past.some(p => p.key === nowW.key)) {
    return {
      hypothesis: { text: `「${term}」について、${r.date}には「${pastW.word}」、いまは「${nowW.word}」という言葉を書いています。気持ちが動いたのかもしれませんし、場面が違うだけかもしれません。`, evidence: [{ id: r.id, quote: excerpt(r.text, pastW.word) }] },
      question: { intent: '二つの時点の違いを、あなたの見方で確かめたいので', question: 'そのときと今とで、違うと感じるところはありますか？' },
    };
  }
  if (nowW && pastW) {
    const same = past.find(p => p.key === nowW.key)!;
    return {
      hypothesis: { text: `「${term}」について、${r.date}にも「${same.word}」という言葉を書いています。似た気持ちが、くり返し出てきているのかもしれません。`, evidence: [{ id: r.id, quote: excerpt(r.text, same.word) }] },
      question: { intent: '同じ気持ちが出てくる場面を、あなたの言葉で確かめたいので', question: 'その気持ちが出てくるとき、まわりではどんなことが起きていますか？' },
    };
  }
  return {
    hypothesis: { text: `「${term}」という言葉は、${r.date}の記録にも出てきています。つながりがあるかどうかは、あなたが決めることです。`, evidence: ev },
    question: { intent: '過去の言葉が、いまどう見えるかを知りたいので', question: 'そのときの記録を読み返して、いま気づくことはありますか？' },
  };
}

// ───────── Discovery: くり返し出てくる言葉・違う向きの気持ち(候補) ─────────

export type FindingKind = 'theme' | 'tension';
export interface Finding { kind: FindingKind; key: string; text: string; evidence: Evidence[] }

/**
 * 候補は「仮説」。並びは最初に出てきた日付の順(回数の多さで並べない)。
 * avoidKeys(却下済み・提示済み)は出さない。記録が少なければ空。
 */
export function discoverFindings(records: Rec[], avoidKeys: string[] = [], max = 8): Finding[] {
  if (!sufficiency(records).ok) return [];
  const avoid = new Set(avoidKeys);
  const asc = [...records].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const byKw = new Map<string, Rec[]>();
  for (const r of asc) for (const k of keywords(r.text)) byKw.set(k, [...(byKw.get(k) ?? []), r]);
  const out: Finding[] = [];
  for (const [k, rs] of byKw) {
    const days = new Set(rs.map(r => r.date));
    // 違う向きの気持ちが同じ言葉のまわりに書かれている
    const light = rs.map(r => ({ r, e: emotionsIn(r.text).find(e => e.tone === 'light') })).find(x => x.e);
    const heavy = rs.map(r => ({ r, e: emotionsIn(r.text).find(e => e.tone === 'heavy') })).find(x => x.e);
    const raw = (r: Rec) => findRaw(r.text, k) ?? k;
    if (light && heavy && !avoid.has(`tension:${k}`)) {
      const term = raw(light.r);
      const same = light.r.id === heavy.r.id;
      out.push({
        kind: 'tension', key: `tension:${k}`,
        text: same
          ? `「${term}」について、同じ記録の中に「${light.e!.word}」と「${heavy.e!.word}」の両方が書かれています。どちらも、そのときの本当の気持ちなのかもしれません。`
          : `「${term}」について、「${light.e!.word}」(${light.r.date})と「${heavy.e!.word}」(${heavy.r.date})という、向きの違う言葉が書かれています。どちらも本当の気持ちなのかもしれません。`,
        evidence: same ? [{ id: light.r.id, quote: excerpt(light.r.text, light.e!.word) }]
          : [{ id: light.r.id, quote: excerpt(light.r.text, light.e!.word) }, { id: heavy.r.id, quote: excerpt(heavy.r.text, heavy.e!.word) }],
      });
    }
    if (rs.length >= 2 && days.size >= 2 && !avoid.has(`theme:${k}`)) {
      const first = rs[0], last = rs[rs.length - 1];
      out.push({
        kind: 'theme', key: `theme:${k}`,
        text: `「${raw(first)}」という言葉が、${first.date}から${last.date}までの${rs.length}つの記録に出てきています。考え続けていることなのかもしれません。`,
        evidence: rs.slice(0, 5).map(r => ({ id: r.id, quote: excerpt(r.text, raw(r)) })),
      });
    }
  }
  // 最初に出てきた日付の順(Map は最初に出てきた順を保つ)。違う向きの気持ちを先に見せる理由は無いので混ぜたまま
  return out.slice(0, max);
}

// ───────── Evolution ─────────

export interface PeriodRow { period: string; count: number; emotions: { label: string; words: string[]; ids: string[] }[] }

/** 期間ごとの気持ちの言葉(評価しない。書かれた言葉を並べるだけ)。記録が1か月以内なら日ごと */
export function emotionTimeline(records: Rec[]): PeriodRow[] {
  const months = new Set(records.map(r => r.date.slice(0, 7)));
  const keyOf = (r: Rec) => (months.size > 1 ? r.date.slice(0, 7) : r.date);
  const rows = new Map<string, PeriodRow>();
  for (const r of [...records].sort((a, b) => a.date.localeCompare(b.date))) {
    const p = keyOf(r);
    const row = rows.get(p) ?? { period: p, count: 0, emotions: [] };
    row.count++;
    for (const e of emotionsIn(r.text)) {
      const slot = row.emotions.find(x => x.label === e.label) ?? (row.emotions.push({ label: e.label, words: [], ids: [] }), row.emotions[row.emotions.length - 1]);
      if (!slot.words.includes(e.word)) slot.words.push(e.word);
      if (!slot.ids.includes(r.id)) slot.ids.push(r.id);
    }
    rows.set(p, row);
  }
  return [...rows.values()];
}

/** 文に分ける(原文の部分文字列のまま) */
export const sentences = (text: string) => text.split(/(?<=[。！？!?])|\n/).map(s => s.trim()).filter(s => s.length >= 2);

const WISH = /たい(?!く)|願い|ほしい|欲しい|望み|望んで/;
const CONSTRAINT = /できない|出来ない|時間がない|時間が無い|余裕がない|お金がない|しなければ|しなきゃ|ねばならない|べき|無理|たくない|仕方ない|しかたない|制約/;
const VALUE = /大切|大事|譲れない|ゆずれない|優先したい|大事にしたい/;

export interface Statement { id: string; date: string; text: string; kind: 'wish' | 'constraint' | 'value' }

/** 願い・制約・大切にしたいことが書かれた文(本人の原文のまま、古い順) */
export function statements(records: Rec[]): Statement[] {
  const out: Statement[] = [];
  for (const r of [...records].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const s of sentences(r.text)) {
      if (VALUE.test(s)) out.push({ id: r.id, date: r.date, text: s, kind: 'value' });
      else if (CONSTRAINT.test(s)) out.push({ id: r.id, date: r.date, text: s, kind: 'constraint' });
      else if (WISH.test(s)) out.push({ id: r.id, date: r.date, text: s, kind: 'wish' });
    }
  }
  return out;
}

// ───────── AI の文の検証(断定・評価をしない) ─────────

/** 「あなたはこういう人」の断定、性格・能力の評価、変化の良し悪しの評価 */
export const JUDGEMENT = /あなたは[^。]{0,16}(人|タイプ|性格)(です|だ)|本当は|心の底|内心|性格|才能|向いている|向いていない|成長し|成長です|後退|退化|正解|不正解|良くなっ|悪くなっ|改善し|悪化|すべき|しなさい/;
export const isJudgemental = (s: string) => JUDGEMENT.test(s);
