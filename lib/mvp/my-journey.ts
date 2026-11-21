// My Journey の「変化を見つける」部分(純粋関数)。
// ・本人の言葉だけを使う(AIの質問・要約・仮説は混ぜない)。決まったルールで選び、AIは呼ばない。
// ・評価しない(良くなった/成長した などの判定はしない)。並べて見せるだけ。
import type { Draft, JourneySummary } from './journey';

export interface Words { at: string; text: string; from: string }

/** その旅で本人が書いた言葉(時間順) */
export function ownWords(d: Draft): Words[] {
  const out: Words[] = d.messages.filter(m => m.role === 'user' && m.content.trim()).map(m => ({ at: m.at, text: m.content.trim(), from: 'Explore' }));
  for (const r of d.reflections) {
    const t = [r.feeling, r.discovery, r.result].map(x => x?.trim()).find(Boolean);
    if (t) out.push({ at: r.at, text: t, from: '振り返り' });
  }
  for (const h of d.hearts ?? []) if (h.status === 'confirmed' && h.source === 'user_statement' && !h.from) out.push({ at: h.at, text: h.text, from: 'Compass' });
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** 「あのときの言葉 → いまの言葉」。1つしか無ければ now は null */
export function thenAndNow(d: Draft): { then: Words | null; now: Words | null } {
  const w = ownWords(d);
  if (w.length === 0) return { then: null, now: null };
  const then = w[0], last = w[w.length - 1];
  return { then, now: last !== then && last.text !== then.text ? last : null };
}

const norm = (t: string) => t.trim().replace(/\s+/g, '');

/** 複数の旅で本人が大切にした同じ言葉(Compass で確かめたもの)。古い旅から順 */
export function recurringHearts(list: JourneySummary[]): { text: string; journeys: { id: string; startedAt: string }[] }[] {
  const m = new Map<string, { text: string; journeys: { id: string; startedAt: string }[] }>();
  for (const s of list) {
    for (const t of new Set(s.hearts.map(norm).filter(Boolean))) {
      const e = m.get(t) ?? { text: s.hearts.find(h => norm(h) === t)!.trim(), journeys: [] };
      e.journeys.push({ id: s.id, startedAt: s.startedAt });
      m.set(t, e);
    }
  }
  return [...m.values()].filter(e => e.journeys.length >= 2)
    .map(e => ({ ...e, journeys: e.journeys.sort((a, b) => a.startedAt.localeCompare(b.startedAt)) }));
}

/** すべての旅の「こころが動くこと」(重複なし・新しい旅から) */
export function allHearts(list: JourneySummary[]): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const s of [...list].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) for (const h of s.hearts) { const k = norm(h); if (k && !seen.has(k)) { seen.add(k); out.push(h.trim()); } }
  return out;
}

/** 表示用の日付(YYYY/MM/DD)と月(YYYY年M月) */
export const ymd = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).replace(/-/g, '/') : '');
export const ym = (iso: string) => `${iso.slice(0, 4)}年${Number(iso.slice(5, 7))}月`;
