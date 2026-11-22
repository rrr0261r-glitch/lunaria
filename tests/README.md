# LUNARIA MVP — テストの実行方法

AI はモック(費用なし)、Supabase は通信を横取りして検証する。本物の OpenAI / 本物の Supabase は使わない。
`OPENAI_API_KEY` を空にして実行すると、`MVP_MOCK` が無くても自動でモックになる(`lib/ai/mode.ts`)。

## 単体テスト(tsx)
    for f in tests/*.test.mts; do NEXT_PUBLIC_SUPABASE_URL=http://x.test NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy OPENAI_API_KEY= npx tsx $f; done

## DB テスト(PGlite = WASM 版 PostgreSQL。RLS・保存の連鎖・計測クエリ)
    npm i --no-save @electric-sql/pglite
    node tests/db/rls.test.mjs      # 他人のデータが見えない/変えられない/消せない
    node tests/db/chain.test.mjs    # アプリの保存順・冪等・他人の親を指せない
    node tests/db/upgrade.test.mjs  # 既存データのある DB に 0001→0002→0003(既存データ・関数が変わらない・再実行/順番違いでも壊れない)
    node tests/db/sync.test.mjs     # 0003: Journal/Reflect/仮説の同期テーブル・RLS・古い版で上書きしない
    node tests/db/metrics.test.mjs  # supabase/queries/mvp_metrics.sql を人工データで検証
    node tests/db/preview.test.mjs  # プレビュー専用 Supabase の初期設定(setup_preview.sql)を1回で適用できる
    node tests/db/old0001.test.mjs  # 本番に古い版の 0001 がある場合: 問題の再現 → 0002b で修復 → 0003・0004 が通る
    node tests/db/journey-sync.test.mjs  # 0004: Journey を古い版で上書きしない・重複しない・他人の行に触れない

## 画面の通しテスト(Playwright for Python。Phase 2〜7)
    pip install playwright && python -m playwright install chromium
    NEXT_PUBLIC_SUPABASE_URL=http://x.test NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy OPENAI_API_KEY= npx next build
    MVP_MOCK=1 OPENAI_API_KEY= NEXT_PUBLIC_SUPABASE_URL=http://x.test NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npx next start -p 3112
    python tests/my-journey.e2e.py      # My Journey: 2台の端末で表示・再開・取り込み・同時編集(両方残す)・完了・クラウド不通
    python tests/login-p5.e2e.py        # ログイン画面: 登録済みのメールでログイン / はじめて登録 の呼び分け
    python tests/safety-p5.e2e.py       # Phase 5: 同一端末のアカウント分離・引き継ぎ・同期/復元/再試行・5分類・回数制限の表示
    python tests/history-p4.e2e.py      # Phase 4 仕様書: 記録の統合・Reflect・Evolution・Discovery(完了条件1〜12)
    python tests/mvp-phase7.e2e.py      # 自由移動・休止/終了・別の見方・Journal回帰・根拠・モバイル
    python tests/mvp-phase6.e2e.py      # 統合(AI失敗・モバイル幅も) → <一時フォルダ>/mvp_posts.json を出力
    node tests/db/replay.test.mjs       # その保存データを本物のスキーマ+RLSに流し込む

環境変数: `BASE`(既定 http://localhost:3112)、`PW_CHROME`(Chromium の実行ファイルを指定する場合)。
Windows では `PYTHONIOENCODING=utf-8` を付けると日本語の出力が化けない。

※ 本番に適用する SQL は supabase/migrations/0001 → 0002 → 0002b → 0003 → 0004 の順(Claude は適用しない)。
