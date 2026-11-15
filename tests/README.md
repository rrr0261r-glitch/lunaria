# LUNARIA MVP v1.0 — テストの実行方法

AI は `MVP_MOCK=1`(費用なし)、Supabase は通信を横取りして検証する。本物の OpenAI / 本物の Supabase は使わない。

## 単体テスト(tsx)
    for f in tests/*.test.mts; do npx tsx $f; done

## DB テスト(PGlite = WASM 版 PostgreSQL。RLS・保存の連鎖・計測クエリ)
    npm i --no-save @electric-sql/pglite
    node tests/db/rls.test.mjs      # 他人のデータが見えない/変えられない/消せない
    node tests/db/chain.test.mjs    # アプリの保存順・冪等・他人の親を指せない
    node tests/db/metrics.test.mjs  # supabase/queries/mvp_metrics.sql を人工データで検証

## 画面の通しテスト(Playwright。Phase 2〜6)
    NEXT_PUBLIC_SUPABASE_URL=http://x.test NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npx next build
    MVP_MOCK=1 NEXT_PUBLIC_SUPABASE_URL=http://x.test NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npx next start -p 3112
    python3 tests/mvp-phase6.e2e.py      # 統合(AI失敗・モバイル幅も) → /tmp/mvp_posts.json を出力
    node tests/db/replay.test.mjs        # その保存データを本物のスキーマ+RLSに流し込む

※ 本番に適用する SQL は supabase/migrations/0001 → 0002 の順(Claude は適用しない)。
