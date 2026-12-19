/**
 * The pickup store shown on the home, guide, about and footer pages.
 * 新莊創始店 is the project's own founding store (decided 2026-12-19); sources are listed in
 * docs/content-sources.md. Values marked 示意 are project assumptions, not facts from a real venue.
 */
export const SITE = {
  brand: '聖言之約 VERBUM',
  storeName: '喜宴好味 新莊創始店',
  address: '242062 新北市新莊區中正路 510 號（輔仁大學校區內，示意）',
  hours: '每日 10:00–21:00（示意，與台北忠孝館、台中西屯館相同）',
  transit: '捷運新莊線「輔大站」1 號出口，出站就是輔大校門',
  bus: '299、615、635、637、797、799、802、842 等公車到「輔大」站',
  car: '國道一號五股交流道下，導航設定「輔仁大學」',
  lineId: '@609gshdb',
  lineUrl: 'https://line.me/R/ti/p/@609gshdb',
} as const;

/** The venue's other branches. They host banquets but are not pickup points yet (see issue #18). */
export const OTHER_BRANCHES = [
  { name: '台北忠孝館', address: '台北市大安區忠孝東路四段 100 號', hours: '10:00–21:00' },
  { name: '台中西屯館', address: '台中市西屯區台灣大道三段 200 號', hours: '10:00–21:00' },
] as const;
