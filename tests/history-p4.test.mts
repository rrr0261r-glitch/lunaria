/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/history-p4.test.mts
// Phase 4(仕様書): 記録の統合 / Reflect / Evolution / Discovery の単体テスト(AIはモック・有料APIなし)
import assert from 'node:assert/strict';
import { fromJournal, fromJourney, fromCloudRows, mergeHistory, searchHistory, jstDate, LOCAL_OWNER } from '../lib/history/model.ts';
import { keywords, emotionsIn, relatedRecords, reflectView, discoverFindings, emotionTimeline, statements, sufficiency, excerpt, isJudgemental } from '../lib/history/analyze.ts';
import { newHypothesis, applyHyp, usableAsFact, onlyNew, shownText } from '../lib/history/hypotheses.ts';
import { parseHistoryFindings, parseHistoryReflect } from '../lib/history/schema.ts';
import { loadLocal, sendToJourneyCard, reflectStore, hypStore } from '../lib/history/store.ts';
import { writeNote, NOTE_PREFIX } from '../lib/journal/store.ts';
import { newDraft } from '../lib/mvp/journey.ts';

let n = 0;
const t = (name: string, fn: () => void | Promise<void>) => Promise.resolve(fn()).then(() => { n++; }, e => { console.error('FAIL', name); throw e; });
function memStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
function draftWith(over = {}) {
  const d = newDraft();
  d.id = 'j_test';
  d.messages = [
    { id: 'm1', role: 'user', content: '転職するか迷っている。今の仕事も嫌いではない', at: '2026-11-01T10:00:00Z' },
    { id: 'm2', role: 'ai', content: 'いちばん気になるのは？', intent: '知りたいので', at: '2026-11-01T10:00:05Z' },
  ];
  d.future.text = '自分のペースで働きたい';
  d.plan.tasks = [{ id: 't1', milestoneId: 'x', title: 'AIが作ったタスク名', due: null, priority: 1, minutes: 30, source: 'ai' }];
  d.reflections = [{ id: 'rf1', taskId: 't1', execution: 'done', did: '求人を見た', result: '', feeling: '少し楽しかった', discovery: '', at: '2026-11-05T12:00:00Z', followups: [] }];
  d.discovery = [
    { id: 'd1', kind: 'wish', text: '自分のペースで働きたい', origin: 'statement', source: 'user_statement', quote: '自分のペース', messageId: 'm1', status: 'confirmed', edited: false },
    { id: 'd2', kind: 'hesitation', text: '迷い', origin: 'ai_hypothesis', source: 'ai_hypothesis', quote: null, messageId: null, status: 'held', edited: false },
    { id: 'd3', kind: 'constraint', text: '消したカード', origin: 'summary', source: 'ai_summary', quote: null, messageId: null, status: 'deleted', edited: false },
  ];
  return Object.assign(d, over);
}

// 1/2: Journal と Journey の両方が、記録元・日付つきで参照できる
await t('journal + journey → common model', () => {
  const j = fromJournal('2026-11-10', { kidzuki: '散歩が楽しかった', moodText: '', kansha: '友人', updatedAt: '2026-11-10T13:00:00Z' }, '2026-11-10T12:00:00Z');
  assert.equal(j.id, 'journal:2026-11-10'); assert.equal(j.source, 'journal'); assert.equal(j.date, '2026-11-10');
  assert.equal(j.ownerId, LOCAL_OWNER); assert.equal(j.createdAt, '2026-11-10T12:00:00Z');
  assert.equal(j.text, '散歩が楽しかった\n友人'); // 見出しは原文に混ぜない
  assert.deepEqual(j.parts.map(p => p.label), ['気づき', '感謝']);
  const rs = fromJourney(draftWith());
  assert.deepEqual(rs.map(r => r.id).sort(), ['journey:future:j_test', 'journey:msg:m1', 'journey:reflection:rf1']);
  assert.ok(rs.every(r => r.source === 'journey'));
  assert.ok(!rs.some(r => r.text.includes('いちばん気になるのは')), 'AIの質問は本人の記録に入れない');
  assert.ok(!rs.some(r => r.text.includes('AIが作ったタスク名')), 'AIのタスク名は原文に入れない');
  assert.equal(rs.find(r => r.kind === 'journey_reflection').context, 'タスク: AIが作ったタスク名');
  assert.equal(rs.find(r => r.kind === 'journey_message').date, '2026-11-01');
  assert.equal(jstDate('2026-11-01T16:00:00Z'), '2026-11-02'); // 日本時間の日付
  // 本文が全部消された Journal は出さない
  assert.equal(fromJournal('2026-11-11', { kidzuki: '', moodText: '  ' }), null);
});

// 3/4: 別ユーザーの記録が混ざらない / 重複しない
await t('owner filter + dedupe', () => {
  const local = fromJourney(draftWith());
  const cloud = [
    ...fromCloudRows('conversation_messages', [
      { id: 'u-1', user_id: 'u1', idempotency_key: 'm1', created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z', status: 'confirmed', role: 'user', content: '転職するか迷っている。今の仕事も嫌いではない' },
      { id: 'u-2', user_id: 'u1', idempotency_key: 'm9', created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z', status: 'confirmed', role: 'user', content: '別の端末で書いた言葉' },
      { id: 'u-3', user_id: 'u2', idempotency_key: 'mx', created_at: '2026-10-02T10:00:00Z', updated_at: '2026-10-02T10:00:00Z', status: 'confirmed', role: 'user', content: '他人の言葉' },
      { id: 'u-4', user_id: 'u1', idempotency_key: 'ma', created_at: '2026-10-03T10:00:00Z', updated_at: '2026-10-03T10:00:00Z', status: 'confirmed', role: 'ai', content: 'AIの質問' },
      { id: 'u-5', user_id: 'u1', idempotency_key: 'md', created_at: '2026-10-04T10:00:00Z', updated_at: '2026-10-04T10:00:00Z', status: 'deleted', role: 'user', content: '削除済み' },
    ]),
    ...fromCloudRows('future_visions', [{ id: 'f', user_id: 'u1', idempotency_key: 'j_test:f', created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z', status: 'draft', content: '自分のペースで働きたい', payload: { turns: [] } }]),
    ...fromCloudRows('reflections', [{ id: 'r', user_id: 'u1', idempotency_key: 'rf1', created_at: '2026-11-05T12:00:01Z', updated_at: '2026-11-05T12:00:01Z', status: 'confirmed', payload: { did: '求人を見た', feeling: '少し楽しかった', at: '2026-11-05T12:00:00Z' } }]),
  ];
  const all = mergeHistory([local, cloud], 'u1');
  const ids = all.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length, '重複なし');
  assert.ok(ids.includes('journey:msg:m9'), '別端末の本人の記録');
  assert.ok(!all.some(r => r.text.includes('他人の言葉')), '他人の記録なし');
  assert.ok(!all.some(r => r.text.includes('AIの質問') || r.text.includes('削除済み')));
  assert.equal(all.filter(r => r.id === 'journey:msg:m1').length, 1);
  assert.equal(all.length, 4);
  // 未ログイン(viewer なし)ではクラウドの行は一切出ない
  assert.equal(mergeHistory([cloud], null).length, 0);
  // 同じ記録が下書きと保管庫の両方にあっても1件(新しく更新された方)
  const a = fromJourney(draftWith()), b = fromJourney(draftWith({ updatedAt: '2099-01-01T00:00:00Z', future: { text: '訂正した未来', turns: [], status: 'draft' } }));
  const m = mergeHistory([a, b], null);
  assert.equal(m.filter(r => r.kind === 'journey_future').length, 1);
  assert.equal(m.find(r => r.kind === 'journey_future').text, '訂正した未来', '訂正が反映される');
  assert.deepEqual(m.map(r => r.createdAt), [...m.map(r => r.createdAt)].sort().reverse(), '新しい順');
});

await t('search', () => {
  const rs = mergeHistory([fromJourney(draftWith()), [fromJournal('2026-11-10', { kidzuki: '散歩が楽しかった' })]], null);
  assert.equal(searchHistory(rs, '転職').length, 1);
  assert.equal(searchHistory(rs, '楽しかった').length, 2);
  assert.equal(searchHistory(rs, '楽しかった', 'journal').length, 1);
  assert.equal(searchHistory(rs, '散歩 楽しかった').length, 1);
  assert.equal(searchHistory(rs, '2026-11-10').length, 1);
  assert.equal(searchHistory(rs, '').length, rs.length);
  assert.equal(searchHistory(rs, 'ありえない語').length, 0);
});

// 5: 記録ゼロ・壊れたデータでも壊れない / 端末保存のみで使える
await t('local loader: empty + broken + deletions', () => {
  const empty = loadLocal(memStore());
  assert.deepEqual([empty.records.length, empty.cards.length, empty.held.length], [0, 0, 0]);
  const broken = loadLocal(memStore({ 'lunaria_mvp_draft_v1:current': '{bad', 'lunaria_mvp_draft_v1:archive': '"x"', 'lunaria_history_v1:reflect': '{}', [`${NOTE_PREFIX}2026-11-01`]: '[1]' }));
  assert.equal(broken.records.length, 0);
  const st = memStore();
  writeNote('2026-11-10', { kidzuki: '散歩が楽しかった' }, 'calendar', st);
  const d = draftWith({ endedAt: '2026-11-06T00:00:00Z', endReason: 'undecided' });
  st.setItem('lunaria_mvp_draft_v1:archive', JSON.stringify([d]));
  reflectStore.saveAll([
    { id: 'rs1', at: '2026-11-12T00:00:00Z', updatedAt: '2026-11-12T00:00:00Z', text: '仕事のことが不安', status: 'active', revisions: [], relatedIds: [], hypothesisId: null, answer: null },
    { id: 'rs2', at: '2026-11-12T00:00:00Z', updatedAt: '2026-11-12T00:00:00Z', text: '消した', status: 'deleted', revisions: [], relatedIds: [], hypothesisId: null, answer: null },
  ], st);
  const L = loadLocal(st);
  assert.deepEqual(L.records.map(r => r.source).sort(), ['journal', 'journey', 'journey', 'journey', 'reflect']);
  assert.ok(!L.records.some(r => r.text === '消した'), '削除した Reflect は出ない');
  assert.equal(L.cards.length, 2, '削除したカードは出ない');
  assert.deepEqual(L.held.map(h => h.label).sort(), ['Journey の保留したカード', '決めずに終えた Journey'].sort());
  // 読み取りで既存データを書き換えない
  const before = JSON.stringify([...st._m]);
  loadLocal(st);
  assert.equal(JSON.stringify([...st._m]), before);
  // 同じ Journey が「いま」と保管庫の両方にあっても、カード・保留・記録は1件ずつ
  const dup = memStore();
  const cur = draftWith({ updatedAt: '2026-11-07T00:00:00Z' });
  dup.setItem('lunaria_mvp_draft_v1:current', JSON.stringify(cur));
  dup.setItem('lunaria_mvp_draft_v1:archive', JSON.stringify([{ ...cur, updatedAt: '2026-11-06T00:00:00Z', future: { text: '古い未来', turns: [], status: 'draft' } }]));
  const D = loadLocal(dup);
  assert.equal(D.held.length, 1); assert.equal(D.cards.length, 2);
  assert.equal(D.records.filter(r => r.kind === 'journey_future').length, 1);
  assert.equal(D.records.find(r => r.kind === 'journey_future').text, '自分のペースで働きたい', '新しい方を使う');
});

// 分析: 原文の言葉だけ・否定は数えない・記録が少なければ傾向を作らない
await t('analyze basics', () => {
  assert.ok(keywords('今の仕事が楽しい。転職活動もしている').includes('仕事'));
  assert.ok(!keywords('今日は不安だった').includes('今日'));
  assert.ok(!keywords('不安').includes('不安'), '気持ちの言葉はテーマに入れない');
  assert.deepEqual(emotionsIn('仕事が楽しくない').map(e => e.key), [], '否定は反対の気持ちとも決めつけない');
  assert.deepEqual(emotionsIn('不安だけど楽しみ').map(e => e.key), ['anxiety', 'hope']);
  const text = '朝、仕事のことを考えると不安になる';
  const ex = excerpt(text, '仕事');
  assert.ok(text.includes(ex));
  assert.equal(sufficiency([{ id: 'a', date: '2026-11-01', text: 'x' }, { id: 'b', date: '2026-11-01', text: 'y' }, { id: 'c', date: '2026-11-01', text: 'z' }]).ok, false, '1日分だけでは傾向にしない');
  assert.equal(discoverFindings([{ id: 'a', date: '2026-11-01', text: '仕事が楽しい' }, { id: 'b', date: '2026-11-02', text: '仕事が不安' }]).length, 0, '2件では作らない');
  assert.ok(isJudgemental('あなたは慎重な人です')); assert.ok(isJudgemental('成長しています')); assert.ok(!isJudgemental('違う言葉が書かれています'));
});

const R = [
  { id: 'journal:2026-10-01', date: '2026-10-01', text: '仕事が楽しい。新しい企画を任された' },
  { id: 'journal:2026-10-15', date: '2026-10-15', text: '散歩をした。穏やかな一日' },
  { id: 'journey:msg:m1', date: '2026-11-01', text: '転職するか迷っている。仕事が不安' },
  { id: 'journal:2026-11-03', date: '2026-11-03', text: '家族との時間を大切にしたい。週末は休みたい' },
  { id: 'journal:2026-11-04', date: '2026-11-04', text: '残業で時間がない' },
];

// Reflect: 関連する過去の言葉 / 仮説 + 問いは1つ / 根拠は原文
await t('reflect view', () => {
  const rel = relatedRecords('仕事のことで不安', R);
  assert.equal(rel[0].record.id, 'journey:msg:m1');
  assert.ok(rel.every(x => R.find(r => r.id === x.record.id).text.replace(/\n/g, ' ').includes(x.quote)), '引用は原文の一部');
  assert.ok(!rel.some(x => x.record.id === 'journal:2026-10-15'), '共通点の無い記録は出さない');
  const v = reflectView('今日は仕事が不安', R.slice(0, 2));
  assert.ok(v.hypothesis.text.includes('仕事'));
  assert.ok(v.hypothesis.text.includes('楽しい') && v.hypothesis.text.includes('不安'));
  assert.ok(!isJudgemental(v.hypothesis.text));
  assert.equal((v.question.question.match(/[？?]/g) ?? []).length, 1);
  assert.deepEqual(v.hypothesis.evidence.map(e => e.id), ['journal:2026-10-01']);
  // 記録ゼロ / 共通点なし → 仮説も問いも作らない
  assert.deepEqual(reflectView('なんとなく', []), { hypothesis: null, question: null });
  assert.deepEqual(reflectView('海を見に行った', R), { hypothesis: null, question: null });
  // 検証を通る
  const p = parseHistoryReflect(v, R);
  assert.ok(p.ok && p.data.hypothesis && p.data.question);
});

// Discovery: 仮説・根拠つき・時系列順(回数順ではない)・却下キーは出さない
await t('discover findings', () => {
  const recs = [...R, { id: 'journal:2026-11-05', date: '2026-11-05', text: '仕事のことを考えた' }, { id: 'journal:2026-11-06', date: '2026-11-06', text: '家族と話した' }];
  const f = discoverFindings(recs);
  const keys = f.map(x => x.key);
  assert.ok(keys.includes('theme:仕事')); assert.ok(keys.includes('tension:仕事')); assert.ok(keys.includes('theme:家族'));
  assert.ok(keys.indexOf('theme:仕事') < keys.indexOf('theme:家族'), '最初に出てきた順');
  for (const x of f) {
    assert.ok(x.evidence.length >= 1);
    for (const e of x.evidence) assert.ok(recs.find(r => r.id === e.id).text.includes(e.quote));
    assert.ok(!isJudgemental(x.text));
  }
  assert.ok(f.find(x => x.key === 'theme:仕事').evidence.length >= 2);
  const g = discoverFindings(recs, ['theme:仕事', 'tension:仕事']);
  assert.ok(!g.some(x => x.key === 'theme:仕事' || x.key === 'tension:仕事'));
  assert.ok(parseHistoryFindings({ findings: f }, recs).data.length === f.length);
});

// 6/7: 仮説の確認・編集・却下。却下は確定事項として使わず、再提案もしない
await t('hypothesis lifecycle', () => {
  const ev = [{ id: 'journal:2026-10-01', quote: '仕事が楽しい' }];
  const h = newHypothesis({ key: 'theme:仕事', kind: 'theme', text: '「仕事」が出てきます', evidence: ev, origin: 'mock' }, 'h1', '2026-11-15T00:00:00Z');
  const live = new Set(['journal:2026-10-01']);
  assert.equal(usableAsFact([h], live).length, 0, '未確認は使わない');
  const edited = applyHyp(h, { type: 'edit', text: '仕事は自分にとって大きな話題' });
  assert.equal(edited.status, 'confirmed'); assert.equal(shownText(edited), '仕事は自分にとって大きな話題'); assert.equal(edited.text, h.text, 'AIの元の文は残る');
  assert.equal(usableAsFact([edited], live).length, 1);
  assert.equal(usableAsFact([edited], new Set()).length, 0, '根拠の記録が消えたら使わない');
  assert.equal(applyHyp(h, { type: 'edit', text: '   ' }), h);
  const rej = applyHyp(applyHyp(h, { type: 'confirm' }), { type: 'reject' });
  assert.equal(rej.status, 'rejected');
  assert.equal(usableAsFact([rej], live).length, 0, '却下は確定事項にならない');
  assert.equal(onlyNew([{ key: 'theme:仕事' }, { key: 'theme:家族' }], [rej]).length, 1, '却下した候補は再提案しない');
  assert.equal(applyHyp(h, { type: 'hold' }).status, 'held');
  assert.equal(applyHyp(rej, { type: 'reopen' }).status, 'proposed');
});

// AI 応答の検証: 原文に無い引用・存在しない記録・断定・質問2つは通さない
await t('schema rejects fabricated evidence', () => {
  const bad = parseHistoryFindings({ findings: [
    { kind: 'theme', key: 'theme:仕事', text: '仕事の話が多いかもしれません', evidence: [{ id: 'journal:2026-10-01', quote: '仕事が楽しい' }, { id: 'journey:msg:m1', quote: '仕事が不安' }] },
    { kind: 'theme', key: 'theme:x', text: '根拠が1つだけ', evidence: [{ id: 'journal:2026-10-01', quote: '仕事が楽しい' }] },
    { kind: 'theme', key: 'theme:y', text: '引用が原文に無い', evidence: [{ id: 'journal:2026-10-01', quote: '上司が嫌い' }, { id: 'journey:msg:m1', quote: '会社を辞めたい' }] },
    { kind: 'tension', key: 'tension:z', text: '存在しない記録', evidence: [{ id: 'journal:2099-01-01', quote: 'x' }] },
    { kind: 'tension', key: 'tension:w', text: 'あなたは本当は仕事が嫌いです', evidence: [{ id: 'journey:msg:m1', quote: '仕事が不安' }] },
    { kind: 'theme', key: 'theme:rej', text: '却下済み', evidence: [{ id: 'journal:2026-10-01', quote: '仕事' }, { id: 'journey:msg:m1', quote: '仕事' }] },
    { kind: 'insight', text: '種類が違う', evidence: [] },
  ] }, R, ['theme:rej']);
  assert.ok(bad.ok); assert.deepEqual(bad.data.map(x => x.key), ['theme:仕事']);
  const q2 = parseHistoryReflect({ hypothesis: { text: '見比べ', evidence: [{ id: 'journal:2026-10-01', quote: '捏造' }] }, question: { intent: '知りたいので確認します', question: 'どう思う？なぜ？' } }, R);
  assert.deepEqual(q2.data, { hypothesis: null, question: null });
  assert.equal(parseHistoryFindings({}, R).ok, false);
});

// Evolution: 時系列 / 評価しない / 願い・制約・大切にしたいこと
await t('evolution', () => {
  const tl = emotionTimeline(R);
  assert.deepEqual(tl.map(x => x.period), ['2026-10', '2026-11']);
  assert.deepEqual(tl[0].emotions.map(e => e.label), ['うれしさ', '落ち着き']);
  assert.ok(tl[1].emotions.some(e => e.label === '不安' && e.ids.includes('journey:msg:m1')));
  const days = emotionTimeline(R.slice(2)); // 同じ月 → 日ごと
  assert.deepEqual(days.map(x => x.period), ['2026-11-01', '2026-11-03', '2026-11-04']);
  const st = statements(R);
  assert.deepEqual(st.map(s => s.kind), ['value', 'wish', 'constraint']);
  assert.equal(st[0].text, '家族との時間を大切にしたい。');
  for (const s of st) assert.ok(R.find(r => r.id === s.id).text.includes(s.text));
  assert.deepEqual(emotionTimeline([]), []);
});

// Journey の Discovery カードへ送る(未確認のまま)。既存の下書きを壊さない
await t('send to journey card', () => {
  const st = memStore();
  const d = draftWith();
  st.setItem('lunaria_mvp_draft_v1:current', JSON.stringify(d));
  const r = sendToJourneyCard('「仕事」がくり返し出てくる', 'unconfirmed', false, st);
  const after = JSON.parse(st.getItem('lunaria_mvp_draft_v1:current'));
  assert.equal(r.journeyId, 'j_test');
  assert.equal(after.messages.length, 2); assert.equal(after.discovery.length, 4);
  const card = after.discovery.find(x => x.id === r.itemId);
  assert.equal(card.status, 'draft'); assert.equal(card.source, 'ai_hypothesis');
  const st2 = memStore();
  const r2 = sendToJourneyCard('自分の言葉', 'wish', true, st2);
  assert.equal(JSON.parse(st2.getItem('lunaria_mvp_draft_v1:current')).discovery[0].source, 'user_statement');
  assert.ok(r2.journeyId);
});

// 11: APIキーなしでモック動作(新しい2つのアクション)
await t('route mock: history actions', async () => {
  delete process.env.MVP_MOCK; delete process.env.EXPLORE_MOCK; delete process.env.LUNARIA_AI_MODE;
  process.env.OPENAI_API_KEY = '';
  const { POST } = await import('../app/api/mvp/ai/route.ts');
  const call = async (action, context) => {
    const res = await POST(new Request('http://x/api/mvp/ai', { method: 'POST', body: JSON.stringify({ action, context }) }));
    return { status: res.status, body: await res.json() };
  };
  let r = await call('history_reflect', { now: '今日は仕事が不安', history: R });
  assert.equal(r.status, 200); assert.equal(r.body.mock, true);
  assert.ok(r.body.data.hypothesis.evidence.length > 0);
  r = await call('history_reflect', { now: 'はじめて書く', history: [] });
  assert.equal(r.status, 200); assert.equal(r.body.data.hypothesis, null);
  r = await call('history_reflect', { now: '', history: R });
  assert.equal(r.status, 400);
  r = await call('history_discover', { history: R, avoidKeys: [] });
  assert.equal(r.status, 200); assert.ok(Array.isArray(r.body.data));
  r = await call('history_discover', { history: [{ id: 1, date: 'x', text: 'y' }] });
  assert.equal(r.status, 400);
  r = await call('history_discover', { history: [] });
  assert.equal(r.status, 400);
});

// 実API の応答も同じ検証を通る(偽クライアント。有料APIは呼ばない)。本文はログに出さない
await t('real-mode output is validated', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-not-real';
  const { __setClientForTest } = await import('../lib/ai/openai.ts');
  const { callAiJson } = await import('../lib/mvp/ai.ts');
  const logs = [];
  const orig = console.info; console.info = (...a) => logs.push(a.join(' '));
  __setClientForTest({ responses: { create: async () => ({ output: [], output_text: JSON.stringify({ findings: [
    { kind: 'theme', key: 'theme:仕事', text: '仕事が出てきます', evidence: [{ id: 'journal:2026-10-01', quote: '仕事が楽しい' }, { id: 'journey:msg:m1', quote: '仕事が不安' }] },
    { kind: 'tension', key: 'tension:嘘', text: '創作', evidence: [{ id: 'journey:msg:m1', quote: '上司が怖い' }] },
  ] }), usage: { input_tokens: 1, output_tokens: 1 } }) } });
  const r = await callAiJson({ action: 'mvp_history_discover', prompt: 'p', parse: raw => parseHistoryFindings(raw, R) });
  console.info = orig;
  __setClientForTest(null); process.env.OPENAI_API_KEY = '';
  assert.ok(r.ok); assert.deepEqual(r.data.map(x => x.key), ['theme:仕事']);
  assert.ok(logs.length > 0 && !logs.some(l => l.includes('仕事')), '記録の本文をログに出さない');
});

// 古い/壊れた仮説データでも読める
await t('hyp store robust', () => {
  const st = memStore({ 'lunaria_history_v1:hypotheses': '{"x":1}' });
  assert.deepEqual(hypStore.list(st), []);
});

console.log(`history p4 unit tests passed (${n})`);
