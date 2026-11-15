// ══════════════════════════════════════════════════════
// 探索 v0 — 保存(localStorage)
//
// ExploreRepository という窓口を挟んでいるので、
// あとで Supabase に移すときは、この実装を差し替えるだけで済む。
// 保存キーに schema のバージョンを含めている。
// ══════════════════════════════════════════════════════

import { scopedStorage } from '@/lib/account/scope';
import { parseStoredSession } from './schema';
import { EXPLORE_SCHEMA_VERSION, type ExploreSession } from './types';

export interface ExploreRepository {
  list(): ExploreSession[];
  load(id: string): ExploreSession | null;
  /** 保存できたら true。容量不足などで失敗したら false(画面側で本人に知らせる) */
  save(session: ExploreSession): boolean;
  remove(id: string): void;
  removeAll(): void;
}

const PREFIX = `lunaria_explore_v${EXPLORE_SCHEMA_VERSION}`;
const INDEX_KEY = `${PREFIX}:index`;
const sessionKey = (id: string) => `${PREFIX}:s:${id}`;

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!scopedStorage();
  } catch {
    return false;
  }
}

function readIndex(): string[] {
  try {
    const raw = scopedStorage().getItem(INDEX_KEY);
    if (!raw) return [];
    const arr: unknown = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeIndex(ids: string[]) {
  scopedStorage().setItem(INDEX_KEY, JSON.stringify(ids));
}

export const localExploreRepository: ExploreRepository = {
  list() {
    if (!hasStorage()) return [];
    const out: ExploreSession[] = [];
    for (const id of readIndex()) {
      const s = this.load(id);
      if (s) out.push(s);
    }
    return out;
  },

  load(id) {
    if (!hasStorage()) return null;
    try {
      const raw = scopedStorage().getItem(sessionKey(id));
      if (!raw) return null;
      return parseStoredSession(JSON.parse(raw));
    } catch {
      return null;
    }
  },

  save(session) {
    if (!hasStorage()) return false;
    try {
      scopedStorage().setItem(sessionKey(session.id), JSON.stringify(session));
      const ids = readIndex().filter(x => x !== session.id);
      ids.unshift(session.id);
      writeIndex(ids);
      return true;
    } catch {
      return false;
    }
  },

  remove(id) {
    if (!hasStorage()) return;
    try {
      scopedStorage().removeItem(sessionKey(id));
      writeIndex(readIndex().filter(x => x !== id));
    } catch {
      /* 失敗しても画面は止めない */
    }
  },

  removeAll() {
    if (!hasStorage()) return;
    try {
      for (const id of readIndex()) scopedStorage().removeItem(sessionKey(id));
      scopedStorage().removeItem(INDEX_KEY);
    } catch {
      /* 同上 */
    }
  },
};

/** いちばん新しい「まだ終えていない」セッション */
export function latestUnfinished(repo: ExploreRepository): ExploreSession | null {
  const list = repo.list();
  for (const s of list) {
    if (!s.completedAt && (s.firstText.trim().length > 0 || s.stage !== 'entry')) return s;
  }
  return null;
}
