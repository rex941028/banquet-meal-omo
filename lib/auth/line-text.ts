// LINE Login (spec 1.5, #93) messages; no Node APIs, so client components can import them.

export type LineFailure = 'cancelled' | 'failed' | 'expired' | 'unavailable' | 'taken';

/** AC-3: what the login page says when LINE did not sign the customer in. */
export const LINE_FAILURE_TEXT: Record<LineFailure, string> = {
  cancelled: '你取消了 LINE 授權，沒有登入。可以改用手機號碼登入。',
  failed: 'LINE 登入失敗，沒有登入。請再試一次，或改用手機號碼登入。',
  expired: 'LINE 登入逾時，請再試一次，或改用手機號碼登入。',
  unavailable: '目前無法使用 LINE 登入，請改用手機號碼登入。',
  taken: '已用手機號碼登入，但這個 LINE 帳號沒有綁定：它已綁定其他會員，或你的會員已綁定另一個 LINE 帳號。',
};

/** LINE sends `error=access_denied` when the customer taps 取消; anything else is a failure. */
export const lineFailureFor = (error: string | null): LineFailure => (error === 'access_denied' ? 'cancelled' : 'failed');

export const isLineFailure = (v: string | undefined): v is LineFailure => Boolean(v && Object.hasOwn(LINE_FAILURE_TEXT, v));
