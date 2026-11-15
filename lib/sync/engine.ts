// Phase 5: Journal / Reflect / 仮説 / 保留への考え の同期エンジン(端末 ⇄ Supabase)。
//
// 手順(コレクションごと): クラウドの自分の行を読む → 端末と突き合わせる → 新しい方を残す
//   ・端末にだけある / 端末の方が新しい → クラウドへ upsert(idempotency_key で重複しない)
//   ・クラウドにだけある(削除済みを除く)→ 端末へ復元
//   ・クラウドの方が新しい → 端末を更新(Journal は書き換え前の版を履歴に残す)
//   ・同じ時刻 → 何もしない(何度同期しても結果は同じ)
// 端末への書き込みは、すべての読み込みと突き合わせが成功してから行う。失敗しても端末の記録は消えない。
// DB 側でも keep_newer トリガーで、古い版による上書き(訂正・削除の巻き戻り)を防いでいる。

import { listNotes, noteKey, readLog, type JournalNote, type JournalRevision } from '@/lib/journal/store';
import type { ReflectEntry } from '@/lib/history/model';
import type { Hypothesis } from '@/lib/history/hypotheses';
import { hypStore, reflectStore, revisitStore, type Revisit } from '@/lib/history/store';
import type { Result } from '@/lib/mvp/types';
import type { Store } from '@/lib/account/scope';

export type SyncTable = 'journal_entries' | 'journal_revisions' | 'reflect_entries' | 'history_hypotheses' | 'held_revisits';
export type Row = Record<string, unknown> & { idempotency_key: string; client_updated_at?: string | null; status?: string };

export interface Remote {
  select(table: SyncTable): Promise<Result<Row[]>>;
  upsert(table: SyncTable, rows: Row[], ignoreDuplicates?: boolean): Promise<Result<true>>;
}

export interface SyncReport { pushed: number; restored: number; updated: number }

const t = (s: unknown) => { const n = Date.parse(String(s ?? '')); return Number.isNaN(n) ? 0 : n; };
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const nowIso = () => new Date().toISOString();

interface Plan<L> { push: Row[]; write: L[] }

/** 端末とクラウドを突き合わせる(副作用なし) */
export function plan<L>(locals: L[], cloud: Row[], o: {
  key: (l: L) => string; at: (l: L) => string; toRow: (l: L) => Row; fromRow: (r: Row, local: L | undefined) => L | null;
}): Plan<L> {
  const byKey = new Map(cloud.map(r => [r.idempotency_key, r]));
  const push: Row[] = [], write: L[] = [];
  const seen = new Set<string>();
  for (const l of locals) {
    const k = o.key(l); seen.add(k);
    const c = byKey.get(k);
    if (!c || t(o.at(l)) > t(c.client_updated_at)) push.push(o.toRow(l));
    else if (t(c.client_updated_at) > t(o.at(l))) { const v = o.fromRow(c, l); if (v) write.push(v); }
  }
  for (const c of cloud) {
    if (seen.has(c.idempotency_key) || c.status === 'deleted') continue;
    const v = o.fromRow(c, undefined);
    if (v) write.push(v);
  }
  return { push, write };
}

async function pushAll(remote: Remote, table: SyncTable, rows: Row[], ignoreDuplicates = false): Promise<Result<true>> {
  for (let i = 0; i < rows.length; i += 200) {
    const r = await remote.upsert(table, rows.slice(i, i + 200), ignoreDuplicates);
    if (!r.ok) return r;
  }
  return { ok: true, data: true };
}

/** キーの順序に左右されない JSON(jsonb はキーを並べ替えるため) */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map(k => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
/** 短いハッシュ(FNV-1a) */
export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
/** Journal の変更履歴のキー: 日付 + 時刻 + 内容(同じ時刻の別の編集も区別し、端末が違っても同じ版は同じキー) */
export const revisionKey = (date: string, rev: JournalRevision) => `${date}:${rev.at}:${fnv(canonical(rev))}`;

const unionBy = <T>(a: T[], b: T[], k: (x: T) => string) => { const m = new Map<string, T>(); for (const x of [...a, ...b]) if (!m.has(k(x))) m.set(k(x), x); return [...m.values()]; };

export async function syncRecords(st: Store, remote: Remote): Promise<Result<SyncReport>> {
  // 1) すべて読む(どれか失敗したら、端末には何も書かずに終える)
  const tables: SyncTable[] = ['journal_entries', 'journal_revisions', 'reflect_entries', 'history_hypotheses', 'held_revisits'];
  const cloud: Partial<Record<SyncTable, Row[]>> = {};
  for (const tb of tables) {
    const r = await remote.select(tb);
    if (!r.ok) return r;
    cloud[tb] = r.data;
  }

  // 2) 突き合わせ
  type Note = { date: string; note: JournalNote };
  const notes: Note[] = listNotes(st);
  const jp = plan<Note>(notes, cloud.journal_entries!, {
    key: n => `journal:${n.date}`, at: n => String(n.note.updatedAt ?? ''),
    toRow: n => ({ idempotency_key: `journal:${n.date}`, entry_date: n.date, content: n.note, client_updated_at: (n.note.updatedAt as string) || nowIso(), status: 'confirmed' }),
    fromRow: r => {
      const date = String(r.entry_date ?? '').slice(0, 10) || r.idempotency_key.replace(/^journal:/, '');
      const c = r.content;
      if (!isDate(date) || !c || typeof c !== 'object' || Array.isArray(c)) return null;
      return { date, note: { ...(c as JournalNote), updatedAt: (c as JournalNote).updatedAt ?? String(r.client_updated_at ?? '') } };
    },
  });

  const revLocal = notes.flatMap(n => readLog(n.date, st).map(v => ({ date: n.date, rev: v })));
  const revKey = (x: { date: string; rev: JournalRevision }) => revisionKey(x.date, x.rev);
  const revCloudKeys = new Set(cloud.journal_revisions!.map(r => r.idempotency_key));
  const revPush: Row[] = revLocal.filter(x => !revCloudKeys.has(revKey(x)))
    .map(x => ({ idempotency_key: revKey(x), entry_date: x.date, client_updated_at: x.rev.at, payload: x.rev as unknown as Record<string, unknown>, status: 'archived' }));
  const localRevKeys = new Set(revLocal.map(revKey));
  const revRestore = cloud.journal_revisions!.filter(r => !localRevKeys.has(r.idempotency_key) && r.payload && typeof r.payload === 'object')
    .map(r => ({ date: String(r.entry_date ?? '').slice(0, 10), rev: r.payload as unknown as JournalRevision })).filter(x => isDate(x.date) && x.rev.at);

  const rp = plan<ReflectEntry>(reflectStore.list(st), cloud.reflect_entries!, {
    key: e => e.id, at: e => e.updatedAt,
    toRow: e => ({ idempotency_key: e.id, content: e.text, status: e.status === 'deleted' ? 'deleted' : 'confirmed', client_updated_at: e.updatedAt, payload: { at: e.at, revisions: e.revisions, relatedIds: e.relatedIds, hypothesisId: e.hypothesisId, answer: e.answer } }),
    fromRow: (r, local) => {
      const p = (r.payload ?? {}) as Record<string, unknown>;
      if (typeof r.content !== 'string') return null;
      const revs = Array.isArray(p.revisions) ? (p.revisions as ReflectEntry['revisions']) : [];
      return {
        id: r.idempotency_key, at: String(p.at ?? r.client_updated_at), updatedAt: String(r.client_updated_at), text: r.content,
        status: r.status === 'deleted' ? 'deleted' : 'active',
        revisions: unionBy(local?.revisions ?? [], revs, x => `${x.at}:${x.text}`).sort((a, b) => a.at.localeCompare(b.at)),
        relatedIds: Array.isArray(p.relatedIds) ? (p.relatedIds as string[]) : [], hypothesisId: (p.hypothesisId as string) ?? null,
        answer: (p.answer as ReflectEntry['answer']) ?? null,
      };
    },
  });

  const hp = plan<Hypothesis>(hypStore.list(st), cloud.history_hypotheses!, {
    key: h => h.id, at: h => h.updatedAt,
    toRow: h => ({
      idempotency_key: h.id, hyp_key: h.key, kind: h.kind, content: h.text, user_text: h.userText, hyp_status: h.status, evidence: h.evidence,
      client_updated_at: h.updatedAt, source_type: h.userText ? 'user_statement' : 'ai_hypothesis',
      // 却下は行を残したまま archived(確定事項として使わない)
      status: h.status === 'confirmed' ? 'confirmed' : h.status === 'held' ? 'held' : h.status === 'rejected' ? 'archived' : 'draft',
      payload: { createdAt: h.createdAt, origin: h.origin, view: h.view, linkedCard: h.linkedCard },
    }),
    fromRow: r => {
      const p = (r.payload ?? {}) as Record<string, unknown>;
      const kind = r.kind, status = r.hyp_status;
      if ((kind !== 'theme' && kind !== 'tension' && kind !== 'reflect') || !['proposed', 'confirmed', 'held', 'rejected'].includes(String(status)) || typeof r.content !== 'string') return null;
      return {
        id: r.idempotency_key, key: String(r.hyp_key), kind, text: r.content, userText: typeof r.user_text === 'string' ? r.user_text : null,
        evidence: Array.isArray(r.evidence) ? (r.evidence as Hypothesis['evidence']) : [], status: status as Hypothesis['status'],
        createdAt: String(p.createdAt ?? r.client_updated_at), updatedAt: String(r.client_updated_at),
        origin: p.origin === 'ai' ? 'ai' : 'mock', view: (p.view as Hypothesis['view']) ?? null, linkedCard: (p.linkedCard as Hypothesis['linkedCard']) ?? null,
      };
    },
  });

  const vp = plan<Revisit>(revisitStore.list(st), cloud.held_revisits!, {
    key: v => v.id, at: v => v.at,
    toRow: v => ({ idempotency_key: v.id, target_id: v.targetId, content: v.text, client_updated_at: v.at, status: 'confirmed' }),
    fromRow: r => (typeof r.content === 'string' && typeof r.target_id === 'string' ? { id: r.idempotency_key, targetId: r.target_id, at: String(r.client_updated_at), text: r.content } : null),
  });

  // 3) クラウドへ送る(重複しない upsert)
  for (const [tb, rows, ign] of [['journal_entries', jp.push, false], ['journal_revisions', revPush, true], ['reflect_entries', rp.push, false], ['history_hypotheses', hp.push, false], ['held_revisits', vp.push, true]] as [SyncTable, Row[], boolean][]) {
    const r = await pushAll(remote, tb, rows, ign);
    if (!r.ok) return r;
  }

  // 4) 端末へ反映(新しい方 / 端末に無いもの)
  let restored = 0, updated = 0;
  for (const n of jp.write) {
    const before = notes.find(x => x.date === n.date)?.note ?? null;
    if (before) {
      updated++;
      const lk = `lunaria_journal_log_v1:${n.date}`;
      const log = readLog(n.date, st);
      st.setItem(lk, JSON.stringify([...log, { at: nowIso(), source: 'sync', before, after: n.note }]));
    } else restored++;
    st.setItem(noteKey(n.date), JSON.stringify(n.note));
  }
  const byDate = new Map<string, JournalRevision[]>();
  for (const x of revRestore) byDate.set(x.date, [...(byDate.get(x.date) ?? []), x.rev]);
  for (const [date, revs] of byDate) {
    st.setItem(`lunaria_journal_log_v1:${date}`, JSON.stringify(unionBy(readLog(date, st), revs, r => revisionKey(date, r)).sort((a, b) => a.at.localeCompare(b.at))));
  }
  const applyList = <L extends { id: string }>(cur: L[], write: L[], save: (v: L[]) => boolean) => {
    if (write.length === 0) return;
    const m = new Map(cur.map(x => [x.id, x]));
    for (const w of write) { if (m.has(w.id)) updated++; else restored++; m.set(w.id, w); }
    save([...m.values()]);
  };
  applyList(reflectStore.list(st), rp.write, v => reflectStore.saveAll(v, st));
  applyList(hypStore.list(st), hp.write, v => hypStore.saveAll(v, st));
  applyList(revisitStore.list(st), vp.write, v => revisitStore.saveAll(v, st));

  return { ok: true, data: { pushed: jp.push.length + revPush.length + rp.push.length + hp.push.length + vp.push.length, restored, updated } };
}
