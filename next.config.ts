import type { NextConfig } from "next";
import { FEATURES, FORTUNE_PAGES } from "./lib/features";
import { PREVIEW_SUPABASE, PRODUCTION_REF_PREFIX } from "./lib/preview-env";

// プレビュー(Vercel の Preview デプロイ)では、本番ではなくプレビュー専用の Supabase を使う。
// NEXT_PUBLIC_ の値はビルド時に埋め込まれるため、ビルドの最初(このファイルが読まれた時点)で差し替える。
// Vercel 側の環境変数(本番の値が Preview にも入っていても)より、こちらが優先される。
if (process.env.VERCEL_ENV === "preview") {
  process.env.NEXT_PUBLIC_SUPABASE_URL = PREVIEW_SUPABASE.url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = PREVIEW_SUPABASE.anonKey;
  // 安全装置: プレビューが本番の Supabase を向いていたらビルドを止める
  if (new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.startsWith(PRODUCTION_REF_PREFIX)) {
    throw new Error("Preview build must not use the production Supabase project");
  }
}

const nextConfig: NextConfig = {
  // 止めている機能のページはホームへ(一時的なので 307。戻すときは lib/features.ts を true に)
  async redirects() {
    return FEATURES.fortune ? [] : FORTUNE_PAGES.map(source => ({ source, destination: "/", permanent: false }));
  },
};

export default nextConfig;
