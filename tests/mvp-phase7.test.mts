/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/mvp-phase7.test.mts
// Phase 2 仕上げ + Phase 3: AIモード切替 / Journal 統一保存 / 自由移動 / 別の見方 / Journal 根拠
import assert from 'node:assert/strict';
import { resolveAiMode } from '../lib/ai/mode.ts';
import { writeNote, readNote, readLog, listNotes, journalRecords, noteText, NOTE_PREFIX, LOG_PREFIX } from '../lib/journal/store.ts';
import { newDraft, normalizeDraft, stagePrereq, suggestNext, hasContent, STAGES } from '../lib/mvp/journey.ts';
import { parseJourneyPerspectives, parseInsights, parseTurn } from '../lib/mvp/schema.ts';

let n = 0;
const t = (name: string, fn: () => void | Promise<void>) => Promise.resolve(fn()).then(() => { n++; }, e => { console.error('FAIL', name); throw e; });

// ── AIモード: 課金事故を避けるため、少しでも条件が欠ければモック ──
await t('mode', () => {
  assert.deepEqual(resolveAiMode({}), { mode: 'mock', reason: 'no_key' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: '   ' }), { mode: 'mock', reason: 'no_key' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x', MVP_MOCK: '1' }), { mode: 'mock', reason: 'forced_mock' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x', EXPLORE_MOCK: '1' }), { mode: 'mock', reason: 'forced_mock' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x', LUNARIA_AI_MODE: 'MOCK' }), { mode: 'mock', reason: 'forced_mock' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x' }), { mode: 'openai', reason: 'configured' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x', LUNARIA_AI_MODE: 'openai' }), { mode: 'openai', reason: 'configured' });
  assert.deepEqual(resolveAiMode({ LUNARIA_AI_MODE: 'openai' }), { mode: 'mock', reason: 'no_key' });
  // Vercel のプレビューは、キーがあっても・openai 指定でも常にモック(本番だけ実AI)
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x', LUNARIA_AI_MODE: 'openai', VERCEL_ENV: 'preview' }), { mode: 'mock', reason: 'forced_mock' });
  assert.deepEqual(resolveAiMode({ OPENAI_API_KEY: 'sk-x', VERCEL_ENV: 'production' }), { mode: 'openai', reason: 'configured' });
});

// ── Journal: 今日と暦が互いの内容を消さない / 変更前の版を追記型で残す ──
function memStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    _m: m,
  };
}
await t('journal merge', () => {
  // 旧形式のデータ(移行不要でそのまま読める)
  const st = memStore({ [`${NOTE_PREFIX}2026-11-10`]: JSON.stringify({ kidzuki: '散歩が楽しかった', kansha: '友人' }) });
  const a = writeNote('2026-11-10', { moodX: 0.2, moodY: -0.1, moodColor: 'hsl(1,2%,3%)', moodText: '少し疲れた' }, 'today', st);
  assert.equal(a.kidzuki, '散歩が楽しかった'); // 暦の内容が残る
  assert.equal(a.moodText, '少し疲れた');
  const b = writeNote('2026-11-10', { kidzuki: '早く寝る', emotion: undefined, karada: '' }, 'calendar', st);
  assert.equal(b.moodX, 0.2); // 今日の点が残る
  assert.equal(b.kidzuki, '早く寝る');
  assert.equal(b.kansha, '友人'); // undefined は既存を残す
  assert.equal(b.karada, ''); // 空文字は「本人が消した」
  const log = readLog('2026-11-10', st);
  assert.equal(log.length, 2);
  assert.equal(log[0].before.kidzuki, '散歩が楽しかった'); // 書き換え前の版
  assert.equal(log[1].source, 'calendar');
  assert.equal(readNote('2026-11-10', st).kidzuki, '早く寝る');
  // 履歴キーは一覧に混ざらない
  assert.ok(LOG_PREFIX.startsWith(NOTE_PREFIX) === false);
  assert.deepEqual(listNotes(st).map(x => x.date), ['2026-11-10']);
  // 日付でないキー・壊れた JSON は読み飛ばす
  st.setItem(`${NOTE_PREFIX}bogus`, '{}'); st.setItem(`${NOTE_PREFIX}2026-11-11`, '{broken');
  assert.deepEqual(listNotes(st).map(x => x.date), ['2026-11-10']);
  assert.equal(writeNote('not-a-date', { kidzuki: 'x' }, 'calendar', st), null);
});
await t('journal records for evidence', () => {
  const st = memStore();
  writeNote('2026-11-01', { moodText: '迷っている' }, 'today', st);
  writeNote('2026-11-03', { moodX: 0.1 }, 'today', st); // 本文なし → 根拠にしない
  writeNote('2026-11-05', { negai: '自分のペースで' }, 'calendar', st);
  const recs = journalRecords(30, st);
  assert.deepEqual(recs.map(r => r.id), ['journal:2026-11-05', 'journal:2026-11-01']); // 新しい順
  assert.equal(recs[0].type, 'journal');
  assert.match(noteText({ moodText: 'a', kansha: 'b', moodX: 1 }), /今日のことば: a \/ 感謝: b/);
  assert.equal(journalRecords(1, st).length, 1);
});
await t('journal write failure keeps old data', () => {
  const st = memStore({ [`${NOTE_PREFIX}2026-11-10`]: JSON.stringify({ kidzuki: '残る' }) });
  const orig = st.setItem; st.setItem = (k, v) => { if (k.startsWith(NOTE_PREFIX)) throw new Error('quota'); orig(k, v); };
  assert.equal(writeNote('2026-11-10', { kidzuki: '新' }, 'calendar', st), null);
  assert.equal(JSON.parse(st._m.get(`${NOTE_PREFIX}2026-11-10`)).kidzuki, '残る');
  assert.equal(readLog('2026-11-10', st).length, 1); // 書き換え前の版は履歴に残る
});

// ── Journey: 8画面の自由移動 / 前提の案内 / 初回の提案 ──
await t('stages', () => {
  assert.equal(STAGES.length, 8);
  const d = newDraft();
  assert.equal(hasContent(d), false);
  for (const [st] of STAGES) {
    const p = stagePrereq(d, st);
    if (p) assert.ok(p.need && STAGES.some(([k]) => k === p.goto) && p.goto !== st);
  }
  for (const st of ['explore', 'discovery', 'future', 'evolution']) assert.equal(stagePrereq(d, st), null); // 履歴なしでも開ける
  assert.ok(stagePrereq(d, 'strategy'));
  assert.equal(stagePrereq({ ...d, future: { ...d.future, text: '海の近くで働く' } }, 'strategy'), null);
  assert.ok(stagePrereq(d, 'plan'));
  assert.equal(stagePrereq({ ...d, strategy: { ...d.strategy, selectedId: 'r1' } }, 'plan'), null);
  assert.deepEqual(suggestNext(d), []);
  const withMsg = { ...d, messages: [{ id: 'm', role: 'user', content: 'x', at: '' }] };
  assert.deepEqual(suggestNext(withMsg), ['discovery']);
  assert.ok(hasContent(withMsg));
  assert.deepEqual(suggestNext({ ...withMsg, stage: 'discovery' }), ['future', 'evolution']);
});
await t('old drafts get new fields', () => {
  const old = newDraft();
  for (const k of ['perspectives', 'pausedAt', 'endedAt', 'endReason', 'guided', 'mockUsed']) delete old[k];
  const n2 = normalizeDraft(old);
  assert.deepEqual(n2.perspectives, []);
  assert.equal(n2.pausedAt, null); assert.equal(n2.endedAt, null); assert.equal(n2.guided, false); assert.equal(n2.mockUsed, false);
  assert.equal(n2.id, old.id);
});

// ── 別の見方: 3〜4件・観点が偏らない・断定しない ──
await t('perspectives', () => {
  const ok = parseJourneyPerspectives({ options: [
    { viewpoint: 'situation', label: '時期の影響が大きいのかもしれない' },
    { viewpoint: 'values', label: '大切なことが2つあるのかもしれない' },
    { viewpoint: 'relationship', label: 'まわりの期待が影響しているのかもしれない' },
    { viewpoint: 'body', label: '疲れが迷いを大きくしているのかもしれない' },
    { viewpoint: 'self', label: 'まだ言葉になっていない気持ちがあるのかもしれない' },
  ] });
  assert.ok(ok.ok); assert.equal(ok.data.length, 4);
  // 内面だけ
  assert.equal(parseJourneyPerspectives({ options: [
    { viewpoint: 'self', label: 'aaaのかもしれない' }, { viewpoint: 'values', label: 'bbbのかもしれない' }, { viewpoint: 'body', label: 'cccのかもしれない' },
  ] }).ok, false);
  // 少なすぎ・形が違う
  assert.equal(parseJourneyPerspectives({ options: [{ viewpoint: 'situation', label: 'aaaa' }] }).ok, false);
  assert.equal(parseJourneyPerspectives(null).ok, false);
  // 性格の断定
  assert.equal(parseJourneyPerspectives({ options: [
    { viewpoint: 'situation', label: 'あなたの性格の問題かもしれない' }, { viewpoint: 'values', label: 'bbbのかもしれない' }, { viewpoint: 'body', label: 'cccのかもしれない' },
  ] }).ok, false);
});

// ── 1回1問 ──
await t('one question per turn', () => {
  assert.equal(parseTurn({ intent: '気持ちの中心を知りたいので', question: 'どこが気になりますか？' }).ok, true);
  assert.equal(parseTurn({ intent: '気持ちの中心を知りたいので', question: 'どこが気になりますか？いつからですか？' }).ok, false);
  assert.equal(parseTurn({ question: 'どこが気になりますか？' }).ok, false); // 意図の説明が無い
  assert.equal(parseTurn({ intent: '気持ちの中心を知りたいので', question: '転職すべきではないでしょうか' }).ok, false); // 誘導
});

// ── 根拠参照: Journal の記録を根拠にできる。渡していない id は使えない ──
await t('journal evidence', () => {
  const recs = [{ id: 'journal:2026-11-01', type: 'journal' }, { id: 'rf1', type: 'reflection' }];
  const r = parseInsights({ insights: [
    { kind: 'possibility', text: '日々の記録の言葉が手がかりになるかもしれない', evidence: [{ id: 'journal:2026-11-01' }] },
    { kind: 'change', text: '根拠の無い仮説は出さない', evidence: [{ id: 'journal:2099-01-01' }] },
  ] }, recs);
  assert.ok(r.ok);
  assert.equal(r.data.insights.length, 1);
  assert.deepEqual(r.data.insights[0].evidence, [{ type: 'journal', id: 'journal:2026-11-01' }]);
});

// ── APIルート: キー無しでもモックで動き、mock:true を返す(有料APIは呼ばない) ──
await t('route mock without key', async () => {
  delete process.env.MVP_MOCK; delete process.env.EXPLORE_MOCK; delete process.env.LUNARIA_AI_MODE;
  process.env.OPENAI_API_KEY = '';
  const { POST } = await import('../app/api/mvp/ai/route.ts');
  const call = async (action, context) => {
    const res = await POST(new Request('http://x/api/mvp/ai', { method: 'POST', body: JSON.stringify({ action, context }) }));
    return { status: res.status, body: await res.json() };
  };
  const msgs = [{ role: 'user', content: '転職するか迷っている' }];
  let r = await call('explore_turn', { messages: msgs });
  assert.equal(r.status, 200); assert.equal(r.body.mock, true);
  assert.equal((r.body.data.question.match(/[？?]/g) ?? []).length, 1);
  r = await call('perspectives', { target: '転職するか迷っている', messages: msgs });
  assert.equal(r.status, 200); assert.equal(r.body.mock, true);
  assert.ok(r.body.data.length >= 3 && r.body.data.length <= 4);
  r = await call('perspectives', { target: '', messages: msgs });
  assert.equal(r.status, 400);
  r = await call('insights', { records: [{ id: 'journal:2026-11-01', type: 'journal', text: '迷っている' }] });
  assert.equal(r.status, 200); assert.equal(r.body.data.insights[0].evidence[0].type, 'journal');
  r = await call('insights', { records: [{ id: 'x', type: 'bogus', text: 'x' }] });
  assert.equal(r.status, 400);
  r = await call('nope', { messages: msgs });
  assert.equal(r.status, 400);
});

console.log(`phase7 unit tests passed (${n})`);

// ── 実API(有料)モードでは、ログインしていない呼び出しを AI に通さない ──
{
  process.env.OPENAI_API_KEY = 'sk-test-not-real';
  const { __setClientForTest } = await import('../lib/ai/openai.ts');
  let called = 0;
  __setClientForTest({ responses: { create: async () => { called++; return { output: [], output_text: '{}' }; } } });
  const { POST } = await import('../app/api/mvp/ai/route.ts');
  const res = await POST(new Request('http://x/api/mvp/ai', { method: 'POST', body: JSON.stringify({ action: 'explore_turn', context: { messages: [{ role: 'user', content: 'x' }] } }) }));
  assert.equal(res.status, 401);
  const ex = await import('../app/api/explore/route.ts');
  const res2 = await ex.POST(new Request('http://x/api/explore', { method: 'POST', body: JSON.stringify({ action: 'question', context: { firstText: 'x', organize: [], turns: [], selections: [] } }) }));
  assert.equal(res2.status, 401);
  assert.equal(called, 0); // 有料APIは呼ばれていない
  __setClientForTest(null);
  process.env.OPENAI_API_KEY = '';
  console.log('phase7 auth guard passed');
}
