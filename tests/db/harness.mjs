// PGlite(WASM版 PostgreSQL)で Supabase 相当の環境を作り、migration を適用するテスト用ハーネス。
// 実行前に: npm i --no-save @electric-sql/pglite
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

export const A = '11111111-1111-1111-1111-111111111111';
export const B = '22222222-2222-2222-2222-222222222222';

export async function makeDb({ migrations = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public, auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users values ('${A}'), ('${B}');
  `);
  if (migrations) {
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8').replace(/create extension if not exists pgcrypto;/g, '')); // PGliteに pgcrypto は無い(Supabaseにはある。gen_random_uuid は標準機能)
  }
  return db;
}
/** 指定ユーザー(authenticated)として SQL を実行する */
export async function as(db, uid, sql, params) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role;'); }
}
export async function asErr(db, uid, sql, params) {
  try { await as(db, uid, sql, params); return null; } catch (e) { return String(e.message); }
}
