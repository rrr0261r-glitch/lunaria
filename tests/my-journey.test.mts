/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/my-journey.test.mts
// My Journey: 別端末の同期(重複しない・消えない・両方残す)/ Compass(本人が選ぶまで確定しない)/ 変化の見つけ方
import assert from 'node:assert/strict';
import { newDraft, normalizeDraft, journeySummary, journeyStatus, reachedStages, heartCandidates, confirmedHearts, stagePrereq } from '../lib/mvp/journey.ts';
import { mergeIndex, reconcile, swapIn, endJourney, completeArchived, pruneCache } from '../lib/mvp/journey-store.ts';
import { thenAndNow, recurringHearts, allHearts, ownWords } from '../lib/mvp/my-journey.ts';
import { syncDraft } from '../lib/mvp/sync.ts';

let n = 0;
const t = (name: string, fn: () => void | Promise<void>) => Promise.resolve(fn()).then(() => { n++; }, e => { console.error('FAIL', name); throw e; });
const mk = (over = {}) => ({ ...newDraft(), ...over });
const msg = (content, at, role = 'user') => ({ id: `m_${at}`, role, content, at });
const withWords = (over = {}) => mk({ messages: [msg('転職を考えている', '2026-11-01T00:00:00Z')], ...over });
const row = (d, over = {}) => ({ key: d.id, status: 'draft', updatedAt: d.updatedAt, clientUpdatedAt: d.updatedAt, summary: journeySummary(d), ...over });

await t('hearts: 古い下書きにも補われる / Compass は前提なしで開ける', () => {
  const old = newDraft(); delete old.hearts;
  assert.deepEqual(normalizeDraft(old).hearts, []);
  assert.equal(stagePrereq(newDraft(), 'compass'), null);
});

await t('summary: タイトルは本人の言葉だけ(未来 → 本人の願い → 最初の言葉)', () => {
  const d = withWords({ discovery: [
    { id: 'd1', kind: 'wish', text: 'AIが要約した願い', origin: 'summary', source: 'ai_summary', quote: null, messageId: null, status: 'confirmed', edited: false },
  ] });
  assert.equal(journeySummary(d).title, '転職を考えている', 'AI の要約はタイトルに使わない');
  assert.equal(journeySummary(d).titleFrom, 'first_words');
  const d2 = { ...d, discovery: [...d.discovery, { id: 'd2', kind: 'wish', text: '自分の店を持ちたい', origin: 'statement', source: 'user_statement', quote: null, messageId: null, status: 'confirmed', edited: false }] };
  assert.equal(journeySummary(d2).title, '自分の店を持ちたい');
  const d3 = { ...d2, future: { text: '海の近くで暮らしたい', turns: [], status: 'draft' } };
  assert.equal(journeySummary(d3).title, '海の近くで暮らしたい');
  assert.deepEqual(journeySummary(d3).reached, ['explore', 'discovery', 'future']);
  assert.equal(journeySummary(mk()).title, '');
});

await t('status: 進行中 / 休憩中 / 決めずに終えた / 完了', () => {
  assert.equal(journeyStatus(mk()), 'active');
  assert.equal(journeyStatus(mk({ pausedAt: 'x' })), 'paused');
  assert.equal(journeyStatus(mk({ endedAt: 'x', endReason: 'undecided' })), 'ended');
  assert.equal(journeyStatus(mk({ endedAt: 'x', endReason: 'completed' })), 'completed');
});

await t('Compass: 候補は本人が選ぶまで確定しない。AIの推測は AI と表示。「ちがう」は出し直さない', () => {
  const d = withWords({
    discovery: [
      { id: 'w1', kind: 'wish', text: '作ることを続けたい', origin: 'statement', source: 'user_statement', quote: null, messageId: null, status: 'confirmed', edited: false },
      { id: 'w2', kind: 'wish', text: '人に喜ばれたいのかもしれない', origin: 'ai_hypothesis', source: 'ai_hypothesis', quote: null, messageId: null, status: 'draft', edited: false },
      { id: 'w3', kind: 'wish', text: '削除した願い', origin: 'statement', source: 'user_statement', quote: null, messageId: null, status: 'deleted', edited: false },
    ],
    reflections: [{ id: 'r1', taskId: 't', execution: 'done', did: '', result: '', feeling: '時間を忘れていた。楽しかった', discovery: '', at: '2026-11-05T00:00:00Z', followups: [] }],
  });
  const c = heartCandidates(d);
  assert.equal(confirmedHearts(d).length, 0, '候補があっても確定は0件');
  assert.deepEqual(c.map(x => x.text), ['作ることを続けたい', '人に喜ばれたいのかもしれない', '時間を忘れていた。']);
  assert.equal(c[1].source, 'ai_hypothesis'); assert.match(c[1].label, /AIの推測/);
  assert.ok(!c.some(x => x.text === '削除した願い'));
  // 「ちがう」(deleted)・保留・確定にしたものは、もう候補に出ない
  const d2 = { ...d, hearts: [
    { id: 'h1', text: c[1].text, source: 'ai_hypothesis', status: 'deleted', edited: false, from: c[1].from, at: 'x' },
    { id: 'h2', text: c[0].text, source: 'user_statement', status: 'confirmed', edited: false, from: c[0].from, at: 'x' },
  ] };
  assert.deepEqual(heartCandidates(d2).map(x => x.text), ['時間を忘れていた。']);
  assert.deepEqual(confirmedHearts(d2).map(h => h.text), ['作ることを続けたい']);
  assert.ok(reachedStages(d2).includes('compass'));
  assert.deepEqual(journeySummary(d2).hearts, ['作ることを続けたい'], '一覧には確定したものだけ');
});

await t('一覧: 同じ id は1件(端末+クラウド)。クラウドにだけある旅も並ぶ。削除済みは出さない', () => {
  const cur = withWords({ id: 'j_a', createdAt: '2026-11-10T00:00:00Z', updatedAt: '2026-11-12T00:00:00Z' });
  const arc = withWords({ id: 'j_b', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-02T00:00:00Z', endedAt: '2026-10-02T00:00:00Z', endReason: 'completed' });
  const other = withWords({ id: 'j_c', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-02T00:00:00Z' });
  const gone = withWords({ id: 'j_d', createdAt: '2026-08-01T00:00:00Z' });
  const list = mergeIndex(cur, [arc], [], [row(cur), row(arc), row(other), row(gone, { status: 'deleted' })]);
  assert.deepEqual(list.map(e => e.id), ['j_a', 'j_b', 'j_c'], 'no duplicates, current first, then newest');
  assert.equal(list[0].where, 'current'); assert.ok(list[0].inCloud && list[0].local);
  assert.equal(list[2].where, 'cloud'); assert.equal(list[2].local, false);
  assert.equal(mergeIndex(mk(), [], [], []).length, 0, '空の下書きは並べない');
});

await t('一覧: 控え(cache)よりクラウドが新しければ、開くときに取り寄せ直す', () => {
  const old = withWords({ id: 'j_x', updatedAt: '2026-11-01T00:00:00Z' });
  const fresh = { ...old, updatedAt: '2026-11-20T00:00:00Z', future: { text: '新しい未来', turns: [], status: 'draft' } };
  const e = mergeIndex(null, [], [old], [row(fresh)])[0];
  assert.equal(e.where, 'cloud'); assert.equal(e.local, false); assert.equal(e.summary.title, '新しい未来');
  const same = mergeIndex(null, [], [old], [row(old)])[0];
  assert.equal(same.where, 'cache'); assert.equal(same.local, true);
});

await t('一覧: 別の端末で完了にした旅は、この端末に古い版があってもクラウドの状態で見せる', () => {
  const local = withWords({ id: 'j_y', updatedAt: '2026-11-01T00:00:00Z' });
  const done = { ...local, updatedAt: '2026-11-20T00:00:00Z', endedAt: '2026-11-20T00:00:00Z', endReason: 'completed' };
  const e = mergeIndex(local, [], [], [row(done)])[0];
  assert.equal(e.summary.status, 'completed'); assert.equal(e.newerInCloud, true); assert.equal(e.where, 'current'); assert.equal(e.local, true);
  assert.equal(mergeIndex(local, [], [], [row(local)])[0].newerInCloud, undefined);
});

await t('合わせる: 端末が新しい / クラウドだけ新しい / 両方変わった(どちらも消さない)', () => {
  const base = withWords({ id: 'j1', updatedAt: '2026-11-10T00:00:00Z' });
  const localNew = { ...base, updatedAt: '2026-11-12T00:00:00Z' };
  const cloudNew = { ...base, updatedAt: '2026-11-11T00:00:00Z', future: { text: '端末Bで書いた未来', turns: [], status: 'draft' } };
  assert.equal(reconcile(localNew, cloudNew, '2026-11-10T00:00:00Z').action, 'keep_local');
  const take = reconcile(base, cloudNew, '2026-11-10T00:00:00Z');
  assert.equal(take.action, 'take_cloud'); assert.equal(take.main.future.text, '端末Bで書いた未来'); assert.equal(take.copy, null);
  const localEdited = { ...base, updatedAt: '2026-11-10T12:00:00Z', messages: [...base.messages, msg('端末Aで足した言葉', '2026-11-10T12:00:00Z')] };
  const both = reconcile(localEdited, cloudNew, '2026-11-10T00:00:00Z');
  assert.equal(both.action, 'conflict');
  assert.equal(both.main.id, 'j1'); assert.equal(both.main.future.text, '端末Bで書いた未来');
  assert.notEqual(both.copy.id, 'j1'); assert.equal(both.copy.conflictOf, 'j1');
  assert.ok(both.copy.messages.some(m => m.content === '端末Aで足した言葉'), '端末の版は消えない');
  // 一度も送れていない(lastSynced なし)のにクラウドが新しい → 端末の変更は未送信として残す
  assert.equal(reconcile(localEdited, cloudNew, null).action, 'conflict');
});

await t('「この端末の版」はクラウドへ送らない(元の旅の記録を付け替えない)', async () => {
  const r = await syncDraft({ ...withWords(), conflictOf: 'j1' });
  assert.deepEqual(r, { ok: true, data: true });
});

await t('再開・完了: いまの旅は保管庫へ(消さない)。対象は保管庫から外れて「いま」に', () => {
  const cur = withWords({ id: 'j_now' });
  const target = withWords({ id: 'j_old', endedAt: 'x', endReason: 'undecided', pausedAt: 'y' });
  const r = swapIn(cur, [target], target, '2026-11-21T00:00:00Z');
  assert.equal(r.current.id, 'j_old'); assert.equal(r.current.endedAt, null); assert.equal(r.current.pausedAt, null);
  assert.deepEqual(r.archive.map(a => a.id), ['j_now']); assert.equal(r.archive[0].pausedAt, '2026-11-21T00:00:00Z');
  assert.deepEqual(swapIn(mk(), [target], target).archive, [], '空のいまは保管庫に積まない');
  const e = endJourney(cur, [target], 'completed', '2026-11-21T00:00:00Z');
  assert.equal(e.ended.endReason, 'completed'); assert.deepEqual(e.archive.map(a => a.id), ['j_now', 'j_old']); assert.equal(e.current.messages.length, 0);
  const c = completeArchived([target], 'j_old', '2026-11-22T00:00:00Z');
  assert.equal(c.ended.endReason, 'completed'); assert.equal(c.ended.endedAt, 'x', '終えた日は変えない'); assert.equal(c.archive.length, 1);
  assert.equal(completeArchived([target], 'nope').ended, null);
});

await t('控え: 最近の10件まで・同じ旅は新しい方', () => {
  const list = Array.from({ length: 14 }, (_, i) => ({ ...withWords({ id: `j${i}` }), cachedAt: `2026-11-${String(i + 1).padStart(2, '0')}` }));
  const p = pruneCache([...list, { ...list[0], cachedAt: '2026-12-31' }]);
  assert.equal(p.length, 10); assert.equal(p[0].id, 'j0');
});

await t('変化: あのとき → いま(本人の言葉だけ)/ また出会った言葉', () => {
  const d = withWords({
    messages: [msg('気持ちが動かない', '2026-11-01T00:00:00Z'), msg('AIの質問', '2026-11-01T00:01:00Z', 'ai')],
    reflections: [{ id: 'r1', taskId: 't', execution: 'done', did: '', result: '', feeling: '時間を忘れていた', discovery: '', at: '2026-12-10T00:00:00Z', followups: [] }],
  });
  const tn = thenAndNow(d);
  assert.equal(tn.then.text, '気持ちが動かない'); assert.equal(tn.now.text, '時間を忘れていた');
  assert.ok(!ownWords(d).some(w => w.text === 'AIの質問'));
  assert.equal(thenAndNow(withWords()).now, null);
  const s = (id, startedAt, hearts) => ({ ...journeySummary(withWords({ id })), startedAt, hearts });
  const list = [s('a', '2026-03-01T00:00:00Z', ['作ること', '朝']), s('b', '2026-11-01T00:00:00Z', ['作ること ', '人の笑顔'])];
  const r = recurringHearts(list);
  assert.equal(r.length, 1); assert.equal(r[0].text, '作ること'); assert.deepEqual(r[0].journeys.map(x => x.id), ['a', 'b']);
  assert.deepEqual(allHearts(list), ['作ること', '人の笑顔', '朝']);
});

console.log(`my-journey unit tests passed (${n})`);
