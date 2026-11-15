# LUNARIA 開発状況

最終更新: 2026-11-15(Claude Code / VS Code 版で引き継ぎ)
作業ブランチ: `phase2/journey-mvp`(ローカルのみ。**GitHub へは未 push**)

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
1. **Discovery の5分類が `LUNARIA_CONTEXT.md` と違う**: 文書は「願い/制約/詰み/天秤/空白」、実装は「願い/制約/迷い/未確定/可能性の仮説」(DB の CHECK 制約も実装側)。どちらに揃えるか。
2. **Compass の意味が違う**: 文書は「本人が言葉にした価値観」、実装は「確定した行動計画の優先事項と振り返り日」。

### 技術的な課題
3. Journal はまだ端末保存のみ(Supabase 同期・アカウント分離は未実装)。Journal を根拠にした仮説の参照先 `journal:YYYY-MM-DD` も端末の記録を指す。
4. `OPENAI_MODEL` 未設定時の既定値 `gpt-5.6-terra` は実在を確認していない。本番では `OPENAI_MODEL` を必ず設定すること。
5. Journal 系 API(`/api/analyze-mood`, `/api/daily`, `/api/reading`, `/api/reflection`)は認証確認なしで OpenAI を呼ぶ。モック時は analyze-mood は既定値、他はエラーを返す(モック文面なし)。
6. AI ルートに回数制限(レート制限)が無い。
7. 「これまでの Journey」(保管庫)は端末内のみ。別端末でクラウドから復元する機能は無い(行は `archived` として同期はされる)。
8. `.env.local` に `OPENAI_API_KEY` が2行、未使用の `ANTHROPIC_API_KEY` が残っている(整理推奨。値は確認していない)。
9. 引き継ぎ前からの Lint エラー21件(`react-hooks/set-state-in-effect` 等)。

---

## 4. 本番で検証が必要な項目(Claude は実施していない)

- [ ] Supabase に `supabase/migrations/0001_mvp_core.sql` → `0002_scope_references.sql` を適用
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
