/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/mvp-phase6.test.mts
import assert from 'node:assert/strict';
import { deriveEvents } from '../lib/mvp/events.ts';
import { newDraft, normalizeDraft } from '../lib/mvp/journey.ts';

const d = newDraft(); d.id = 'j1'; d.createdAt = '2026-11-14T00:00:00.000Z';
d.messages = [{ id: 'm1', role: 'ai', content: 'q', at: '2026-11-14T00:01:00.000Z' }, { id: 'm2', role: 'user', content: 'u', at: '2026-11-14T00:02:00.000Z' }];
d.plan.firstConfirmedAt = '2026-11-14T01:00:00.000Z'; d.plan.firstTaskId = 't1';
d.plan.tasks = [{ id: 't1', doneAt: '2026-11-15T00:00:00.000Z' }, { id: 't2', doneAt: null }];
d.plan.revisions = [{ id: 'v1', at: '2026-11-14T02:00:00.000Z' }];
d.reflections = [{ id: 'r1', execution: 'not_started', at: '2026-11-15T01:00:00.000Z' }];
d.choices = [{ id: 'c1', at: '2026-11-15T02:00:00.000Z', choice: 'review_goal' }];
const ev = deriveEvents(d);
assert.deepEqual(ev.map(e => e.type), ['journey_started', 'first_message', 'plan_confirmed', 'plan_regenerated', 'task_done', 'reflection_recorded', 'choice_review_goal']);
assert.equal(ev.find(e => e.type === 'first_message').at, '2026-11-14T00:02:00.000Z'); // AIの発言ではなく本人の最初の発言
assert.equal(ev.find(e => e.type === 'task_done').payload.first_action, true);
// 同じ下書きなら、何度導出しても同じキー(重複しない)
assert.deepEqual(deriveEvents(d).map(e => e.key), ev.map(e => e.key));
assert.equal(new Set(ev.map(e => e.key)).size, ev.length);
// 未確定・未記録のものはイベントにならない
const fresh = newDraft();
assert.deepEqual(deriveEvents(fresh).map(e => e.type), ['journey_started']);
// 観察期間の初期値は14日。古い下書きにも補われる
assert.equal(normalizeDraft({ ...newDraft(), compass: { nextReflectionOn: null, reflectionEdited: false } }).compass.observationDays, 14);
console.log('phase6 unit tests passed');
