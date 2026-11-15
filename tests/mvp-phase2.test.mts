/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — node --experimental-strip-types で直接実行
import assert from 'node:assert/strict';
import { parseDiscovery, parseTurn } from '../lib/mvp/schema.ts';
import { confirmedFacts, newDraft } from '../lib/mvp/journey.ts';

const user = 'NYで事業を立ち上げたい。でも時間が足りない';
// 引用が本人の文章にあれば statement のまま
let r = parseDiscovery({ items: [{ kind: 'wish', text: 'NYで事業', origin: 'statement', quote: 'NYで事業を立ち上げたい' }] }, user);
assert.ok(r.ok && r.data[0].origin === 'statement' && r.data[0].quote);
// 引用が実在しない statement は AI仮説に落とす
r = parseDiscovery({ items: [{ kind: 'wish', text: '独立したい', origin: 'statement', quote: '独立したいです' }] }, user);
assert.ok(r.ok && r.data[0].origin === 'ai_hypothesis' && r.data[0].quote === null);
// possibility は常に仮説
r = parseDiscovery({ items: [{ kind: 'possibility', text: 'x', origin: 'statement', quote: 'NYで事業' }] }, user);
assert.ok(r.ok && r.data[0].origin === 'ai_hypothesis');
// 不正な形・空
assert.equal(parseDiscovery({ items: [] }, user).ok, false);
assert.equal(parseDiscovery({ items: [{ kind: 'bogus', text: 'x' }] }, user).ok, false);
assert.equal(parseDiscovery(null, user).ok, false);
// 質問は1つ、ready は true のときだけ
assert.equal(parseTurn({ intent: 'いまの状況を知りたいので', question: 'どんな状況ですか？どう思いますか？' }).ok, false);
assert.equal(parseTurn({ intent: 'いまの状況を知りたいので', question: 'いま、どんな状況ですか？' , ready: 'yes'}).data.ready, false);
assert.equal(parseTurn({ intent: 'いまの状況を知りたいので', question: 'いま、どんな状況ですか？', ready: true }).data.ready, true);

// 後続AIに渡す「確定事実」: 承認済みの本人発言/要約だけ。仮説は承認しても渡さない
const d = newDraft();
const base = { kind: 'wish', text: 't', quote: null, messageId: null, edited: false, origin: 'statement' };
d.discovery = [
  { ...base, id: '1', source: 'user_statement', status: 'confirmed' },
  { ...base, id: '2', source: 'user_statement', status: 'draft' },
  { ...base, id: '3', source: 'user_statement', status: 'held' },
  { ...base, id: '4', source: 'ai_hypothesis', status: 'confirmed' },
  { ...base, id: '5', source: 'ai_summary', status: 'confirmed' },
  { ...base, id: '6', source: 'user_statement', status: 'deleted' },
];
assert.deepEqual(confirmedFacts(d).map(i => i.id), ['1', '5']);
console.log('phase2 unit tests passed');
