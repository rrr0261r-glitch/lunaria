// Phase 5: 未ログイン(guest)で書いた記録を、ログインしたアカウントへ「本人が確認して」引き継ぐ。
//
// ・自動では引き継がない。画面で本人が「引き継ぐ」を選んだときだけ adoptGuest() を呼ぶ。
// ・アカウント側にすでにある記録は上書きしない(同じ日の Journal は、空の項目だけを補い、両方の版を履歴に残す)。
// ・引き継ぎに成功した guest の記録は、この端末の guest 領域から消す(別のアカウントが重ねて引き継げないように)。
// ・「引き継がない」を選んだら、その時点の件数を覚えておき、guest の記録が増えたときだけ再び尋ねる。

import { GUEST, RECORD_PREFIXES, keysIn, scopedKey, isRecordKey, type Store } from './scope';

const DECISION_KEY = 'lunaria_account_v1:guest_decision';

export interface GuestSummary { keys: number; journalDays: number; journeys: number; reflects: number; hypotheses: number }

const parse = <T>(v: string | null, fb: T): T => { try { return v ? (JSON.parse(v) as T) : fb; } catch { return fb; } };
const arr = <T>(v: string | null): T[] => { const x = parse<unknown>(v, []); return Array.isArray(x) ? (x as T[]) : []; };

export function guestSummary(st: Store): GuestSummary {
  const ks = keysIn(st, GUEST).filter(isRecordKey);
  const get = (k: string) => st.getItem(k);
  const draft = parse<{ messages?: unknown[] } | null>(get('lunaria_mvp_draft_v1:current'), null);
  return {
    keys: ks.length,
    journalDays: ks.filter(k => /^lunaria_note_\d{4}-\d{2}-\d{2}$/.test(k)).length,
    journeys: (draft && (draft.messages?.length ?? 0) > 0 ? 1 : 0) + arr(get('lunaria_mvp_draft_v1:archive')).length,
    reflects: arr<{ status?: string }>(get('lunaria_history_v1:reflect')).filter(e => e.status !== 'deleted').length,
    hypotheses: arr(get('lunaria_history_v1:hypotheses')).length,
  };
}

export type Decision = { decision: 'adopted' | 'declined'; at: string; guestKeys: number };
export const readDecision = (st: Store, scope: string) => parse<Decision | null>(st.getItem(scopedKey(scope, DECISION_KEY)), null);

/** 引き継ぎを尋ねるべきか(ログイン中・guest に記録がある・未回答、または断ったあとに guest の記録が変わった) */
export function shouldAsk(st: Store, scope: string): boolean {
  if (scope === GUEST) return false;
  const n = guestSummary(st).keys;
  if (n === 0) return false;
  const d = readDecision(st, scope);
  return !d || (d.decision === 'declined' && d.guestKeys !== n) || d.decision === 'adopted';
}

export function decline(st: Store, scope: string, at = new Date().toISOString()) {
  st.setItem(scopedKey(scope, DECISION_KEY), JSON.stringify({ decision: 'declined', at, guestKeys: guestSummary(st).keys }));
}

type Rec = Record<string, unknown> & { id?: string; updatedAt?: string };
const unionById = (a: Rec[], b: Rec[]) => {
  const m = new Map<string, Rec>();
  for (const x of [...a, ...b]) {
    const id = typeof x?.id === 'string' ? x.id : JSON.stringify(x);
    const prev = m.get(id);
    if (!prev || String(x.updatedAt ?? '') > String(prev.updatedAt ?? '')) m.set(id, x);
  }
  return [...m.values()];
};
const filled = (v: unknown) => !(v === undefined || v === null || (typeof v === 'string' && v.trim() === ''));

/** 1つのキーを、アカウント側の値を壊さずに合わせる。戻り値はアカウント側に書く値(null なら書かない) */
function mergeValue(key: string, guestV: string, userV: string | null, at: string): string | null {
  if (userV === null) return guestV;
  if (/^lunaria_note_\d{4}-\d{2}-\d{2}$/.test(key)) {
    const g = parse<Rec>(guestV, {}), u = parse<Rec>(userV, {});
    const merged: Rec = { ...u };
    for (const [k, v] of Object.entries(g)) if (!filled(merged[k]) && filled(v)) merged[k] = v;
    return JSON.stringify({ ...merged, updatedAt: at });
  }
  if (key.startsWith('lunaria_journal_log_v1:')) {
    return JSON.stringify(unionById(arr<Rec>(userV), arr<Rec>(guestV)).sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? ''))));
  }
  if (key === 'lunaria_mvp_draft_v1:archive' || /^lunaria_history_v1:(reflect|hypotheses|revisits)$/.test(key) || key.endsWith(':index')) {
    return JSON.stringify(unionById(arr<Rec>(userV), arr<Rec>(guestV)));
  }
  return null; // そのほか(下書き等)はアカウント側を優先
}

/**
 * guest の記録をアカウントへ引き継ぐ。アカウント側の記録は消さない・上書きしない。
 * 成功したら guest 側の記録を消し、件数を返す。途中で失敗したら guest 側は消さない。
 */
export function adoptGuest(st: Store, scope: string, at = new Date().toISOString()): { ok: boolean; moved: number } {
  if (scope === GUEST) return { ok: false, moved: 0 };
  const keys = keysIn(st, GUEST).filter(isRecordKey);
  try {
    for (const k of keys) {
      const g = st.getItem(k);
      if (g === null) continue;
      const uk = scopedKey(scope, k);
      const u = st.getItem(uk);
      // Journey の「いま」の下書き: アカウント側にもあれば、guest の方を保管庫へ(どちらも消さない)
      if (k === 'lunaria_mvp_draft_v1:current' && u !== null) {
        const ak = scopedKey(scope, 'lunaria_mvp_draft_v1:archive');
        const ga = parse<Rec | null>(g, null);
        if (ga) st.setItem(ak, JSON.stringify(unionById(arr<Rec>(st.getItem(ak)), [{ ...ga, pausedAt: (ga.pausedAt as string) ?? at }])));
        continue;
      }
      const v = mergeValue(k, g, u, at);
      if (v !== null) st.setItem(uk, v);
      // 同じ日の Journal を合わせたときは、guest の版を履歴に残す
      if (u !== null && /^lunaria_note_\d{4}-\d{2}-\d{2}$/.test(k)) {
        const lk = scopedKey(scope, `lunaria_journal_log_v1:${k.slice('lunaria_note_'.length)}`);
        st.setItem(lk, JSON.stringify([...arr<Rec>(st.getItem(lk)), { at, source: 'adopt', before: parse(u, null), after: parse(v, null), guest: parse(g, null) }]));
      }
    }
  } catch {
    return { ok: false, moved: 0 }; // 容量不足など。guest 側は残す
  }
  for (const k of keys) st.removeItem(k);
  st.setItem(scopedKey(scope, DECISION_KEY), JSON.stringify({ decision: 'adopted', at, guestKeys: keys.length }));
  return { ok: true, moved: keys.length };
}

export { RECORD_PREFIXES };
