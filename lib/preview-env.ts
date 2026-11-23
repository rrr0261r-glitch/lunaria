// プレビュー(Vercel の Preview デプロイ)専用の Supabase。本番の Supabase には一切つながない。
// ・値は公開用(anon キー = ブラウザに配られる前提の値。読み書きは RLS で守られる)。service_role / secret は絶対に置かない
// ・next.config.ts が VERCEL_ENV=preview のビルドでだけ、この値で NEXT_PUBLIC_SUPABASE_* を差し替える
// ・作り方・設定: docs/PREVIEW_SETUP.md
// ※ next.config.ts からも読むため、このファイルでは @/... の import を使わない
export const PREVIEW_SUPABASE = {
  url: "https://fhicduuugizsqotquoke.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZoaWNkdXV1Z2l6c3FvdHF1b2tlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNDQ0NzcsImV4cCI6MjExMDkyMDQ3N30.-s3GYuEM0np2KYMNyQGwQIt8qHGO7HsWNuoqWyDUpKM",
} as const;

/** 本番の Supabase のプロジェクト ID の先頭(プレビューが誤って本番につながっていないかの確認用) */
export const PRODUCTION_REF_PREFIX = "gnzh";
