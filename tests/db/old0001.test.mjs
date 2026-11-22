// 本番に「古い版の 0001」(関数名 set_updated_at)が適用済みの場合を再現し、0002b → 0003 → 0004 で直ることを確かめる。
//   node tests/db/old0001.test.mjs
// 2026-11-22: 本番の REST で 0001 のテーブルはある・0003 のテーブルは無いことを確認(読み取りのみ)。
// 0001 の関数名を変える前(コミット 7471841)の版が適用された可能性があるため。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, as, A } from './harness.mjs';

const read = f => readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8').replace(/create extension if not exists pgcrypto;/g, '');
const status = readFileSync(new URL('../../supabase/checks/status.sql', import.meta.url), 'utf8');
// 古い版の 0001 = 今の 0001 の関数名を一般的な名前に戻したもの(違いは関数名だけ)
const OLD_0001 = read('0001_mvp_core.sql').replaceAll('lunaria_set_updated_at', 'set_updated_at');

async function prod({ customFn = false } = {}) {
  const db = await makeDb({ migrations: false });
  await db.exec(`
    create or replace function public.set_updated_at() returns trigger language plpgsql as $$ ${customFn ? 'begin new.updated_at = now(); new.main_star = coalesce(new.main_star, old.main_star); return new; end' : 'begin new.updated_at = now(); return new; end'} $$;
    create table public.profiles (id uuid primary key references auth.users(id), main_star text, updated_at timestamptz default now());
    create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
    insert into public.profiles (id, main_star) values ('${A}', 'star_a');
  `);
  return db;
}
const run = async (db, sql) => { try { await db.exec(sql); return null; } catch (e) { await db.exec('rollback;').catch(() => {}); return String(e.message); } };
const check = async db => Object.fromEntries((await db.query(status)).rows.map(r => [r['確認項目'], r]));
const ROW = '古い版の 0001 の跡がない(set_updated_at の上書き)';
const updProfile = db => run(db, `update profiles set main_star = 'star_b' where id = '${A}'`);

// ── 古い 0001 が本番の set_updated_at を上書きし、profiles の更新が壊れる(問題の再現)──
const db = await prod();
assert.equal(await run(db, OLD_0001), null);
assert.match(await updProfile(db) ?? '', /version/, 'old 0001 breaks profiles updates');
let c = await check(db);
assert.equal(c[ROW]['結果'], 'NG'); assert.match(c[ROW]['詳細'], /0002b/); assert.match(c[ROW]['詳細'], /profiles/); assert.match(c[ROW]['詳細'], /journeys/);

// 0002 → 0002b で直る
assert.equal(await run(db, read('0002_scope_references.sql')), null);
assert.equal(await run(db, read('0002b_repair_old_0001.sql')), null);
assert.equal(await updProfile(db), null, 'profiles updates work again');
assert.equal((await db.query(`select main_star from profiles`)).rows[0].main_star, 'star_b');
c = await check(db);
assert.equal(c[ROW]['結果'], 'OK');
// LUNARIA のトリガーは新しい関数へ(version が進む)
const jid = (await as(db, A, `insert into journeys(idempotency_key) values ('j1') returning id`)).rows[0].id;
await as(db, A, `update journeys set goal = 'x' where id = $1`, [jid]);
assert.equal((await as(db, A, `select version from journeys`)).rows[0].version, 2);
const fnOf = async t => (await db.query(`select p.proname from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid where tg.tgrelid = $1::regclass and not tg.tgisinternal`, [`public.${t}`])).rows.map(r => r.proname);
assert.deepEqual(await fnOf('journeys'), ['lunaria_set_updated_at']);
assert.deepEqual(await fnOf('profiles'), ['set_updated_at']);
// 0003 → 0004 が通り、NG なし。0002b は再実行しても同じ
assert.equal(await run(db, read('0003_history_sync.sql')), null);
assert.equal(await run(db, read('0004_journey_keep_newer.sql')), null);
assert.equal(await run(db, read('0002b_repair_old_0001.sql')), null);
c = await check(db);
assert.ok(!Object.values(c).some(r => r['結果'] === 'NG'), JSON.stringify(Object.values(c).filter(r => r['結果'] === 'NG')));
for (const k of ['0003 の状態', '0004 の状態(Journey を古い版で上書きしない)']) assert.match(c[k]['詳細'], /適用済み/, k);
assert.equal(await updProfile(db), null);

// ── 0002b を飛ばしても 0003 は止まらない(関数を自分で用意する)──
const db2 = await prod();
assert.equal(await run(db2, OLD_0001), null);
assert.equal(await run(db2, read('0002_scope_references.sql')), null);
assert.equal(await run(db2, read('0003_history_sync.sql')), null, '0003 works on old 0001');
assert.equal(await run(db2, read('0004_journey_keep_newer.sql')), null);
assert.equal((await check(db2))[ROW]['結果'], 'NG', 'still reports the old 0001 trace until 0002b');

// ── アプリ独自の set_updated_at(古い 0001 の中身ではない)には触らない ──
const db3 = await prod({ customFn: true });
for (const f of ['0001_mvp_core.sql', '0002_scope_references.sql', '0002b_repair_old_0001.sql', '0003_history_sync.sql', '0004_journey_keep_newer.sql'])
  assert.equal(await run(db3, read(f)), null, f);
assert.match((await db3.query(`select prosrc from pg_proc where proname = 'set_updated_at'`)).rows[0].prosrc, /coalesce\(new.main_star/, 'custom function untouched');
assert.equal((await check(db3))[ROW]['結果'], 'OK');

console.log('old 0001 repair (0002b) tests passed');
