/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — node --experimental-strip-types で直接実行するテスト(.ts拡張子のimportを使うため)
import assert from 'node:assert/strict';
import { extractJson } from '../lib/mvp/json.ts';
import { isUsableAsFact } from '../lib/mvp/types.ts';

assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
assert.deepEqual(extractJson('はい。\n{"a":1}\nです'), { a: 1 });
assert.equal(extractJson(''), null);
assert.equal(extractJson('JSONではない'), null);
assert.equal(extractJson('{壊れた'), null);

assert.equal(isUsableAsFact({ status: 'confirmed', source_type: 'user_statement' }), true);
assert.equal(isUsableAsFact({ status: 'confirmed', source_type: 'ai_hypothesis' }), false); // 確認済みでも仮説は事実扱いしない
assert.equal(isUsableAsFact({ status: 'draft', source_type: 'user_statement' }), false);
assert.equal(isUsableAsFact({ status: 'held', source_type: 'user_statement' }), false);
assert.equal(isUsableAsFact({ status: 'confirmed', source_type: 'external_unverified' }), false);
console.log('phase1 tests passed');
