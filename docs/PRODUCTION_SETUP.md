# LUNARIA 本番接続の手順(Supabase / Vercel)

最終更新: 2026-11-21 / 対象コミット: `phase5/safety-sync` の `a8009bf`(My Journey・Compass・別端末同期)
**Claude は本番DBの変更・push・デプロイをしていません。** この手順はユーザーが管理画面で行うためのものです。
Supabase・Vercel の画面の表記は、ダッシュボードの更新で少し変わることがあります。

---

## 1. 適用するSQLと順番

> **本番の現状(2026-11-22、アプリ用キーで読み取りのみ確認)**: 0001 のテーブル(`journeys` など)は**すでにある**。0003 のテーブル(`journal_entries` など)は**無い**。0002 は不明。
> 0001 は、関数名を変える前の古い版が適用された可能性があります。その場合、既存アプリの `set_updated_at()` が上書きされ、
> `profiles` などの更新がエラーになっている可能性があります → 4-1 の `status.sql` の「古い版の 0001 の跡がない」で確認し、NG なら 0002b で直ります。

| 順 | ファイル | 内容 | 既存データへの影響 |
|---|---|---|---|
| 0 | `supabase/checks/status.sql` | **確認用(読み取りのみ)**。適用前・各ステップの後に実行 | なし |
| 1 | `supabase/migrations/0001_mvp_core.sql` | Journey 等の15テーブル + RLS + `ai_usage` | 新しいテーブルを作るだけ |
| 2 | `supabase/migrations/0002_scope_references.sql` | 0001 のポリシーを作り直す(他人の行を参照する行を作れなくする) | 0001 のテーブルのポリシーだけ |
| 2b | `supabase/migrations/0002b_repair_old_0001.sql` | 古い版の 0001 の修復: LUNARIA のトリガーを `lunaria_set_updated_at()` に付け替え、`set_updated_at()` が古い 0001 の中身のときだけ updated_at だけを進める形に戻す | 古い 0001 の跡が無ければ何もしない。アプリ独自の `set_updated_at()` には触らない。再実行しても同じ |
| 3 | `supabase/migrations/0003_history_sync.sql` | Journal/Reflect/仮説/保留の5テーブル + RLS、Discovery に「天秤」を追加、`ai_usage` の索引 | `discovery_items` の制約を広げるだけ(既存の行はすべて有効のまま) |
| 4 | `supabase/migrations/0004_journey_keep_newer.sql` | My Journey(別の端末で旅を見る・再開する)のため、Journey を古い端末の版で上書きしないトリガー | 関数とトリガーの追加のみ。既存の行・列・ポリシーは変えない。再実行しても壊れない |

**ローカルで確認したこと**(`tests/db/upgrade.test.mjs`, PGlite = PostgreSQL 互換):
- 既存の `profiles` / `readings` / `daily_energy` を模したテーブルとデータは、適用後も変わらない。
- 既存のアプリの関数(`set_updated_at` 等の一般的な名前)を上書きしない(LUNARIA の関数は `lunaria_` で始まる名前に変更済み)。
- 各ファイルは1つのトランザクション(`begin; … commit;`)。**途中でエラーになったら、そのファイルの変更はすべて取り消される**。
- 二重に実行しても壊れない(0001・0003 はエラーで止まり何も変わらない。0002 は同じポリシーを作り直すだけ)。
- 順番を間違えて 0003 を先に実行しても、エラーで止まり何も作られない。

**ローカルで確認できないこと**: 本番に、同じ名前のテーブル(例: `reflections`, `journeys`)が既にあるかどうか。→ 手順 4-1 の `status.sql` で確認します(あれば NG と表示されるので、そこで止めて連絡してください)。

---

## 2. 必要な環境変数(Vercel)

| 変数 | 値 | 必須 | 備考 |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase の Project URL | 必須 | ブラウザに公開される値(問題なし) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon(public)キー、または publishable キー | 必須 | **service_role / secret キーは絶対に入れない** |
| `LUNARIA_AI_MODE` | `mock` | 推奨 | OpenAI の課金設定が済むまでモックに固定(キーがあっても呼ばない) |
| `OPENAI_API_KEY` | OpenAI のキー | 実AIを使う時だけ | `NEXT_PUBLIC_` を付けない |
| `OPENAI_MODEL` | `gpt-6.1-sol` | 実AIを使う時は必須 | 2026-11-21 にこのアカウントで利用できることを確認済み(テスト費用 約$0.15) |
| `AI_LIMIT_PER_MINUTE` / `AI_LIMIT_PER_HOUR` / `AI_LIMIT_PER_DAY` | 例: 6 / 40 / 150 | 任意 | 未設定なら左の既定値 |
| `AI_TIMEOUT_MS` | 例: 45000 | 任意 | 未設定なら 45 秒 |
| `OPENAI_REASONING_EFFORT` | `low` | 推奨 | 考える量。多いと出力の上限に達して答えが切れることがある(テストは `low` で実施) |

本番に**設定しない**もの: `MVP_MOCK`, `EXPLORE_MOCK`(開発・テスト用)、`ANTHROPIC_API_KEY`(アプリでは使わない)。

---

## 3. 作業の順番(全体)

1. Supabase: 確認 → 認証の設定 → SQL の適用(このファイルの 4 章)
2. Vercel: 環境変数を設定(2 章)
3. GitHub へ push → Vercel が自動でデプロイ。
   いまの作業は `phase5/safety-sync` ブランチにあり、ローカルの `main` より1コミット進んでいます(`a8009bf`)。`main` も GitHub には未 push です。
   `main` に取り込む(マージ)か、Vercel のプレビュー(ブランチごとのURL)で先に確認するかを選んでください
4. 2つのアカウントで確認(5 章)→ My Journey の確認(6 章)→ スマホの確認(7 章)

**SQL を適用する前にデプロイしない**でください(同期が「再試行が必要」のままになり、Journey で「天秤」カードを作ると Journey の同期も失敗します。端末の記録は消えません)。
0004 だけ適用し忘れた場合も、アプリは動きます。ただし、古い端末からの同期で、別の端末で進めた Journey が古い版に戻ることがあります(どの版も端末には残ります)。

---

## 4. Supabase の管理画面での操作(画面の順番)

### 4-0. プロジェクトを開く
1. https://supabase.com/dashboard にログイン
2. LUNARIA のプロジェクトを選ぶ(URL が `https://<プロジェクトID>.supabase.co` のもの)

### 4-1. 適用前の確認(読み取りのみ)
1. 左のメニュー **SQL Editor** を開く
2. 右上の **+ New query**(または「New SQL snippet」)
3. `supabase/checks/status.sql` の中身をすべて貼り付けて **Run**
4. 結果の表を確認:
   - 「0001 の状態」: **OK(未適用)** なら 0001 から。**INFO(適用済み)** なら 0001 は飛ばす(本番は 2026-11-22 時点でこちらの見込み)
   - 「古い版の 0001 の跡がない」が **NG** なら、0002b で直ります(そのまま 4-3 へ)
   - **それ以外の NG が1つもない**こと(あれば、ここで止めて結果を共有してください)
   - 「参考: 既存テーブルの行数」をメモしておく(適用後に変わっていないことを比べるため)
5. (バックアップ)左のメニュー **Database → Backups** で、最新のバックアップの日時を確認。Free プランで一覧が使えない場合でも、各SQLは新しいテーブルを作るだけで、失敗時は自動で取り消されます

### 4-2. 認証の設定
1. 左のメニュー **Authentication** → **Sign In / Providers**(古い表記では「Providers」)
2. 「User Signups」の **Allow anonymous sign-ins** を **ON** → Save
   - アプリはログインしていない人にも匿名ユーザーを作り、記録をクラウドに保存します。これが OFF だと未ログイン時の同期と AI 呼び出しが失敗します
3. 同じ画面の **Email** プロバイダーが **有効** であること(メールのリンクでログインするため)
4. 左のメニュー **Authentication** → **URL Configuration**
   - **Site URL**: `https://lunaria-black.vercel.app`
   - **Redirect URLs** に追加: `https://lunaria-black.vercel.app/login`
   - ローカルでも試すなら: `http://localhost:3000/login`
   - Save
5. (確認のみ)**Authentication** → **Rate Limits**: 「匿名ログイン」「メール送信」の上限を確認。標準のメール送信は1時間あたりの通数がかなり少ないため、2アカウントの確認では「メールが届かない」ときは時間をおいてください。本番で人数が増える前に **Authentication → Emails → SMTP Settings** で独自のSMTPを設定するのがおすすめです
6. **注意**: **Attack Protection(CAPTCHA)は、いまは ON にしない**でください。アプリが CAPTCHA のトークンを送っていないため、匿名ログインとメールログインが失敗します(導入する場合はアプリ側の対応が先に必要です)

### 4-3. SQL の適用(1ファイルずつ)
各ファイルごとに、次の 1〜5 を繰り返します。

1. **SQL Editor** → **+ New query**
2. `supabase/migrations/0001_mvp_core.sql` の中身をすべて貼り付け
3. **Run**
   - 「This query has destructive operations」のような確認が出ることがあります(0002・0003 は既存のポリシー/制約を作り直すため `drop` を含みます)。内容は 1 章のとおりなので **Run this query** を選んでよいです
4. 結果が **Success. No rows returned** なら成功。エラーが出た場合は、そのファイルの変更はすべて取り消されています。**次に進まず**、エラー文を共有してください
5. `status.sql` をもう一度実行し、該当の行が「適用済み」になったことを確認

順番: **0001 → 0002 → 0002b → 0003 → 0004**(「適用済み」のものは飛ばす。0002・0002b・0004 は再実行しても安全)。最後の `status.sql` で次を確認:
- 「0001 の状態」「0002 の状態」「0003 の状態」「0004 の状態」がすべて **適用済み**
- NG がない(RLS が有効・DELETE ポリシーなし・古い版の 0001 の跡なし)
- 既存アプリで、プロフィールの変更などがエラーにならない
- 「参考: 既存テーブルの行数」が 4-1 のメモと同じ

### 4-4. 画面での確認
1. 左のメニュー **Table Editor**: `journeys` 〜 `held_revisits` の20テーブルがあり、どのテーブルにも「RLS disabled」「Unrestricted」の表示がないこと
2. 左のメニュー **Authentication → Policies**: 新しいテーブルにそれぞれ select / insert / update のポリシーがあること(`journal_revisions` は select / insert のみ)
3. 左のメニュー **Database → Triggers**: `journeys` に `trg_journeys_a_keep_newer` と `trg_journeys_updated` の2つがあること(0004)

---

## 5. 2つのアカウントでの確認手順

準備: メールアドレスを2つ(A・B)。ブラウザ1(PCのChrome など)と、端末2(スマートフォン、または別のブラウザ)。
確認用SQL(SQL Editor で実行。管理者として全員分が見えます):

```sql
-- アカウントごとの件数(user_id が混ざっていないこと)
select 'journal' t, user_id, count(*) from journal_entries group by user_id
union all select 'reflect', user_id, count(*) from reflect_entries group by user_id
union all select 'journey_msg', user_id, count(*) from conversation_messages group by user_id
order by 1, 2;
```

| # | 操作 | 期待する結果 |
|---|---|---|
| 1 | ブラウザ1で未ログインのまま「今日」に1件書き、「記録 → Reflect」に1件書く | `/account` が「未ログイン」。記録の保存が「クラウドと同期済み」。Authentication → Users に匿名ユーザーが1人 |
| 2 | `/login` →「はじめて登録する」→ A のメール → 届いたリンクを開く | `/login` に戻り、自動で読み込み直される。上部に「ログインせずに書いた記録が…引き継ぐかどうか」の案内 |
| 3 | 案内の「確認する」→ `/account` →「このアカウントに引き継ぐ」 | 「引き継ぎました」。`/history` に 1 の記録が出る。同期済みになる |
| 4 | `/account` → ログアウト → 「ログアウトする」 | 「未ログイン」に戻る。`/history` に A の記録が出ない |
| 5 | `/login` →「はじめて登録する」→ B のメール → リンクを開く | B でログイン。**A の記録が一切出ない**。引き継ぎの案内も出ない(未ログインの記録は 3 で引き継ぎ済み) |
| 6 | B で「今日」と Reflect に1件ずつ書く | 確認用SQLで、A と B の user_id が別々に数えられている |
| 7 | ログアウト → `/login` →「登録済みのメールでログイン」→ A → リンク | A の記録だけが出る。B の記録は出ない |
| 8 | 端末2で `/login` →「登録済みのメールでログイン」→ A → リンク | 数秒〜十数秒で、A の Journal と Reflect が端末2に復元される |
| 9 | 端末2で A の Reflect を「訂正」→ ブラウザ1で再読み込み | ブラウザ1にも訂正後の内容が出る |
| 10 | 端末2で通信を切って(機内モード)Reflect を書く →「再試行が必要」→ 通信を戻して「もう一度同期する」 | 「同期済み」になり、確認用SQLの件数が1件だけ増える(重複しない) |
| 11 | 「旅路」の Discovery で、5分類が「願い/制約/詰み/天秤/空白」になっていること。「天秤」のカードを足す | 同期済みになる(0003 が適用されていないと失敗する) |
| 12 | 占星術(星読み)・暦・月の振り返りを開く | これまでどおり表示される(`LUNARIA_AI_MODE=mock` の間は、AI の文章を作る部分は「失敗」表示になる) |

うまくいかないとき: `/account` の「記録の保存」の表示と、ブラウザの開発者ツール(Console / Network)のエラー、`status.sql` の結果を共有してください。

---

## 6. My Journey・Compass の確認(別の端末で旅を見る)

アカウント A でログインしたまま、ブラウザ1(PC)と端末2(スマートフォン)を使います。
確認用SQL(SQL Editor。旅ごとに1行・要約と全体の写しが入っているか):

```sql
select user_id, idempotency_key, status,
       payload->'summary'->>'title'  as title,
       payload->'summary'->>'status' as summary_status,
       payload->>'client_updated_at' as client_updated_at,
       (payload ? 'snapshot')        as has_snapshot,
       jsonb_array_length(coalesce(payload->'hearts', '[]')) as hearts
from journeys order by updated_at desc limit 20;
```

| # | 操作 | 期待する結果 |
|---|---|---|
| 1 | ブラウザ1で「旅路」→ Explore に1文書いて送る | 保存状態が「クラウドと同期済み」。確認用SQLに1行(`has_snapshot` = true) |
| 2 | 上の画面名から **Compass** を開く(計画が無くても開ける)→「作ること」と書いて「残す」 | チップで表示。SQL の `hearts` が 1 |
| 3 | Discovery の「願い」などがあれば、Compass の「もしかしたら…」に候補が出る | 「(AIの推測)」の候補は、「これだ」を押すまで上の一覧に**入らない** |
| 4 | 旅路の上の「My Journey ― 歩いてきた道のり」を開く | 「いま歩いている旅」にカード。月の満ち欠け・本人の言葉・「作ること」。横にはみ出さない |
| 5 | 端末2で A にログイン →「旅路」→「My Journey」 | ブラウザ1の旅が「☁ クラウド」付きで1枚だけ出る |
| 6 | 端末2でカードを開く →「続きから再開」→ Explore に1文足す | 足した文が同期される。SQL の行は**増えない**(1行のまま) |
| 7 | ブラウザ1で「旅路」を開き直す | 「別の端末で進めた内容を取り込みました」と表示され、端末2の文が見える |
| 8 | 端末2を機内モードにして1文書く → ブラウザ1でも1文書く → 端末2の通信を戻して開き直す | どちらの文も消えない。新しい方が「いま」の旅、もう一方は「これまでの Journey」に「この端末の版として保管」と残る。SQL は1行のまま |
| 9 | 端末2の My Journey で旅を開き「完了として残す」→「(確定)」 | 「これまでの旅」に「完了」で残る。SQL の `status` = archived、`summary_status` = completed |
| 10 | ブラウザ1で My Journey → 旅路を開く | My Journey でも「完了」。旅路では「別の端末で終えていたため、My Journey に移しました」と出て、新しい旅を始められる |
| 11 | B でログインして My Journey を開く | **A の旅が一切出ない** |
| 12 | Plan で行動計画を作って確定する | そのまま「Action Plan」(優先タスク・振り返り日・条件の調整)が表示される。Compass には計画が出ない |

---

## 7. スマートフォンでの表示確認

iPhone(Safari)と Android(Chrome)の両方で、できれば縦向き・横向きの両方を見ます。

| # | 画面 | 確認すること |
|---|---|---|
| 1 | すべての画面 | 横にスクロールしない(はみ出しがない)。文字が小さすぎない |
| 2 | 旅路(8画面の切り替え) | 画面名のボタンが指で押しやすい(誤って隣を押さない) |
| 3 | 入力欄(Explore・Compass・Reflect) | 文字を打ってもカーソルが外れない。日本語の変換中に Enter を押しても勝手に送られない |
| 4 | 入力中 | キーボードで入力欄やボタンが隠れたままにならない。下のナビが入力の邪魔をしない |
| 5 | My Journey | カード・押し花・月の満ち欠けが崩れない。小径の月を押すと、そのカードへ移動する |
| 6 | Compass | チップの「書き直す」「外す」が押しやすい |
| 7 | 通信が弱い場所 | 「同期待ち」→「同期済み」に変わる。失敗したら「もう一度同期する」で直る |
| 8 | 文字を大きくする設定(OS のアクセシビリティ) | 文字が重ならず、ボタンが押せる |

気になった画面は、スクリーンショットと端末名・ブラウザ名を一緒に共有してください。

---

## 8. 実AIへの切り替え(SQL と 5〜7 章の確認が済んでから)

1. OpenAI の管理画面で、残高と月の上限(Budget)を確認する(上限は $5〜10 がおすすめ)
2. Vercel の環境変数: `OPENAI_API_KEY`、`OPENAI_MODEL=gpt-6.1-sol`、`OPENAI_REASONING_EFFORT=low` を設定し、`LUNARIA_AI_MODE` を削除 → 再デプロイ
3. ログインした状態で、Journey の Explore → Discovery → Future → Strategy → Plan を1回通す。画面に「モック応答です」が出ないこと
4. Supabase の `ai_usage` に回数が記録されていること。OpenAI の **Usage** で金額を確認(1回の通しで $0.1 前後の見込み)
5. 問題があれば `LUNARIA_AI_MODE=mock` を設定し直して再デプロイ(すぐにモックへ戻せる)
