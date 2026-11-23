# プレビュー専用 Supabase の作り方(1回だけ・15〜20分)

目的: Vercel のプレビュー(ブランチごとの確認用 URL)が、**本番の Supabase に一切触れない**ようにする。
本番の Supabase・本番の Vercel(Production)の設定は変えません。
画面の表記は、ダッシュボードの更新で少し変わることがあります。

---

## A. Supabase: プレビュー用のプロジェクトを作る

1. https://supabase.com/dashboard →**New project**
   - Name: `lunaria-preview`(わかれば何でもよい)
   - Database Password: 自動生成でよい(使わないが、念のため控える)
   - Region: 本番と同じ地域(例: Northeast Asia (Tokyo))
   - **Create new project** → 1〜2分待つ
2. 左のメニュー **SQL Editor** → **+ New query**
   - `supabase/preview/setup_preview.sql` の中身を**すべて**貼り付けて **Run**
   - 「destructive operations」の確認が出たら **Run this query**
   - **Success. No rows returned** なら OK
3. もう一度 **+ New query** → `supabase/checks/status.sql` を貼り付けて **Run**
   - 「0001〜0004 の状態」がすべて **適用済み**、**NG が無い**こと
4. 左のメニュー **Authentication** → **Sign In / Providers**
   - **Allow anonymous sign-ins** を **ON** → Save
   - **Email** が有効になっていること
5. 左のメニュー **Authentication** → **URL Configuration**
   - **Site URL**: `http://localhost:3000`(プレビュー用なので本番の URL は入れない)
   - **Redirect URLs** に2つ追加 → Save
     - `https://*-<Vercelのチーム名>.vercel.app/**`
     - `http://localhost:3000/**`
   - `<Vercelのチーム名>` は、Vercel の画面の URL `vercel.com/<ここ>/lunaria` の部分です
6. 左下の **Project Settings** → **API**(または **API Keys**)で、次の2つを控える
   - **Project URL**(`https://xxxx.supabase.co`)
   - **anon / public** キー(または **publishable** キー)。**service_role / secret は使わない**

## B. Vercel: プレビューだけ、新しい Supabase を使うようにする

プロジェクト → **Settings** → **Environment Variables**

**今ある変数は編集・削除しない**(Secret の変数は種類を変えられず、編集画面で Save できないことがある)。
代わりに「ブランチ `preview/my-journey` のプレビューだけ」に使う値を足す。ブランチを指定した値は、同じ名前の Preview の値より優先される(Vercel の仕様)。

1. **Add New**(新しく追加)を3つ。どれも次のとおりに設定する
   - Environments: **Preview だけ**にチェック(Production・Development は外す)
   - Git Branch: `preview/my-journey`
   - 種類(Type)が選べるなら **Config**(`NEXT_PUBLIC_` の値はブラウザに公開される値なので Secret にしなくてよい)

   | Key | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | A-6 の Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | A-6 の anon / publishable キー |
   | `LUNARIA_AI_MODE` | `mock`(これがあれば API キーが残っていても AI はモック。`OPENAI_API_KEY` は触らなくてよい) |
2. 一覧で、同じ名前が2行ずつ並んでいることを確認(既存: Production と Preview / 新しい: Preview(`preview/my-journey`))
3. 注意: 別の Supabase を使うのは **ブランチ `preview/my-journey` のプレビューだけ**。ほかの名前のブランチを push すると、そのプレビューは本番の Supabase につながる。お試しはいつもこのブランチで行う
4. プロジェクト → **Settings** → **Deployment Protection**
   - **Vercel Authentication** が **ON**(Standard Protection)であること → プレビューの URL はあなたしか開けない

ここまで終わったら「できた」と伝えてください。Claude がプレビュー用のブランチを GitHub に push し、Vercel がプレビューを作ります(`main` と本番の画面は変わりません)。

## C. プレビューが本番につながっていないことの確認(push のあと)

1. Vercel の **Deployments** でプレビューの URL を開く(Production と書かれていない方)
2. 「旅路」で1文書いて送る → 保存状態が「クラウドと同期済み」
3. **プレビュー用**の Supabase → **Table Editor** → `journeys` に1行増えている
4. **本番**の Supabase → **Table Editor** → `journeys` は増えていない
5. 3 と 4 のとおりなら、プレビューで自由に試して大丈夫です(`docs/PRODUCTION_SETUP.md` の 5〜7 章の確認をプレビューで行う)

## メモ

- プレビュー用 Supabase のデータは、散らかっても問題ありません。作り直したいときは、プロジェクトを消して A からやり直せます。
- 新しい SQL(0005 など)を足すときは、先にプレビュー用で実行して確かめてから本番に実行します。
  `setup_preview.sql` は `node supabase/preview/build.mjs` で作り直せます(`tests/db/preview.test.mjs` が古いままを検出します)。
- 既存アプリのテーブル(`profiles` / `readings` / `daily_energy`)は、本番の正確な定義が手元に無いため、アプリのコードから作っています(`supabase/preview/legacy_tables.sql`)。
  `readings` と `daily_energy` は、サーバーがログイン情報なしで読み書きするため、プレビューでは誰でも読み書きできる設定です。本番がどうなっているかは、利用者を迎える前に一度確認するのがおすすめです。
