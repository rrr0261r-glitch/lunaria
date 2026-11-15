/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/safety-p5.test.mts
// Phase 5: アカウント分離 / 引き継ぎ / 同期エンジン / Discovery の旧データ互換 / AI の安全対策(有料APIは呼ばない)
import assert from 'node:assert/strict';
import { scopeFromStorage, scopedStorage, keysIn, GUEST, __setScopeForTest } from '../lib/account/scope.ts';
import { adoptGuest, decline, shouldAsk, guestSummary } from '../lib/account/adopt.ts';
import { syncRecords } from '../lib/sync/engine.ts';
import { writeNote, readNote, readLog, listNotes } from '../lib/journal/store.ts';
import { reflectStore, hypStore, revisitStore, loadLocal } from '../lib/history/store.ts';
import { DKINDS, DKIND_LABELS, displayKind, normalizeDraft, newDraft } from '../lib/mvp/journey.ts';
import { parseDiscovery } from '../lib/mvp/schema.ts';
import { checkRateLimit, __resetRateLimitForTest, limits } from '../lib/ai/ratelimit.ts';

let n = 0;
const t = (name: string, fn: () => void | Promise<void>) => Promise.resolve(fn()).then(() => { n++; }, e => { console.error('FAIL', name); throw e; });
function mem(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
const A = 'aaaaaaaa-0000-0000-0000-00000000000a', B = 'bbbbbbbb-0000-0000-0000-00000000000b';
const session = (id, anon = false) => JSON.stringify({ access_token: 't', user: { id, is_anonymous: anon } });

// ── 持ち主の判定 ──
await t('scope from session', () => {
  assert.equal(scopeFromStorage(mem()), GUEST);
  assert.equal(scopeFromStorage(mem({ 'sb-x-auth-token': session('anon1', true) })), GUEST, '匿名 = 未ログイン');
  assert.equal(scopeFromStorage(mem({ 'sb-x-auth-token': session(A) })), A);
  assert.equal(scopeFromStorage(mem({ 'sb-x-auth-token': '{broken' })), GUEST);
});

// ── 同一端末で A と B と未ログインの記録が混ざらない ──
await t('A/B/guest isolation on one device', () => {
  const raw = mem({ lunaria_note_2026_legacy: 'x' });
  const g = scopedStorage(GUEST, raw, false), a = scopedStorage(A, raw, false), b = scopedStorage(B, raw, false);
  writeNote('2026-11-01', { kidzuki: '未ログインの記録' }, 'calendar', g);
  writeNote('2026-11-01', { kidzuki: 'A の記録' }, 'calendar', a);
  writeNote('2026-11-02', { kidzuki: 'B の記録' }, 'calendar', b);
  assert.equal(readNote('2026-11-01', g).kidzuki, '未ログインの記録');
  assert.equal(readNote('2026-11-01', a).kidzuki, 'A の記録');
  assert.equal(readNote('2026-11-01', b), null, 'B から A・未ログインの記録は見えない');
  assert.deepEqual(listNotes(b).map(x => x.date), ['2026-11-02']);
  assert.deepEqual(listNotes(a).map(x => x.date), ['2026-11-01']);
  assert.ok(!keysIn(raw, GUEST).some(k => k.startsWith('lunaria_u:')), 'guest の一覧にアカウントのキーは出ない');
  // Reflect / 仮説 / 保留への考え / Journey 下書きも分かれる
  reflectStore.saveAll([{ id: 'ra', at: 'x', updatedAt: 'x', text: 'A の Reflect', status: 'active', revisions: [], relatedIds: [], hypothesisId: null, answer: null }], a);
  hypStore.saveAll([{ id: 'ha', key: 'theme:x', kind: 'theme', text: 'A の仮説', userText: null, evidence: [], status: 'held', createdAt: 'x', updatedAt: 'x', origin: 'mock', view: null, linkedCard: null }], a);
  revisitStore.saveAll([{ id: 'va', targetId: 'x', at: 'x', text: 'A の考え' }], a);
  a.setItem('lunaria_mvp_draft_v1:current', JSON.stringify({ ...newDraft(), messages: [{ id: 'm', role: 'user', content: 'A の Journey', at: '2026-11-01T00:00:00Z' }] }));
  const LB = loadLocal(b), LA = loadLocal(a), LG = loadLocal(g);
  assert.equal(LB.records.length, 1); assert.equal(LB.held.length, 0);
  assert.ok(LA.records.some(r => r.text === 'A の Journey') && LA.records.some(r => r.text === 'A の Reflect'));
  assert.equal(LA.held.length, 1);
  assert.ok(!LG.records.some(r => /A の/.test(r.text)));
  assert.deepEqual(reflectStore.list(b), []); assert.deepEqual(hypStore.list(b), []); assert.deepEqual(revisitStore.list(b), []);
});

// ── 未ログインの記録の引き継ぎは本人の確認が必要。上書きしない ──
await t('guest adoption needs explicit confirmation', () => {
  const raw = mem();
  const g = scopedStorage(GUEST, raw, false), a = scopedStorage(A, raw, false);
  writeNote('2026-11-01', { kidzuki: 'guest の気づき', kansha: 'guest の感謝' }, 'calendar', g);
  writeNote('2026-11-03', { kidzuki: 'guest だけの日' }, 'calendar', g);
  writeNote('2026-11-01', { kidzuki: 'A の気づき' }, 'calendar', a);
  g.setItem('lunaria_mvp_draft_v1:current', JSON.stringify({ ...newDraft(), id: 'jg', messages: [{ id: 'm', role: 'user', content: 'guest の Journey', at: 'x' }] }));
  a.setItem('lunaria_mvp_draft_v1:current', JSON.stringify({ ...newDraft(), id: 'ja' }));
  reflectStore.saveAll([{ id: 'rg', at: 'x', updatedAt: 'x', text: 'guest の Reflect', status: 'active', revisions: [], relatedIds: [], hypothesisId: null, answer: null }], g);
  assert.equal(shouldAsk(raw, GUEST), false);
  assert.equal(shouldAsk(raw, A), true);
  // ログインしただけでは、A から guest の記録は見えない
  assert.equal(readNote('2026-11-03', a), null);
  assert.equal(guestSummary(raw).journalDays, 2);
  // 断る → 尋ねない。guest の記録が増えたら再び尋ねる
  decline(raw, A);
  assert.equal(shouldAsk(raw, A), false);
  writeNote('2026-11-04', { kidzuki: 'もう1日' }, 'calendar', g);
  assert.equal(shouldAsk(raw, A), true);
  // 引き継ぐ
  const r = adoptGuest(raw, A, '2026-11-15T00:00:00Z');
  assert.ok(r.ok && r.moved > 0);
  assert.equal(readNote('2026-11-01', a).kidzuki, 'A の気づき', 'A の記録は上書きしない');
  assert.equal(readNote('2026-11-01', a).kansha, 'guest の感謝', '空いている項目だけ補う');
  assert.ok(readLog('2026-11-01', a).some(x => x.source === 'adopt' && x.guest.kidzuki === 'guest の気づき'), 'guest の版は履歴に残る');
  assert.equal(readNote('2026-11-03', a).kidzuki, 'guest だけの日');
  assert.equal(JSON.parse(a.getItem('lunaria_mvp_draft_v1:current')).id, 'ja', 'A の下書きはそのまま');
  assert.ok(JSON.parse(a.getItem('lunaria_mvp_draft_v1:archive')).some(d => d.id === 'jg'), 'guest の Journey は保管庫へ');
  assert.ok(reflectStore.list(a).some(e => e.id === 'rg'));
  // guest 側から消える → B が重ねて引き継ぐことはできない
  assert.equal(guestSummary(raw).keys, 0);
  assert.equal(shouldAsk(raw, B), false);
  assert.equal(adoptGuest(raw, B).moved, 0);
  assert.equal(adoptGuest(raw, GUEST).ok, false);
  // 保存に失敗したら guest の記録は消さない
  const raw2 = mem(); const g2 = scopedStorage(GUEST, raw2, false);
  writeNote('2026-11-01', { kidzuki: '残すべき記録' }, 'calendar', g2);
  const broken = { ...raw2, getItem: raw2.getItem, key: raw2.key, removeItem: raw2.removeItem, get length() { return raw2.length; }, setItem: (k, v) => { if (k.startsWith('lunaria_u:')) throw new Error('quota'); raw2.setItem(k, v); } };
  assert.equal(adoptGuest(broken, A).ok, false);
  assert.equal(readNote('2026-11-01', g2).kidzuki, '残すべき記録');
});

// ── 同期エンジン(偽の Supabase: user_id ごとに分け、idempotency_key で一意) ──
function fakeRemote(db, uid, fail = {}) {
  return {
    async select(table) { if (fail.select) return { ok: false, error: 'offline' }; return { ok: true, data: [...(db[table] ?? new Map()).values()].filter(r => r.user_id === uid).map(r => structuredClone(r)) }; },
    async upsert(table, rows, ign) {
      if (fail.upsert) return { ok: false, error: 'offline' };
      const m = (db[table] ??= new Map());
      for (const r of rows) {
        const k = `${uid}|${r.idempotency_key}`, prev = m.get(k);
        if (prev && ign) continue;
        // DB の keep_newer トリガーと同じ: 古い版では上書きしない
        if (prev && prev.client_updated_at && r.client_updated_at && Date.parse(r.client_updated_at) < Date.parse(prev.client_updated_at)) continue;
        m.set(k, { ...structuredClone(r), user_id: uid });
      }
      return { ok: true, data: true };
    },
  };
}
const count = (db, table) => db[table]?.size ?? 0;

await t('sync: push, restore on a new device, no duplicates', async () => {
  const db = {};
  const dev1 = scopedStorage(A, mem(), false);
  writeNote('2026-11-01', { kidzuki: '端末1の記録' }, 'calendar', dev1);
  writeNote('2026-11-01', { kidzuki: '端末1の訂正' }, 'calendar', dev1);
  reflectStore.saveAll([{ id: 'r1', at: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', text: 'Reflect の言葉', status: 'active', revisions: [], relatedIds: [], hypothesisId: null, answer: null }], dev1);
  hypStore.saveAll([{ id: 'h1', key: 'theme:仕事', kind: 'theme', text: '仮説', userText: null, evidence: [], status: 'rejected', createdAt: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', origin: 'mock', view: null, linkedCard: null }], dev1);
  revisitStore.saveAll([{ id: 'v1', targetId: 'card:d1', at: '2026-11-02T00:00:00Z', text: 'いまの考え' }], dev1);
  let r = await syncRecords(dev1, fakeRemote(db, A));
  assert.ok(r.ok); assert.equal(r.data.pushed, 6); // journal 1 + 履歴 2 + reflect + 仮説 + 考え
  assert.equal(db.history_hypotheses.get(`${A}|h1`).status, 'archived', '却下は archived として残る');
  // もう一度同期しても増えない(冪等)
  r = await syncRecords(dev1, fakeRemote(db, A));
  assert.equal(r.data.pushed, 0);
  assert.deepEqual(['journal_entries', 'journal_revisions', 'reflect_entries', 'history_hypotheses', 'held_revisits'].map(x => count(db, x)), [1, 2, 1, 1, 1]);
  // 新しい端末で復元
  const dev2 = scopedStorage(A, mem(), false);
  r = await syncRecords(dev2, fakeRemote(db, A));
  assert.ok(r.ok); assert.equal(r.data.pushed, 0);
  assert.equal(readNote('2026-11-01', dev2).kidzuki, '端末1の訂正');
  assert.equal(readLog('2026-11-01', dev2).length, 2, '変更履歴も復元');
  assert.equal(reflectStore.list(dev2)[0].text, 'Reflect の言葉');
  assert.equal(hypStore.list(dev2)[0].status, 'rejected', '却下の状態も復元(再提案されない)');
  assert.equal(revisitStore.list(dev2)[0].text, 'いまの考え');
  // B は A のクラウドの記録を受け取らない
  const devB = scopedStorage(B, mem(), false);
  await syncRecords(devB, fakeRemote(db, B));
  assert.equal(listNotes(devB).length, 0); assert.equal(reflectStore.list(devB).length, 0);
});

await t('sync: corrections and deletions converge (newer wins both ways)', async () => {
  const db = {};
  const d1 = scopedStorage(A, mem(), false), d2 = scopedStorage(A, mem(), false);
  const e = { id: 'r1', at: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', text: '最初', status: 'active', revisions: [], relatedIds: [], hypothesisId: null, answer: null };
  reflectStore.saveAll([e], d1);
  await syncRecords(d1, fakeRemote(db, A)); await syncRecords(d2, fakeRemote(db, A));
  // 端末2で訂正 → 端末1へ
  reflectStore.saveAll([{ ...e, text: '訂正', updatedAt: '2026-11-03T00:00:00Z', revisions: [{ at: '2026-11-03T00:00:00Z', text: '最初' }] }], d2);
  await syncRecords(d2, fakeRemote(db, A)); await syncRecords(d1, fakeRemote(db, A));
  assert.equal(reflectStore.list(d1)[0].text, '訂正'); assert.equal(reflectStore.list(d1)[0].revisions.length, 1);
  // 端末1で削除 → 端末2へ。古い版の再送で復活しない
  reflectStore.saveAll([{ ...reflectStore.list(d1)[0], status: 'deleted', updatedAt: '2026-11-04T00:00:00Z' }], d1);
  await syncRecords(d1, fakeRemote(db, A));
  await fakeRemote(db, A).upsert('reflect_entries', [{ idempotency_key: 'r1', content: '訂正', status: 'confirmed', client_updated_at: '2026-11-03T00:00:00Z' }]);
  await syncRecords(d2, fakeRemote(db, A));
  assert.equal(reflectStore.list(d2)[0].status, 'deleted');
  assert.ok(!loadLocal(d2).records.some(r => r.id === 'reflect:r1'), '削除は履歴にも出ない');
  // Journal: 古い端末の版はクラウドの新しい版を上書きしない。端末側が古ければ更新して前の版を履歴へ
  writeNote('2026-11-05', { kidzuki: '新' }, 'calendar', d1);
  d2.setItem('lunaria_note_2026-11-05', JSON.stringify({ kidzuki: '古', updatedAt: '2000-01-01T00:00:00Z' }));
  await syncRecords(d1, fakeRemote(db, A)); await syncRecords(d2, fakeRemote(db, A));
  assert.equal(readNote('2026-11-05', d2).kidzuki, '新');
  assert.ok(readLog('2026-11-05', d2).some(x => x.source === 'sync' && x.before.kidzuki === '古'));
});

await t('sync: network failure keeps local data, retry succeeds, no duplicates', async () => {
  const db = {};
  const d = scopedStorage(A, mem(), false);
  writeNote('2026-11-06', { kidzuki: 'オフラインで書いた' }, 'calendar', d);
  let r = await syncRecords(d, fakeRemote(db, A, { select: true }));
  assert.equal(r.ok, false); assert.equal(readNote('2026-11-06', d).kidzuki, 'オフラインで書いた');
  r = await syncRecords(d, fakeRemote(db, A, { upsert: true }));
  assert.equal(r.ok, false); assert.equal(count(db, 'journal_entries'), 0);
  r = await syncRecords(d, fakeRemote(db, A));
  assert.ok(r.ok); assert.equal(count(db, 'journal_entries'), 1);
  r = await syncRecords(d, fakeRemote(db, A));
  assert.equal(count(db, 'journal_entries'), 1); assert.equal(count(db, 'journal_revisions'), 1);
});

await t('sync: jsonb key reordering does not cause re-push', async () => {
  const { canonical, revisionKey } = await import('../lib/sync/engine.ts');
  assert.equal(canonical({ b: 1, a: { d: 2, c: [1, { f: 1, e: 2 }] } }), canonical({ a: { c: [1, { e: 2, f: 1 }], d: 2 }, b: 1 }));
  const db = {};
  const d1 = scopedStorage(A, mem(), false);
  writeNote('2026-11-07', { kidzuki: 'x', kansha: 'y' }, 'calendar', d1);
  await syncRecords(d1, fakeRemote(db, A));
  // DB(jsonb)がキーの順序を変えた形で返す
  for (const r of db.journal_revisions.values()) r.payload = Object.fromEntries(Object.entries(r.payload).reverse());
  const d2 = scopedStorage(A, mem(), false);
  await syncRecords(d2, fakeRemote(db, A));
  const again = await syncRecords(d2, fakeRemote(db, A));
  assert.equal(again.data.pushed, 0); assert.equal(count(db, 'journal_revisions'), 1);
  assert.equal(revisionKey('2026-11-07', readLog('2026-11-07', d2)[0]), [...db.journal_revisions.values()][0].idempotency_key);
});

// ── Discovery: 正式名称と旧データ互換 ──
await t('discovery labels + legacy data', () => {
  assert.deepEqual(DKINDS.map(k => DKIND_LABELS[k]), ['願い', '制約', '詰み', '天秤', '空白']);
  assert.equal(DKIND_LABELS.possibility, '空白'); assert.equal(displayKind('possibility'), 'unconfirmed');
  // 旧データ(possibility を含む下書き)はそのまま読め、保存値は変わらない
  const old = normalizeDraft({ id: 'j_old', discovery: [{ id: 'd1', kind: 'possibility', text: '旧カード', origin: 'ai_hypothesis', source: 'ai_hypothesis', quote: null, messageId: null, status: 'draft', edited: false }] });
  assert.equal(old.discovery[0].kind, 'possibility');
  assert.equal(DKIND_LABELS[old.discovery[0].kind], '空白');
  // AI が旧 ID を返しても受け付け、空白の仮説にする。天秤も受け付ける
  const r = parseDiscovery({ items: [{ kind: 'possibility', text: 'x', origin: 'statement', quote: 'x' }, { kind: 'tradeoff', text: '安定と挑戦', origin: 'ai_hypothesis' }] }, 'x');
  assert.ok(r.ok); assert.equal(r.data[0].kind, 'unconfirmed'); assert.equal(r.data[0].origin, 'ai_hypothesis'); assert.equal(r.data[1].kind, 'tradeoff');
  assert.equal(parseDiscovery({ items: [{ kind: 'stuck', text: 'x' }] }, 'x').ok, false);
});

// ── 回数制限 ──
await t('rate limit per user', async () => {
  __resetRateLimitForTest();
  const env = { AI_LIMIT_PER_MINUTE: '3', AI_LIMIT_PER_HOUR: '5', AI_LIMIT_PER_DAY: '8' };
  const none = async () => null;
  let now = 1_000_000_000_000;
  for (let i = 0; i < 3; i++) assert.equal((await checkRateLimit('u1', 't', { now, count: none, env })).ok, true);
  const r = await checkRateLimit('u1', 't', { now, count: none, env });
  assert.equal(r.ok, false); assert.equal(r.window, 'minute'); assert.ok(r.retryAfter >= 1);
  assert.equal((await checkRateLimit('u2', 't', { now, count: none, env })).ok, true, '別ユーザーは別枠');
  now += 61_000;
  assert.equal((await checkRateLimit('u1', 't', { now, count: none, env })).ok, true);
  assert.equal((await checkRateLimit('u1', 't', { now, count: none, env })).ok, true);
  now += 61_000;
  assert.equal((await checkRateLimit('u1', 't', { now, count: none, env })).window, 'hour');
  // DB の回数(ほかのサーバーでの呼び出しも含む)でも止まる
  __resetRateLimitForTest();
  const r2 = await checkRateLimit('u3', 't', { now, count: async () => 5, env });
  assert.equal(r2.ok, false); assert.equal(r2.window, 'hour');
  assert.deepEqual(limits({}), { minute: 6, hour: 40, day: 150 });
  assert.deepEqual(limits({ AI_LIMIT_PER_HOUR: 'abc' }).hour, 40);
});

// ── AI ルート: サイズ・認証・回数制限・タイムアウト・不正応答・ログ(偽クライアント。有料APIは呼ばない) ──
await t('ai route safety', async () => {
  delete process.env.MVP_MOCK; delete process.env.EXPLORE_MOCK; delete process.env.LUNARIA_AI_MODE;
  process.env.OPENAI_API_KEY = '';
  const { POST } = await import('../app/api/mvp/ai/route.ts');
  const mood = await import('../app/api/analyze-mood/route.ts');
  const refl = await import('../app/api/reflection/route.ts');
  const call = async (body, headers = {}) => { const res = await POST(new Request('http://x/api/mvp/ai', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })); return { status: res.status, body: await res.json(), headers: res.headers }; };
  const ok = { action: 'explore_turn', context: { messages: [{ role: 'user', content: '転職するか迷っている' }] } };
  // モック(キーなし): ログイン不要・回数制限なし
  for (let i = 0; i < 10; i++) assert.equal((await call(ok)).status, 200);
  assert.equal((await call(ok)).body.mock, true);
  // 入力サイズ
  assert.equal((await call(JSON.stringify({ action: 'explore_turn', context: { messages: [{ role: 'user', content: 'あ'.repeat(40000) }] } }))).status, 413);
  assert.equal((await call('{not json')).status, 400);
  assert.equal((await call({ action: 'explore_turn', context: { messages: [{ role: 'user', content: 'x'.repeat(5000) }] } })).status, 400);
  const m = await mood.POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ text: '少し疲れた' }) }));
  assert.equal(m.status, 200); assert.equal((await m.json()).mock, true);
  assert.equal((await mood.POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ text: 'x'.repeat(30000) }) }))).status, 413);
  assert.equal((await refl.POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ star: 'x', entries: Array(40).fill({ date: '2026-11-01' }) }) }))).status, 400);

  // 実API モード(偽クライアント + 偽のトークン確認)
  process.env.OPENAI_API_KEY = 'sk-test-not-real';
  process.env.AI_LIMIT_PER_MINUTE = '3';
  const { __setClientForTest } = await import('../lib/ai/openai.ts');
  const { __setVerifyForTest } = await import('../lib/ai/guard.ts');
  const { __setCountForTest } = await import('../lib/ai/gate.ts');
  __resetRateLimitForTest();
  __setCountForTest(async () => null);
  __setVerifyForTest(tok => (tok === 'good-a' ? { ok: true, userId: 'ua', token: tok } : tok === 'good-b' ? { ok: true, userId: 'ub', token: tok } : { ok: false, status: 401 }));
  let calls = 0; let mode = 'ok';
  __setClientForTest({ responses: { create: async () => {
    calls++;
    if (mode === 'hang') return new Promise(() => {});
    if (mode === 'garbage') return { output: [], output_text: 'これはJSONではない 転職するか迷っている' };
    if (mode === 'twoq') return { output: [], output_text: JSON.stringify({ intent: '知りたいので確認します', question: 'どう？なぜ？' }) };
    return { output: [], output_text: JSON.stringify({ intent: 'いまの気持ちを知りたいので', question: 'いちばん気になるのは何ですか？' }), usage: { input_tokens: 1, output_tokens: 1 } };
  } } });
  const logs = []; const orig = { info: console.info, error: console.error, log: console.log, warn: console.warn };
  for (const k of Object.keys(orig)) console[k] = (...a) => logs.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  try {
    assert.equal((await call(ok)).status, 401, 'ログインなしは通さない');
    assert.equal((await call(ok, { authorization: 'Bearer bad' })).status, 401);
    assert.equal(calls, 0);
    for (let i = 0; i < 3; i++) assert.equal((await call(ok, { authorization: 'Bearer good-a' })).status, 200);
    const lim = await call(ok, { authorization: 'Bearer good-a' });
    assert.equal(lim.status, 429); assert.equal(lim.body.error, 'rate_limited'); assert.ok(Number(lim.headers.get('retry-after')) >= 1);
    assert.equal(calls, 3, '上限を超えた呼び出しは AI に届かない');
    // 不正な入力は回数を消費しない
    __resetRateLimitForTest();
    for (let i = 0; i < 5; i++) assert.equal((await call({ action: 'nope', context: {} }, { authorization: 'Bearer good-b' })).status, 400);
    assert.equal((await call(ok, { authorization: 'Bearer good-b' })).status, 200);
    // 不正な応答
    mode = 'garbage';
    let r = await call(ok, { authorization: 'Bearer good-b' });
    assert.equal(r.status, 502); assert.equal(JSON.stringify(r.body).includes('転職'), false, '応答の中身を返さない');
    mode = 'twoq';
    r = await call(ok, { authorization: 'Bearer good-b' });
    assert.equal(r.status, 502); assert.equal(r.body.error, 'invalid_ai_response');
    // タイムアウト
    mode = 'hang'; process.env.AI_TIMEOUT_MS = '50';
    __resetRateLimitForTest();
    const t0 = Date.now();
    r = await call(ok, { authorization: 'Bearer good-a' });
    assert.equal(r.status, 504); assert.ok(Date.now() - t0 < 3000, '打ち切られる');
  } finally {
    for (const k of Object.keys(orig)) console[k] = orig[k];
    __setClientForTest(null); __setVerifyForTest(null); __setCountForTest(undefined);
    process.env.OPENAI_API_KEY = ''; delete process.env.AI_LIMIT_PER_MINUTE; delete process.env.AI_TIMEOUT_MS;
  }
  assert.ok(logs.length > 0);
  assert.ok(!logs.some(l => /転職|迷っている|sk-test|good-a|Bearer/.test(l)), 'ログに記録の本文・キー・トークンを出さない: ' + logs.filter(l => /転職|sk-|Bearer/.test(l)).join(' | '));
});

__setScopeForTest(null);
console.log(`safety p5 unit tests passed (${n})`);
