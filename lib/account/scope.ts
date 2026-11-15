// Phase 5: 端末データのアカウント分離。
//
// ・「いまの持ち主(scope)」は Supabase のセッションから同期的に決める。
//     本登録したユーザー(匿名でない) → そのユーザー id
//     未ログイン・匿名ログイン        → 'guest'
// ・guest の記録は従来どおりのキー(移行不要・既存の記録はそのまま guest のもの)。
// ・ユーザーの記録は `lunaria_u:<id>:` を前に付けたキーに分けて保存する。
//   ほかのユーザーのキーは、読み取り・一覧のどちらにも出さない。
// ・guest の記録を、ログインしたユーザーに自動で紐付けることはしない(adopt.ts で本人が確認して引き継ぐ)。

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export const GUEST = 'guest';
export const USER_PREFIX = 'lunaria_u:';
/** 記録(引き継ぎ・同期の対象)を持つキーの接頭辞 */
export const RECORD_PREFIXES = ['lunaria_note_', 'lunaria_journal_log_v1:', 'lunaria_mvp_draft_v1:', 'lunaria_history_v1:', 'lunaria_explore_v'];
/** 端末の記録が変わったことを知らせるイベント(同期のきっかけ) */
export const LOCAL_CHANGE_EVENT = 'lunaria:local-change';

const isRecordKey = (k: string) => RECORD_PREFIXES.some(p => k.startsWith(p));

const base = (): Store | null => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } };

let testScope: string | null = null;
/** テスト用: scope を固定する(null で解除) */
export function __setScopeForTest(s: string | null) { testScope = s; }

/** Supabase が保存しているセッション(sb-<ref>-auth-token)から、いまの持ち主を決める */
export function scopeFromStorage(st: Store | null = base()): string {
  if (!st) return GUEST;
  try {
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i);
      if (!k || !/^sb-.+-auth-token$/.test(k)) continue;
      const v = JSON.parse(st.getItem(k) || 'null');
      const user = v?.user ?? v?.currentSession?.user;
      if (user && typeof user.id === 'string' && user.id && user.is_anonymous !== true) return user.id;
    }
  } catch { /* 壊れたセッションは未ログイン扱い */ }
  return GUEST;
}

export const currentScope = (st?: Store | null) => testScope ?? scopeFromStorage(st === undefined ? base() : st);

export const userPrefix = (scope: string) => `${USER_PREFIX}${scope}:`;
export const scopedKey = (scope: string, key: string) => (scope === GUEST ? key : `${userPrefix(scope)}${key}`);

/** そのスコープに属する(接頭辞を外した)キーの一覧 */
export function keysIn(st: Store, scope: string): string[] {
  const out: string[] = [];
  const pre = userPrefix(scope);
  for (let i = 0; i < st.length; i++) {
    const k = st.key(i);
    if (!k) continue;
    if (scope === GUEST) { if (!k.startsWith(USER_PREFIX)) out.push(k); }
    else if (k.startsWith(pre)) out.push(k.slice(pre.length));
  }
  return out;
}

/**
 * いまの持ち主の保存領域。localStorage と同じ形で使える。
 * notify=true なら、記録のキーを書き換えたときに LOCAL_CHANGE_EVENT を出す(同期のきっかけ)。
 */
export function scopedStorage(scope: string = currentScope(), st: Store | null = base(), notify = true): Store {
  if (!st) {
    const m = new Map<string, string>(); // 保存できない環境では、その場限りのメモリに置く
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null, get length() { return m.size; }, clear: () => m.clear() } as Store;
  }
  const changed = (k: string) => {
    if (notify && isRecordKey(k) && typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try { window.dispatchEvent(new CustomEvent(LOCAL_CHANGE_EVENT, { detail: { key: k } })); } catch { /* 無視 */ }
    }
  };
  return {
    getItem: k => st.getItem(scopedKey(scope, k)),
    setItem: (k, v) => { st.setItem(scopedKey(scope, k), v); changed(k); },
    removeItem: k => { st.removeItem(scopedKey(scope, k)); changed(k); },
    key: i => keysIn(st, scope)[i] ?? null,
    get length() { return keysIn(st, scope).length; },
  };
}

/** そのスコープに記録が何件あるか(キーの数) */
export const recordKeyCount = (st: Store, scope: string) => keysIn(st, scope).filter(isRecordKey).length;
export { isRecordKey };
