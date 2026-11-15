// @ts-nocheck
// OpenAI共通関数の単体テスト(SDKはモック。実APIは呼ばない・費用なし)
import assert from 'node:assert/strict';
import { generateText, AiError, __setClientForTest } from '../lib/ai/openai';
import { callAiJson } from '../lib/mvp/ai';

const mk = (res: any, spy?: (a: any) => void) => ({ responses: { create: async (a: any) => { spy?.(a); if (res instanceof Error) throw res; return res; } } });
const ok = { output: [{ type: 'message', content: [{ type: 'output_text', text: '{"a":1}' }] }], output_text: '```json\n{"a":1}\n```', usage: { input_tokens: 10, output_tokens: 5 } };

delete process.env.OPENAI_API_KEY;
__setClientForTest(null);
await assert.rejects(generateText({ prompt: 'x', maxTokens: 10 }), (e: any) => e.kind === 'ai_unavailable');

let seen: any;
__setClientForTest(mk(ok, a => (seen = a)) as any);
const r = await generateText({ prompt: 'p', system: 's', maxTokens: 99 });
assert.equal(r.usage.input_tokens, 10);
assert.equal(seen.store, false, 'store:false で状態を残さない');
assert.equal(seen.max_output_tokens, 99);
assert.equal(seen.instructions, 's');

const rf = { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }], output_text: '' };
__setClientForTest(mk(rf) as any);
await assert.rejects(generateText({ prompt: 'x', maxTokens: 1 }), (e: any) => e.kind === 'refusal');

__setClientForTest(mk({ output: [], output_text: '  ' }) as any);
await assert.rejects(generateText({ prompt: 'x', maxTokens: 1 }), (e: any) => e.kind === 'empty');

__setClientForTest(mk(new Error('boom')) as any);
await assert.rejects(generateText({ prompt: 'x', maxTokens: 1 }), (e: any) => e instanceof AiError && e.kind === 'api_error');

// callAiJson: フェンス付きJSON→検証
__setClientForTest(mk(ok) as any);
const good = await callAiJson({ action: 't', prompt: 'p', parse: (x: any) => ({ ok: true, data: x }) });
assert.deepEqual(good, { ok: true, data: { a: 1 } });
const bad = await callAiJson({ action: 't', prompt: 'p', parse: () => ({ ok: false, error: 'nope' }) });
assert.equal(bad.ok, false);
__setClientForTest(mk({ output: [], output_text: 'not json' }) as any);
assert.equal((await callAiJson({ action: 't', prompt: 'p', parse: (x: any) => ({ ok: true, data: x }) })).error, 'bad_json');
console.log('ai-openai OK');
