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

## B. Vercel: 操作は不要(プログラム側で切り替える)

Vercel の環境変数は**触らなくてよい**(本番の値が Preview に入ったままで大丈夫)。
- `next.config.ts`: Vercel のプレビュー(`VERCEL_ENV=preview`)のビルドでは、`lib/preview-env.ts` のプレビュー用 Supabase に差し替える。
  万一、プレビューが本番の Supabase を向いていたら、ビルドを止める(安全装置)
- `lib/ai/mode.ts`: プレビューでは、API キーがあっても AI は常にモック(費用が出ない)
- どの名前のブランチのプレビューでも同じ(本番の Supabase にはつながらない)
- 確認(ローカル): プレビューとしてビルドすると、埋め込まれる Supabase はプレビュー用だけ(本番の ID は0件)。本番のビルドはその逆

確認だけ: プロジェクト → **Settings** → **Deployment Protection** で **Vercel Authentication** が **ON**(Standard Protection)であること → プレビューの URL はあなたしか開けない

プレビュー用 Supabase を作り直したときは、`lib/preview-env.ts` の URL と anon キーを新しいものに書き換える。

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
