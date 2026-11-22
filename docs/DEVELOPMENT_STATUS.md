# LUNARIA 開発状況

最終更新: 2026-11-21(My Journey・Compass の作り直し・別端末の同期・実AIの確認)
作業ブランチ: `phase5/safety-sync`(`phase4/history-reflect-evolution` から分岐)。ローカルの `main` は `edfaacf` まで(今回の `a8009bf` 以降は未マージ)。**GitHub へは未 push・本番DB未適用・本番デプロイなし**

凡例: ✅実装 / 🧪ローカル検証済み(モック・偽サーバー・PGlite)/ ❌本番未検証

---

## 2026-11-21 — My Journey / Compass / 別端末の同期

| 項目 | 実装 | ローカル検証 | 本番 |
|---|---|---|---|
| Compass =「わたしのこころが動くこと」。確定は本人の言葉 or 本人が「これだ」と選んだ候補だけ。AIの推測は候補として表示(これだ/書き直す/ちがう/保留) | ✅ `app/journey/Compass.tsx`, `lib/mvp/journey.ts`(`hearts`) | 🧪 単体 + E2E | ❌ |
| 旧 Compass の中身(優先タスク・振り返り日・条件の調整)は Action Plan へ。計画を確定するとそのまま表示 | ✅ `app/journey/ActionPlan.tsx` | 🧪 E2E(Phase 3〜6 を更新) | ❌ |
| My Journey(`/journey/my`): カード・月の満ち欠け・道のりの小径・あのとき→いまの言葉・心が動いたことの小箱・再開・完了として残す | ✅ `app/journey/my/*`, `lib/mvp/my-journey.ts` | 🧪 E2E(2台)・スマホ幅 | ❌ |
| 別端末の同期: `journeys.payload` に summary / snapshot / client_updated_at。一覧は要約だけ、開いた1件だけ全体を取得。新しい方を使い、両方で変わったら端末の版を保管庫に残す(端末の版はクラウドへ送らない)。オフラインは端末の控え | ✅ `lib/mvp/journey-store.ts`, `lib/mvp/journeys-cloud.ts`, `lib/mvp/sync.ts` | 🧪 単体12件 + E2E 30項目 | ❌ |
| 0004: Journey を古い版で上書きしない(トリガー。列は増やさない) | ✅ `supabase/migrations/0004_journey_keep_newer.sql` | 🧪 PGlite | ❌ 未適用 |
| 実AI(`gpt-6.1-sol`, reasoning low)で Journey の AI 14回を確認。Strategy/Plan の出力上限を 3000 に、Strategy の指示に文字数の目安 | ✅ | 🧪 実API(合計 約$0.15)。Strategy 5/5 合格 | ❌ |

| 本番の状態(2026-11-22、読み取りのみ): 0001 のテーブルあり・0003 なし。古い版の 0001 の可能性 → 0002b(修復)を追加、0003 は古い 0001 でも動くように | ✅ `0002b_repair_old_0001.sql`, `status.sql` | 🧪 PGlite(問題の再現と修復) | ❌ 未適用 |

| 星読み・今日のメッセージを一時的に非表示(下部ナビから外す / `/fortune`・`/result/*` はホームへ / `/api/reading`・`/api/daily` は 404)。戻すときは `lib/features.ts` を true に | ✅ `lib/features.ts`, `next.config.ts` | 🧪 E2E(safety-p5) | ❌ |

残る注意点: 「この端末の版」(同時編集)はその端末だけに残る / 匿名のときに別の端末だけで作った旅はメール登録後に移せない / 本番の Supabase・実機スマホでは未確認。
本番の確認手順は `docs/PRODUCTION_SETUP.md` の 4〜8 章。

---

## Phase 5 — 安全性・同期・AI品質検証

| 項目 | 実装 | ローカル検証 | 本番 |
|---|---|---|---|
| Discovery の正式名称「願い/制約/詰み/天秤/空白」 | ✅ 内部IDは互換(hesitation=詰み, unconfirmed=空白, 新規 tradeoff=天秤。旧 possibility は保存値を変えず「空白」に表示) | 🧪 単体 + E2E(旧データの表示) | ❌ |
| 端末データのアカウント分離 | ✅ `lib/account/scope.ts`: 本登録ユーザーは `lunaria_u:<id>:` 以下、未ログイン/匿名は従来のキー。Journal(今日・暦・コンパス・月の振り返り)・Journey・Reflect・仮説・保留・旧Explore すべて | 🧪 単体 + E2E(同一端末で A/B/未ログイン) | ❌ |
| ログアウト・切り替え時の状態破棄 | ✅ `/account` にログアウト。認証の変化(別タブ含む)でページを読み込み直し、sessionStorage も破棄 | 🧪 E2E | ❌ |
| 未ログインの記録の引き継ぎ | ✅ `lib/account/adopt.ts`: ログイン後に案内 → `/account` で本人が選ぶ(引き継ぐ/引き継がない)。上書きしない(同日の Journal は空欄だけ補い、両方の版を履歴へ)。引き継いだ分は guest から外す | 🧪 単体 + E2E | ❌ |
| クラウド同期(Journal・変更履歴・Reflect・仮説・保留への考え) | ✅ `lib/sync/engine.ts`(読む→突き合わせ→新しい方を残す→送る→端末へ反映)、`components/AccountSync.tsx`(変更・通信回復・手動で同期、失敗時 15秒/1分/5分で再試行)、状態表示 `SyncBadge` | 🧪 単体(偽サーバー)+ E2E(偽サーバー: 復元・失敗→再試行・重複なし) | ❌ |
| マイグレーション `0003_history_sync.sql` | ✅ 5テーブル + RLS(自分の行だけ・削除ポリシーなし)+ 古い版で上書きしないトリガー + 変更履歴は追記専用 + discovery_items に tradeoff + ai_usage の索引 | 🧪 PGlite(`tests/db/sync.test.mjs`) | ❌ **未適用** |
| AI: ユーザー単位の回数制限 | ✅ `lib/ai/ratelimit.ts`: メモリ(分・時・日)+ ai_usage の件数(時・日)。既定 6/分・40/時・150/日(環境変数で変更可)。超えたら 429 + Retry-After、画面に案内 | 🧪 単体(偽クライアント) | ❌ |
| AI: 入力サイズ・タイムアウト・不正応答 | ✅ `lib/ai/gate.ts`: 本文 100KB(一部 20KB)超は 413、壊れた JSON は 400、検証の前に回数を消費しない。全体の上限時間(既定45秒、`AI_TIMEOUT_MS`)で 504。不正な応答は 502 で中身を返さない | 🧪 単体 | ❌ |
| AI: 旧 Journal・占星術ルートの保護 | ✅ `/api/analyze-mood` `/api/daily` `/api/reading` `/api/reflection` も同じ入口(実API時はログイン確認+回数制限)。呼び出し側は認証ヘッダーを送る | 🧪 単体(モック・サイズ) | ❌ 実APIでの占星術の文面は未確認 |
| ログへの個人記録の漏えい防止 | ✅ エラーログは種類だけ(本文・プロンプト・トークンを出さない) | 🧪 単体(ログを捕まえて確認) | ❌ |
| APIキーはサーバーのみ・モック維持 | ✅ 変更なし(`OPENAI_API_KEY` は NEXT_PUBLIC なし。キー無し/`LUNARIA_AI_MODE=mock` はモック) | 🧪 | ❌ |

### Phase 5 の検証結果(すべてモック・偽サーバー・PGlite。本番DB/有料APIなし)
| 種類 | 結果 |
|---|---|
| 単体 `tests/safety-p5.test.mts` | ✅ 10ケース(分離・引き継ぎ・同期/復元/訂正/削除/失敗/再試行/重複・jsonb のキー順・旧データ・回数制限・AIルートの安全対策) |
| DB `tests/db/sync.test.mjs`(新規)+ 既存 4本 | ✅ 全成功(`rls.test.mjs` のテーブル数を 15→20 に更新) |
| ブラウザ E2E `tests/safety-p5.e2e.py`(390px) | ✅ 39/39(同一端末で A/B/未ログイン・引き継ぎ・ログアウト・別端末で復元・失敗→再試行・重複なし・5分類・回数制限の表示・占星術/Journal 画面の表示) |
| 既存の単体 9ファイル / E2E Phase 4(60)・7(47)・6(21)・2〜5 | ✅ 全成功(回帰なし) |
| 型チェック / 本番ビルド | ✅ / ✅ |
| Lint | ⚠️ 21エラー・27警告(引き継ぎ前からのファイルのみ。新規・変更コードの問題は0) |

テスト中に見つけて直した不具合: 同じミリ秒の Journal 編集2件の変更履歴が、クラウドで1件に潰れていた → 履歴のキーを「日付+時刻+内容のハッシュ(キー順に依存しない)」に変更。

### Phase 5 の残るリスク
- **0003 を適用する前に本番へ出すと**、Journal 等の同期は「再試行が必要」のままになる(端末には残る)。また Journey で「天秤」カードを作ると、0001 の CHECK 制約で Journey の同期も失敗する。**0001→0002→0003 をまとめて適用してからデプロイすること**。
- 匿名ログイン中に `/login` でメール登録すると、Supabase 上は同じユーザーのまま。端末の記録は「引き継ぐか」を尋ねるが、それ以前に匿名ユーザーとしてクラウドに同期された行は、そのアカウントの行として復元される(同一人物の前提)。
- 回数制限のメモリ部分はサーバーのインスタンスごと。複数インスタンスでの「分」単位の制限は緩くなる(時・日は ai_usage で数えるが、DB に数えられないときはメモリのみ)。
- 1台を複数人で使う場合、ログアウト後も各アカウントの記録は端末に残る(画面には出ない。ブラウザのデータ削除で消える)。端末内の暗号化はしていない。
- 端末間で同じ記録を同時に編集した場合は「新しい方」が残る(古い方は Journal・Reflect では履歴に残る。仮説は残らない)。
- 実 Supabase(Auth・RLS)・実 OpenAI・実機スマートフォンでの検証はしていない。

### 本番接続の準備(Phase 5 の続き)
- 手順書: **[docs/PRODUCTION_SETUP.md](PRODUCTION_SETUP.md)**(SQLの順番・環境変数・Supabase 管理画面の操作・2アカウントでの確認)
- 確認用SQL(読み取りのみ): `supabase/checks/status.sql`(適用前・各ステップ後に実行。NG があれば止める)
- migration を本番向けに修正(未適用なので安全に変更できた):
  - 関数名を `lunaria_set_updated_at` / `lunaria_keep_newer_client_version` に変更(本番に同名の一般的な関数 `set_updated_at` があった場合に上書きして既存テーブルの更新を壊すおそれがあったため)
  - 各ファイルを `begin; … commit;` で囲み、途中で失敗したら全体を取り消すように
- `tests/db/upgrade.test.mjs`: 既存データのある DB に 0001→0002→0003 を適用しても既存データ・既存の関数が変わらないこと、再実行・順番違いでも壊れないことを PGlite で確認 ✅
- ログイン画面の不具合を修正: 匿名ログイン中に**登録済み**のメールでログインしようとすると、匿名ユーザーへメールを紐づけようとして失敗していた → 「登録済みのメールでログイン」(signInWithOtp, 新規作成なし)と「はじめて登録する」を分けた。`tests/login-p5.e2e.py` 6/6 ✅
- 本番に同名のテーブル(例 `reflections`)が既にあるかは、ローカルでは確認できない → `status.sql` で確認する

### ユーザーの操作が必要なこと
1. Supabase に `0001` → `0002` → `0003` を順に適用(手順は docs/PRODUCTION_SETUP.md)。Auth で匿名ログインを有効化。
2. Vercel 環境変数(必要に応じて): `AI_LIMIT_PER_MINUTE` / `AI_LIMIT_PER_HOUR` / `AI_LIMIT_PER_DAY` / `AI_TIMEOUT_MS`。
3. 2つの実アカウントで、同じ端末での切り替え・引き継ぎ・別端末での復元を確認。
4. ローカルの `main` を確認して GitHub へ push(Claude は push していない)。

### Git(ローカルのみ)
- `main` は Phase 2・Phase 4 の祖先だった(`main` の2コミットは `phase2/journey-mvp` に含まれ、`origin/main` の1コミットも取り込み済み)。競合なし。
- 統合前の `main` を `backup/main-before-phase5` に保存し、`main` を `phase5/safety-sync` まで fast-forward(履歴の書き換えなし)。push すれば `origin/main` に対しても fast-forward になる。

---

## Phase 4(仕様書)— 記録の統合・Reflect・Evolution・Discovery

> 注: `tests/mvp-phase4.*` は旧来の MVP 内部の番号です。今回の Phase 4 のテストは `tests/history-p4.*` です。

### 実装したもの
| 機能 | 場所 | 状態 |
|---|---|---|
| 共通の読み取りモデル(Journal / Journey / Reflect → 1つの履歴) | `lib/history/model.ts` | ✅ 読み取りのみ。既存の保存形式は変更しない |
| 端末の記録の読み込み・Reflect/仮説/保留への考えの保存 | `lib/history/store.ts` | ✅ キー `lunaria_history_v1:*`(既存キーは書き換えない) |
| クラウドの記録(同期済み Journey)の読み込み | `lib/history/cloud.ts` | ✅ 既存セッションのみ・`user_id` で絞る + 表示側でも所有者を確認 |
| 決定的なルールベース分析(関連・気持ちの言葉・テーマ・違う向きの気持ち・願い/制約/大切にしたいこと) | `lib/history/analyze.ts` | ✅ モック応答と端末内表示の両方で使用 |
| 仮説(確認・書き直し・保留・却下・別の見方・Journey カードへ送る) | `lib/history/hypotheses.ts` | ✅ 却下は残して再提案・再利用しない |
| AI 応答の検証(根拠 id 実在・引用が原文にある・断定/評価の禁止・問いは1つ) | `lib/history/schema.ts` | ✅ 実API/モック共通 |
| API: `history_reflect` / `history_discover` | `app/api/mvp/ai/route.ts`, `lib/mvp/prompts.ts` | ✅ キー無しはモック |
| 画面: 記録(一覧・検索・記録元で絞る・個別表示 `?rec=`) | `/history` | ✅ |
| 画面: Reflect(途中保存・再開 / 過去の言葉と並べる / AIの見方(任意)/ 問い1つ / 訂正・削除) | `/history/reflect` | ✅ |
| 画面: Evolution(気持ちの言葉の時系列 / くり返す言葉 / 願い・制約 / 大切にしたいこと / 保留といまの考え) | `/history/evolution` | ✅ 記録3件・2日分未満は傾向を出さない |
| 画面: Discovery(候補の提示・根拠・確認/編集/却下/保留・Journey のカード連携) | `/history/discovery` | ✅ |
| 入口: 下部ナビ「記録」、Journey の Reflect/Evolution からのリンク | `BottomNav`, `app/journey/*` | ✅ |
| 占星術を任意に: 旧「月の振り返り」(主星が必要)に、占星術なしの振り返りへの入口を追加 | `app/reflection/page.tsx` | ✅ 占星術機能そのものは変更なし |

### 設計上の決まり
- 記録の `text` は本人の原文だけ(AIの質問・要約・AIが作ったタスク名は入れない。タスク名は「補足」として別表示)。
- id は記録元の id から決まる(`journal:日付` / `journey:msg:<id>` など)。端末・保管庫・クラウドで同じ記録は1件(新しく更新された方)。
- 本文が全部消された Journal の日・削除した Reflect・削除済みのクラウド行は出さない。根拠の記録が消えた仮説は確定事項として使わない。
- 頻度で重要度を決めない(候補は最初に出てきた順)。変化を評価しない(断定・評価の語は検証で却下)。
- 記録の本文は、本人がボタンを押したときだけ AI ルートに送る。使用量ログ(`ai_usage`)には本文を出さない(単体テストで確認)。
- Discovery の5分類: Journey 側の既存ラベル(願い/制約/迷い/未確定/可能性の仮説)のまま連携。`LUNARIA_CONTEXT.md` の「願い/制約/詰み/天秤/空白」とのずれは下の「決めてほしいこと 1」のまま。

### Phase 4 の検証結果(2026-11-15、すべてモック・本番DB/有料APIなし)
| 種類 | 結果 |
|---|---|
| 単体 `tests/history-p4.test.mts` | ✅ 14ケース(完了条件 1〜7・11、訂正/削除、偽の根拠の却下、ログに本文を出さない) |
| ブラウザ E2E `tests/history-p4.e2e.py`(390px 幅) | ✅ 60/60(完了条件 1〜12 すべて + 途中保存・再開、検索、訂正の反映、モバイル幅) |
| 既存の単体テスト 8ファイル / DB テスト 4本 | ✅ 全成功 |
| 既存のブラウザ E2E Phase 2〜5 / 6(21) / 7(47) | ✅ 全成功(回帰なし) |
| 型チェック | ✅ エラー0 |
| Lint | ⚠️ 21エラー・28警告で**引き継ぎ時と同数**(新規・変更コードは0) |
| 本番ビルド | ✅ 成功(`/history` 以下4ルート追加) |

E2E で見つけて直した不具合: 同じ Journey が「いま」と保管庫の両方にあると、保留カードが2重に出ていた → 新しい方だけ使うよう修正(単体テスト追加)。

### Phase 4 で未検証・未実装
- 実 OpenAI API での `history_reflect` / `history_discover` の応答品質(偽クライアントで検証の通り方のみ確認)。
- 実 Supabase からの読み込み(通信を横取りした E2E のみ)。他人の行が返らないことは RLS 側の既存テスト(PGlite)と、表示側の所有者確認で二重に担保。
- Phase 4 で増えた端末データ(Reflect・仮説・保留への考え)はクラウド同期していない。必要になれば `supabase/migrations/0003_*` でテーブル+RLS を追加する(今回はマイグレーション未作成)。
- 端末の記録は「この端末の本人のもの」として表示する。1台を複数人で使う場合の分離は未対応(Journal 同期の実装時に合わせて対応)。
- 実機スマートフォンでの表示・操作。
- 気持ちの言葉の辞書・テーマ語の抽出は簡易な規則(漢字・カタカナの連なり)。言い換えや文脈は拾えない。

---

## 0. 引き継ぎ時の復旧結果

| 項目 | 結果 |
|---|---|
| Phase 1 コミット `dc348d8` | **存在しない**(ローカル・GitHub ともに無し) |
| `phase2/journey-mvp` ブランチ | **存在しなかった** → 今回ローカルで作成 |
| `LUNARIA_CONTEXT.md` | GitHub の `origin/main`(9584fc8)にだけあった → 取り込み済み |
| 作業フォルダの未コミット変更 | 54ファイル(MVP v1.0: Journey 8画面 / Explore / OpenAI 移行 / Supabase SQL / テスト)が存在 → そのままコミットして保護 |
| バックアップ | `backup/pre-handoff-2026-11-15` ブランチに、引き継ぎ時点の作業ツリーをそのまま保存 |

注意: ローカル `main` には GitHub に無いコミットが2件(`a820773`, `17ee89f` SceneSelect の更新)があり、`origin/main` とは分岐しています。push 前に統合が必要です。

ブラウザ版で報告されていた「Phase 1(Journal の追記型履歴・Supabase 同期)」のコードは見つかりませんでした。
Journal の端末内のデータ統一と追記型履歴は今回作り直しました(下記)。**Journal のクラウド同期は未実装**です。

---

## 1. Phase ごとの状況

| Phase | 内容 | 実装 | ローカル検証 | 本番検証 |
|---|---|---|---|---|
| 1 | Journal データ統一・追記型履歴 | ✅ 端末内(今日/暦/Compass の上書き消失を修正、変更履歴を追記保存) | ✅ 単体 + ブラウザ | ❌ |
| 1 | Journal の Supabase 同期・アカウント分離 | ❌ 未実装(コードが失われていた) | — | ❌ |
| 2 | Journey 8画面・自由移動・前提の案内・初回の提案 | ✅ | ✅ ブラウザ | ❌ |
| 2 | Explore → Discovery、5種類のカード(承認・保留・編集・削除) | ✅ | ✅ ブラウザ | ❌ |
| 2 | 原文 / AIの要約 / AIの仮説 / 本人確認済みの区別 | ✅ | ✅ 単体 + ブラウザ + DB | ❌ |
| 2 | 自動保存・休止・再開・決めずに終える(保管庫から再開) | ✅ | ✅ ブラウザ | ❌ |
| 2 | 保存状態(端末保存済み/同期待ち/同期済み/再試行が必要)・再試行 | ✅ | ✅ ブラウザ(通信を横取り) | ❌ |
| 2 | Supabase 同期(冪等・RLS・他人のデータ不可) | ✅ | ✅ PGlite(WASM PostgreSQL)で RLS 検証 | ❌ |
| 2 | APIキーなしで動く(モック) | ✅ | ✅ | ❌ |
| 3 | OpenAI サーバー側接続基盤(Responses API, store:false) | ✅ | ✅ 偽クライアントで単体のみ | ❌ 実APIは一度も呼んでいない |
| 3 | モック/実API 切り替え・キー未設定時はモック | ✅ `lib/ai/mode.ts` | ✅ | ❌ |
| 3 | 実API時はログイン済みユーザーのみ(課金保護) | ✅ `lib/ai/guard.ts` | ✅ 単体(未ログインで401、APIは呼ばれない) | ❌ |
| 3 | First Compass: 本人の言葉が先・1回1問・質問の意図 | ✅ | ✅ | ❌ |
| 3 | 仮説の編集・却下 | ✅ | ✅ | ❌ |
| 3 | 「別の見方を見る」(3〜4件 + どれでもない/わからない/自分で書く) | ✅ Explore / Discovery / Reflect | ✅ | ❌ |
| 3 | 記録に基づく根拠参照(振り返り・タスク・**Journal**) | ✅ Journal は本人がオンにしたときだけ | ✅ | ❌ |

### AI モードの決まり方(`lib/ai/mode.ts`)

| 環境変数 | 結果 |
|---|---|
| `MVP_MOCK=1` / `EXPLORE_MOCK=1` / `LUNARIA_AI_MODE=mock` | 常にモック(最優先) |
| `OPENAI_API_KEY` が空 | モック |
| 上記以外(キーあり) | 実API(OpenAI)。呼び出し元の Supabase トークンを確認してから |

モック応答は画面に「モック応答です(実際のAIではありません)」と表示されます。

---

## 2. 自動テスト(2026-11-15 実行、すべてモック・本番DB/有料APIなし)

| 種類 | 件数 | 結果 |
|---|---|---|
| 単体テスト(`tests/*.test.mts`) | 8ファイル(Phase 7 は 10ケース + 認証ガード) | ✅ 全成功 |
| DB テスト(PGlite: RLS / 保存の連鎖 / 計測SQL / 再生) | 4 | ✅ 全成功 |
| ブラウザ E2E Phase 2〜5 | 4スクリプト | ✅ 全項目成功 |
| ブラウザ E2E Phase 6(AI失敗・モバイル幅・冪等) | 21 | ✅ 21/21 |
| ブラウザ E2E Phase 7(自由移動・休止/終了・別の見方・Journal回帰・根拠・モバイル) | 47 | ✅ 47/47 |
| 型チェック(`tsc --noEmit`) | — | ✅ エラー0 |
| Lint(`eslint app lib`) | — | ⚠️ エラー21・警告28(**すべて引き継ぎ前からある Journal/占星術コード**。新規コードは0) |
| 本番ビルド(`next build`) | — | ✅ 成功 |

---

## 3. 未解決の不具合・確認事項

### 決めてほしいこと(プロダクト判断)
1. ~~Discovery の5分類が `LUNARIA_CONTEXT.md` と違う~~ → **Phase 5 で「願い/制約/詰み/天秤/空白」に統一**(内部IDは互換)。
2. **Compass の意味が違う**: 文書は「本人が言葉にした価値観」、実装は「確定した行動計画の優先事項と振り返り日」。

### 技術的な課題
3. ~~Journal はまだ端末保存のみ~~ → Phase 5 で同期・アカウント分離を実装(本番未検証、0003 未適用)。
4. `OPENAI_MODEL` 未設定時の既定値 `gpt-6.1-sol` は実在を確認していない。本番では `OPENAI_MODEL` を必ず設定すること。
5. ~~Journal 系 API が認証確認なしで OpenAI を呼ぶ~~ → Phase 5 で実API時はログイン確認+回数制限。モック時は analyze-mood が既定値、他は 503(`ai_unavailable`, `mock:true`)。
6. ~~AI ルートに回数制限が無い~~ → Phase 5 で実装。
7. 「これまでの Journey」(保管庫)は端末内のみ。別端末でクラウドから復元する機能は無い(行は `archived` として同期はされる)。
8. `.env.local` に `OPENAI_API_KEY` が2行、未使用の `ANTHROPIC_API_KEY` が残っている(整理推奨。値は確認していない)。
9. 引き継ぎ前からの Lint エラー21件(`react-hooks/set-state-in-effect` 等)。

---

## 4. 本番で検証が必要な項目(Claude は実施していない)

- [ ] Supabase に `supabase/migrations/0001_mvp_core.sql` → `0002_scope_references.sql` → `0003_history_sync.sql` を適用
- [ ] Supabase Auth で匿名ログインを有効化
- [ ] 2つの実ユーザーで RLS(他人の行が見えない・書けない)を確認
- [ ] Vercel の環境変数: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, (実AIを使う時だけ)`OPENAI_API_KEY`, `OPENAI_MODEL`。実AIを止めたい時は `LUNARIA_AI_MODE=mock`
- [ ] Vercel 上で Journey の保存 → 再読込 → 別ブラウザでログインして復元
- [ ] 実機スマートフォンでの表示・操作
- [ ] (課金開始後)実APIで First Compass と「別の見方」の応答品質

---

## 5. 次の開発タスク

1. ローカル `main` の2コミットと `phase2/journey-mvp` を統合 → 確認後に push(ユーザー操作)
2. 上記「決めてほしいこと」1・2 の判断を反映
3. Journal の Supabase 同期(journal_entries テーブル + RLS + 移行。追記型履歴もクラウドへ)
4. Journal 系 API の認証確認とモック文面
5. AI ルートのレート制限(ユーザー単位)
6. 保管庫のクラウド復元(別端末で過去の Journey を開く)
7. 引き継ぎ前からの Lint エラーの解消
