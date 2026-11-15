/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/mvp-phase4.test.mts
import assert from 'node:assert/strict';
import { suggestReflectionDate, normalizeDraft, newDraft } from '../lib/mvp/journey.ts';

const T = '2026-11-14';
assert.equal(suggestReflectionDate('own_pace', T, '2027-03-01', null), '2026-11-28'); // 14日後
assert.equal(suggestReflectionDate('steady', T, '2027-03-01', null), '2026-11-21');   // 7日後
assert.equal(suggestReflectionDate('serious', T, '2027-03-01', null), '2026-11-19');  // 5日後
// 最初の一歩の期限が早ければ、その翌日
assert.equal(suggestReflectionDate('own_pace', T, '2027-03-01', '2026-11-16'), '2026-11-17');
// 最初の一歩が遅い・過去なら、通常の間隔のまま
assert.equal(suggestReflectionDate('steady', T, '2027-03-01', '2026-12-30'), '2026-11-21');
assert.equal(suggestReflectionDate('steady', T, '2027-03-01', '2026-01-01'), '2026-11-21');
// 期限を超えない
assert.equal(suggestReflectionDate('own_pace', T, '2026-11-18', null), '2026-11-18');
// Phase 3 までの下書きを読んでも compass が補われる
const old = newDraft(); delete old.compass;
assert.deepEqual(normalizeDraft(old).compass, { nextReflectionOn: null, reflectionEdited: false, observationDays: 14 });
console.log('phase4 unit tests passed');
