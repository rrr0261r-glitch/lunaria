// AI の返答から JSON を取り出す(コードフェンスや前後の文章に耐える)
export function extractJson(raw: string): unknown | null {
  const t = raw.trim();
  if (!t) return null;
  const tryParse = (s: string) => {
    try { return JSON.parse(s); } catch { return undefined; }
  };
  const direct = tryParse(t.replace(/^```(?:json)?\s*|\s*```$/g, '').trim());
  if (direct !== undefined) return direct;
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    const sub = tryParse(t.slice(a, b + 1));
    if (sub !== undefined) return sub;
  }
  return null;
}
