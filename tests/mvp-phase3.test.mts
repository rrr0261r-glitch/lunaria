/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — npx tsx tests/mvp-phase3.test.mts
import assert from 'node:assert/strict';
import { parsePlan, parseRoutes } from '../lib/mvp/schema.ts';

const route = (title: string, extra = {}) => ({ title, policy: '小さな一歩から積み上げる', milestones: ['試す', '確かめる'], period: '半年が目安', burden: '週に数時間', obstacles: ['時間'], countermeasures: ['枠を決める'], alternatives: ['延ばす'], unverified: ['費用は未確認'], ...extra });
// 3つの異なるルートはOK
assert.ok(parseRoutes({ routes: [route('A案'), route('B案'), route('C案')] }).ok);
// 2つ・同名は NG
assert.equal(parseRoutes({ routes: [route('A案'), route('B案')] }).ok, false);
assert.equal(parseRoutes({ routes: [route('A案'), route('A案'), route('C案')] }).ok, false);
// 根拠のない成功確率・%・断定は、そのルートごと除外 → 3つ揃わず NG
assert.equal(parseRoutes({ routes: [route('A案'), route('B案', { policy: '成功率は80%です' }), route('C案')] }).ok, false);
assert.equal(parseRoutes({ routes: [route('A案'), route('B案', { burden: '必ず成功する' }), route('C案')] }).ok, false);
// 全項目が揃っていないルートは NG(比較できない)
const noBurden = route('B案'); delete noBurden.burden;
assert.equal(parseRoutes({ routes: [route('A案'), noBurden, route('C案')] }).ok, false);

const ctx = { today: '2026-11-14', deadline: '2027-02-12', weeklyHours: 2, level: 'own_pace' };
const ms = [{ title: 'M1', due: '2026-12-01' }, { title: 'M2', due: '2030-01-01' }];
const task = (title, m, due, priority, minutes) => ({ milestone: m, title, due, priority, minutes });
let r = parsePlan({ milestones: ms, tasks: [task('一歩', 0, '2026-11-16', 1, 30), task('二番目', 1, '2026-12-20', 2, 60)] }, ctx);
assert.ok(r.ok && r.data.tasks.length === 2 && r.data.trimmed === 0);
// 期限が範囲外なら期限内に丸める
assert.equal(r.data.milestones[1].due, '2027-02-12');
// 量が多すぎる → 優先度が低く期限が遅いものから減らし、最初の一歩は残す
const many = [task('一歩', 0, '2026-11-16', 1, 60), ...Array.from({ length: 12 }, (_, i) => task('t' + i, 1, '2027-01-0' + (i % 9 + 1), 3, 120))];
r = parsePlan({ milestones: ms, tasks: many }, ctx);
assert.ok(r.ok && r.data.trimmed > 0 && r.data.tasks.some(t => t.title === '一歩'));
assert.equal(r.data.tasks[r.data.firstIndex].title, '一歩');
const total = r.data.tasks.reduce((s, t) => s + t.minutes, 0);
assert.ok(total <= 2 * 60 * 13 * 0.5, 'capacity');
// 挑戦レベルが高いほど多く残る
const serious = parsePlan({ milestones: ms, tasks: many }, { ...ctx, level: 'serious' });
assert.ok(serious.ok && serious.data.tasks.length > r.data.tasks.length);
// 不正入力
assert.equal(parsePlan({ milestones: [ms[0]], tasks: [] }, ctx).ok, false);
assert.equal(parsePlan({ milestones: ms, tasks: [task('x', 0, '2026-12-01', 1, 30)] }, { ...ctx, deadline: '2026-01-01' }).ok, false);
assert.equal(parsePlan({ milestones: ms, tasks: [task('成功率90%', 0, '2026-12-01', 1, 30)] }, ctx).ok, false);
assert.equal(parsePlan({ milestones: ms, tasks: [task('x', 0, '2026-12-01', 1, 30)] }, { ...ctx, weeklyHours: 0 }).ok, false);
console.log('phase3 unit tests passed');
