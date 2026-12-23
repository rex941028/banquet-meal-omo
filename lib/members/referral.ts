// Referral codes (spec 21.14, #92). The database is the source of truth
// (apply_referral_code, _reward_referral and _void_referral in
// supabase/migrations/20261219270000_referrals.sql); this module mirrors it
// for the demo data driver and the account page. Change both together.

/** Provisional reward — confirm with the venue. Each side gets this once. */
export const REFERRAL_POINTS = 50;

/** No 0/O or 1/I, so a code read aloud or typed from a photo still works. */
export const REFERRAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** R + 6 characters, e.g. R7KQ2MX. */
export function makeReferralCode(random: () => number = Math.random): string {
  let code = 'R';
  for (let i = 0; i < 6; i += 1) code += REFERRAL_ALPHABET[Math.floor(random() * REFERRAL_ALPHABET.length)];
  return code;
}

/** Codes are compared without spaces or case. */
export const normalizeReferralCode = (code: string): string => code.replace(/\s+/g, '').toUpperCase();

export const REFERRAL_ERRORS = {
  NOT_FOUND: '查無這組推薦碼，請確認後再輸入',
  SELF: '不能輸入自己的推薦碼',
  ALREADY_ORDERED: '推薦碼要在第一次下單前輸入，你已經下過單了',
  ALREADY_USED: '你已經輸入過推薦碼，每位會員只能使用一次',
} as const;
export type ReferralError = keyof typeof REFERRAL_ERRORS;
