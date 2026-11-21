// My Journey: 端末の Journey(いま / 保管庫)と、クラウドの Journey を合わせる。
//
// ・同じ Journey は同じ id(= クラウドの idempotency_key)。一覧でも保存でも1件にまとめる(重複しない)。
// ・どちらも消さない。両方で別々に変わっていたら、新しい方を本体にし、もう一方は「この端末の版」として保管庫に残す。
// ・クラウドから取り寄せた Journey は、この端末の控え(最近の CACHE_MAX 件)に置く → オフラインでも見返せる。
// ・判断の部分は純粋関数(テストしやすい)。保存は drafts / scopedStorage 経由(アカウントごとに分かれる)。
import { drafts } from './repository';
import { scopedStorage } from '@/lib/account/scope';
import { hasContent, journeySummary, newDraft, normalizeDraft, uid, type Draft, type JourneySummary } from './journey';

export const CURRENT = 'current';
export const ARCHIVE = 'archive';
/** 引き継ぎ(adopt)の対象にしない接頭辞。同期の状態やクラウドの控えはアカウントごとに作り直せるため */
const CLOUD_PREFIX = 'lunaria_mvp_cloud_v1:';
export const CACHE_MAX = 10;

/** クラウドの一覧の1行(journeys の summary 部分) */
export interface CloudSummaryRow { key: string; status: string; updatedAt: string; clientUpdatedAt: string | null; summary: JourneySummary | null }

export type Where = 'current' | 'archive' | 'cache' | 'cloud';
export interface JourneyEntry {
  id: string; summary: JourneySummary; where: Where;
  /** 端末に全体がある(オフラインでも開ける) */
  local: boolean;
  /** クラウドにもある */
  inCloud: boolean;
  /** クラウドの方が新しい(別の端末で進めた)。開くときに取り込む */
  newerInCloud?: boolean;
}

// ── 純粋関数 ──

const newer = (a: string | null | undefined, b: string | null | undefined) => String(a ?? '') > String(b ?? '');

/** 一覧を作る。同じ id は1件(端末の全体があればそれを優先、要約は新しい方) */
export function mergeIndex(current: Draft | null, archive: Draft[], cache: Draft[], cloud: CloudSummaryRow[]): JourneyEntry[] {
  const m = new Map<string, JourneyEntry>();
  const put = (d: Draft, where: Where) => {
    if (!hasContent(d)) return;
    const prev = m.get(d.id);
    if (prev && prev.local && !newer(d.updatedAt, prev.summary.updatedAt)) return;
    m.set(d.id, { id: d.id, summary: journeySummary(d), where, local: true, inCloud: prev?.inCloud ?? false });
  };
  if (current) put(current, 'current');
  for (const a of archive) put(a, 'archive');
  for (const c of cache) if (!m.has(c.id)) put(c, 'cache');
  for (const r of cloud) {
    if (!r.summary || r.status === 'deleted') continue;
    const prev = m.get(r.key);
    if (!prev) { m.set(r.key, { id: r.key, summary: { ...r.summary, id: r.key }, where: 'cloud', local: false, inCloud: true }); continue; }
    prev.inCloud = true;
    if (!newer(r.clientUpdatedAt ?? r.updatedAt, prev.summary.updatedAt)) continue;
    // クラウドの方が新しい(別の端末で進めた・完了にした): 要約はクラウドのものを見せ、開くときに取り込む
    if (prev.where === 'cache') m.set(r.key, { ...prev, summary: { ...r.summary, id: r.key }, local: false, where: 'cloud' });
    else m.set(r.key, { ...prev, summary: { ...r.summary, id: r.key }, newerInCloud: true });
  }
  const rank = (e: JourneyEntry) => (e.where === 'current' ? 0 : 1);
  return [...m.values()].sort((a, b) => rank(a) - rank(b) || b.summary.startedAt.localeCompare(a.summary.startedAt));
}

export type ReconcileAction = 'keep_local' | 'take_cloud' | 'conflict';

/**
 * 端末とクラウドの同じ Journey を合わせる。
 * lastSynced = この端末が最後にクラウドへ送れた版(updatedAt)。それより後に端末で変えた分は「未送信」。
 */
export function reconcile(local: Draft, cloud: Draft, lastSynced: string | null): { action: ReconcileAction; main: Draft; copy: Draft | null } {
  if (!newer(cloud.updatedAt, local.updatedAt)) return { action: 'keep_local', main: local, copy: null };
  const unsent = newer(local.updatedAt, lastSynced);
  if (!unsent) return { action: 'take_cloud', main: cloud, copy: null };
  // 両方で変わっていた: クラウド(新しい方)を本体に。端末の版は別の id で保管庫に残す(消さない)
  const at = new Date().toISOString();
  const copy: Draft = { ...local, id: uid('j'), pausedAt: local.pausedAt ?? at, updatedAt: at, conflictOf: local.id };
  return { action: 'conflict', main: cloud, copy };
}

/** 控え: 最近開いたものから CACHE_MAX 件まで(同じ id は新しい方) */
export function pruneCache(list: (Draft & { cachedAt?: string })[], max = CACHE_MAX) {
  const m = new Map<string, Draft & { cachedAt?: string }>();
  for (const d of list) { const p = m.get(d.id); if (!p || newer(d.cachedAt, p.cachedAt)) m.set(d.id, d); }
  return [...m.values()].sort((a, b) => String(b.cachedAt ?? '').localeCompare(String(a.cachedAt ?? ''))).slice(0, max);
}

/** 「いま」の Journey を入れ替える(今の中身は保管庫へ。消さない) */
export function swapIn(current: Draft | null, archive: Draft[], target: Draft, at = new Date().toISOString()): { current: Draft; archive: Draft[] } {
  const rest = archive.filter(a => a.id !== target.id);
  const keep = current && current.id !== target.id && hasContent(current) ? [{ ...current, pausedAt: current.pausedAt ?? at }] : [];
  return {
    current: { ...normalizeDraft(target), endedAt: null, endReason: null, pausedAt: null, updatedAt: at },
    archive: [...keep, ...rest],
  };
}

/** 今の Journey を終える(決めずに終える / 完了として残す)。記録は保管庫へ、新しい Journey を始める */
export function endJourney(current: Draft, archive: Draft[], reason: 'undecided' | 'completed', at = new Date().toISOString()): { ended: Draft; current: Draft; archive: Draft[] } {
  const ended: Draft = { ...current, endedAt: at, endReason: reason, pausedAt: null, updatedAt: at };
  return { ended, current: newDraft(), archive: [ended, ...archive.filter(a => a.id !== current.id)] };
}

/** 保管庫の1件を「完了」にする(いまの Journey 以外) */
export function completeArchived(archive: Draft[], id: string, at = new Date().toISOString()): { archive: Draft[]; ended: Draft | null } {
  const t = archive.find(a => a.id === id);
  if (!t) return { archive, ended: null };
  const ended: Draft = { ...t, endedAt: t.endedAt ?? at, endReason: 'completed', pausedAt: null, updatedAt: at };
  return { archive: archive.map(a => (a.id === id ? ended : a)), ended };
}

// ── 端末の保存(アカウントごと) ──

const cloudStore = () => scopedStorage(undefined, undefined, false);
const readJson = <T>(k: string, fb: T): T => { try { const v = cloudStore().getItem(CLOUD_PREFIX + k); return v ? (JSON.parse(v) as T) : fb; } catch { return fb; } };
const writeJson = (k: string, v: unknown) => { try { cloudStore().setItem(CLOUD_PREFIX + k, JSON.stringify(v)); return true; } catch { return false; } };

export const localStore = {
  current: () => { const d = drafts.load<Draft>(CURRENT); return d ? normalizeDraft(d) : null; },
  archive: () => (drafts.load<Draft[]>(ARCHIVE) ?? []).map(normalizeDraft),
  saveCurrent: (d: Draft) => drafts.save(CURRENT, d),
  saveArchive: (list: Draft[]) => drafts.save(ARCHIVE, list),
  cache: () => readJson<(Draft & { cachedAt?: string })[]>('cache', []).map(d => ({ ...normalizeDraft(d), cachedAt: d.cachedAt })),
  putCache: (d: Draft) => writeJson('cache', pruneCache([{ ...d, cachedAt: new Date().toISOString() }, ...localStore.cache()])),
  /** クラウドの一覧の控え(オフライン用) */
  index: () => readJson<{ at: string; rows: CloudSummaryRow[] } | null>('index', null),
  saveIndex: (rows: CloudSummaryRow[]) => writeJson('index', { at: new Date().toISOString(), rows }),
  syncedAt: (id: string) => readJson<Record<string, string>>('synced', {})[id] ?? null,
  markSynced: (id: string, updatedAt: string) => { const m = readJson<Record<string, string>>('synced', {}); if (newer(updatedAt, m[id])) { m[id] = updatedAt; writeJson('synced', m); } },
};

/** 端末の全体(いま・保管庫・控え)から id で探す */
export function findLocal(id: string): { draft: Draft; where: Exclude<Where, 'cloud'> } | null {
  const c = localStore.current();
  if (c?.id === id) return { draft: c, where: 'current' };
  const a = localStore.archive().find(x => x.id === id);
  if (a) return { draft: a, where: 'archive' };
  const k = localStore.cache().find(x => x.id === id);
  return k ? { draft: k, where: 'cache' } : null;
}

/**
 * クラウドの版を、端末のその Journey の置き場所に取り込む(どちらの版も消さない)。
 * ・いまの旅が別の端末で終わっていたら、保管庫へ移して新しい旅を始める
 * ・両方で変わっていたら、この端末の版を保管庫に残す
 * 戻り値: 取り込んだあとの版と置き場所。端末の方が新しければ action=keep_local(何もしない)
 */
export function applyCloudVersion(local: { draft: Draft; where: Exclude<Where, 'cloud'> }, cloud: Draft):
  { action: ReconcileAction; draft: Draft; where: Exclude<Where, 'cloud'>; ok: boolean } {
  const r = reconcile(local.draft, cloud, localStore.syncedAt(local.draft.id));
  if (r.action === 'keep_local') return { action: r.action, draft: local.draft, where: local.where, ok: true };
  let archive = localStore.archive();
  if (r.copy) archive = [r.copy, ...archive.filter(a => a.id !== r.copy!.id)];
  let where = local.where, ok = true;
  if (where === 'current' && r.main.endedAt) {
    archive = [r.main, ...archive.filter(a => a.id !== r.main.id)];
    ok = localStore.saveArchive(archive) && localStore.saveCurrent(newDraft());
    where = 'archive';
  } else if (where === 'current') {
    ok = (!r.copy || localStore.saveArchive(archive)) && localStore.saveCurrent(r.main);
  } else if (where === 'archive') {
    ok = localStore.saveArchive(archive.map(a => (a.id === r.main.id ? r.main : a)));
  } else {
    ok = (!r.copy || localStore.saveArchive(archive)) && localStore.putCache(r.main);
  }
  if (ok) localStore.markSynced(r.main.id, r.main.updatedAt);
  return { action: r.action, draft: r.main, where, ok };
}

/** My Journey から「続きから再開」: 対象を「いま」にする。保存できたら true */
export function resumeJourney(target: Draft): boolean {
  const r = swapIn(localStore.current(), localStore.archive(), target);
  return localStore.saveArchive(r.archive) && localStore.saveCurrent(r.current);
}
