import type { NextConfig } from "next";
import { FEATURES, FORTUNE_PAGES } from "./lib/features";

const nextConfig: NextConfig = {
  // 止めている機能のページはホームへ(一時的なので 307。戻すときは lib/features.ts を true に)
  async redirects() {
    return FEATURES.fortune ? [] : FORTUNE_PAGES.map(source => ({ source, destination: "/", permanent: false }));
  },
};

export default nextConfig;
