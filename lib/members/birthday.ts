// Birthday gifts (US-04.5, #91). The database is the source of truth
// (set_my_birthday, _grant_birthday_gift and grant_birthday_gifts in
// supabase/migrations/20261219260000_birthday_gifts.sql); this module mirrors it
// for the demo data driver and the account page. Change both together.

/** Provisional gift — confirm with the venue. Points follow the usual 12-month expiry. */
export const BIRTHDAY_GIFT_POINTS = 100;
/** After the first entry, the birthday may be changed this many times. */
export const BIRTHDAY_CHANGES_ALLOWED = 1;

/** Month 1–12 and a day that exists in that month (29 Feb allowed). */
export function validBirthday(month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1) return false;
  const last = new Date(Date.UTC(2000, month, 0)).getUTCDate(); // 2000 is a leap year
  return day <= last;
}

/** Year and month in Taipei time: gifts follow the local calendar month. */
export function taipeiYearMonth(now: Date): { year: number; month: number } {
  const t = new Date(now.getTime() + 8 * 60 * 60_000);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1 };
}
