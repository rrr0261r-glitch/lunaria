// プレビュー専用 Supabase に1回で貼り付ける SQL(setup_preview.sql)を作る。
//   node supabase/preview/build.mjs
// 中身 = 既存アプリのテーブル(legacy_tables.sql) + migrations の 0001 → 0002 → 0003 → 0004 + アプリ用の許可(grants.sql)。
// 0002b は古い版の 0001 の修復用なので、新しく作るプロジェクトには不要(入れても何もしない)。
// migrations を変えたら、このスクリプトを実行し直す(tests/db/preview.test.mjs が古いままを検出する)。
import { readFileSync, writeFileSync } from 'node:fs';

const here = new URL('./', import.meta.url);
const mig = new URL('../migrations/', import.meta.url);
export const PARTS = ['legacy_tables.sql', '0001_mvp_core.sql', '0002_scope_references.sql', '0003_history_sync.sql', '0004_journey_keep_newer.sql', 'grants.sql'];

export function buildPreviewSql() {
  const head = `-- LUNARIA — プレビュー専用 Supabase の初期設定(この1ファイルを SQL Editor に貼り付けて1回 Run)
-- ※ 本番には実行しない。自動生成: node supabase/preview/build.mjs(直接編集しない)
-- 中身: ${PARTS.join(' → ')}
`;
  return head + PARTS.map(f => {
    const src = readFileSync(new URL(f, /^\d/.test(f) ? mig : here), 'utf8');
    return `\n-- ════════ ${f} ════════\n${src.trim()}\n`;
  }).join('');
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/').replace(/^\//, '')}`) {
  writeFileSync(new URL('setup_preview.sql', here), buildPreviewSql());
  console.log('wrote supabase/preview/setup_preview.sql');
}
