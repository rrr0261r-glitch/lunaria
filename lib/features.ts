// 一時的に止めている機能。戻すときは true にする(ナビ・ページ・API がまとめて元に戻る)。
// 2026-11-22: 第三者に使ってもらう前の見直しのため、星読みと「今日のメッセージ」を非表示にした。
//   ・星読み: 下部ナビから外し、/fortune と /result/* はホームへ移す。/api/reading は 404
//   ・今日のメッセージ: どの画面からも使われていない /api/daily を 404(daily_energy への書き込みを止める)
// ※ next.config.ts からも読むため、このファイルでは '@/...' の import を使わない
export const FEATURES = {
  fortune: false,
  dailyMessage: false,
} as const;

/** 星読みを止めている間、ホームへ移すページ */
export const FORTUNE_PAGES = ['/fortune', '/result/:path*'];
