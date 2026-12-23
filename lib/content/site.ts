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
  // 喜宴好味 has no LINE official account of its own yet (decided 2026-12-23: @609gshdb belongs to
  // 聖言之約 VERBUM, so this site must not send people there). Every LINE link opens /line-demo,
  // a mock screen that says so. Put the real ID and https://line.me/R/ti/p/<id> here once it exists.
  lineId: '@喜宴好味（示意）',
  lineUrl: '/line-demo',
} as const;

/**
 * US-11.2 / spec 12.19: the business operator, shown in the footer, the guide page and every
 * product label. null means the venue has not given us the value yet: the page shows 「待確認」
 * instead of an invented one. Replace with the real company record before going live.
 */
export const OPERATOR: {
  company: string | null;
  taxId: string | null;
  phone: string | null;
  serviceHours: string;
  address: string;
  liabilityInsurance: string | null;
  foodBusinessRegNo: string | null;
} = {
  company: null,
  taxId: null,
  phone: null,
  serviceHours: '每日 10:00–21:00（示意）',
  address: SITE.address,
  liabilityInsurance: null,
  foodBusinessRegNo: null,
};

export const PENDING = '待確認';

/** The value, or 「待確認」 when it has not been provided. */
export function orPending(value: string | null | undefined): string {
  return value && value.trim() ? value : PENDING;
}

/** tel: link for a Taiwan phone number such as 02-2905-2000, or null when there is none. */
export function telHref(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, '');
  return digits ? `tel:${digits}` : null;
}

/** The venue's other branches. They host banquets but are not pickup points yet (see issue #18). */
export const OTHER_BRANCHES = [
  { name: '台北忠孝館', address: '台北市大安區忠孝東路四段 100 號', hours: '10:00–21:00' },
  { name: '台中西屯館', address: '台中市西屯區台灣大道三段 200 號', hours: '10:00–21:00' },
] as const;
