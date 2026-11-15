/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/mvp-phase5.test.mts
import assert from 'node:assert/strict';
import { parseInsights, parseReflectTurn } from '../lib/mvp/schema.ts';
import { confirmedInsights, newDraft } from '../lib/mvp/journey.ts';

const recs = [{ id: 'rf1', type: 'reflection' }, { id: 'tk1', type: 'task' }];
const ins = (text, evidence = [{ id: 'rf1' }], kind = 'change') => ({ kind, text, evidence });
// 実在する根拠つきの仮説はOK。根拠の種類は記録から決まる
let r = parseInsights({ insights: [ins('小さな一歩を実際に試す行動が続いている', [{ id: 'rf1' }, { id: 'tk1' }])] }, recs);
assert.ok(r.ok && r.data.insights.length === 1 && r.data.insights[0].evidence.map(e => e.type).join() === 'reflection,task' && r.data.note === null);
// 存在しない根拠・根拠なしは出さない(捏造しない)
r = parseInsights({ insights: [ins('根拠が実在しない仮説です', [{ id: 'nope' }]), ins('根拠が空の仮説です', [])] }, recs);
assert.ok(r.ok && r.data.insights.length === 0 && r.data.note);
// 性格・能力・本心の断定は出さない
for (const bad of ['あなたは行動力のある性格です', '実行する才能がある', '本当は不安を感じている', 'この分野に向いている人です', '成功率は80%です'])
  assert.equal(parseInsights({ insights: [ins(bad)] }, recs).data.insights.length, 0, bad);
// 変化が無い場合は空でよく、noteが付く
r = parseInsights({ insights: [], note: 'まだ確認できる変化はありません' }, recs);
assert.ok(r.ok && r.data.insights.length === 0 && r.data.note === 'まだ確認できる変化はありません');
assert.equal(parseInsights({ foo: 1 }, recs).ok, false);
// 未着手の理由を問い詰めない
const q = (question) => ({ intent: '次の手がかりがほしいので', question });
assert.equal(parseReflectTurn(q('なぜ着手できなかったのですか？'), 'not_started').ok, false);
assert.equal(parseReflectTurn(q('できなかった理由は何ですか？'), 'not_started').ok, false);
assert.equal(parseReflectTurn(q('いまのあなたに取り組みやすい形は？'), 'not_started').ok, true);
assert.equal(parseReflectTurn(q('やってみて印象に残ったことは？'), 'done').ok, true);
assert.equal(parseReflectTurn(q('どんな点が良かったですか？どう感じましたか？'), 'done').ok, false); // 質問は1つ
// 承認したものだけが「確定した自己認識」
const d = newDraft();
const base = { kind: 'change', text: 't', evidence: [], edited: false, source: 'ai_hypothesis', wasConfirmed: false };
d.insights = [{ ...base, id: 'a', status: 'confirmed' }, { ...base, id: 'b', status: 'draft' }, { ...base, id: 'c', status: 'held' }, { ...base, id: 'd', status: 'deleted' }];
assert.deepEqual(confirmedInsights(d).map(i => i.id), ['a']);
console.log('phase5 unit tests passed');
