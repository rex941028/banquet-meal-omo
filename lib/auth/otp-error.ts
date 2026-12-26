export interface OtpErrorLike {
  status?: number;
  code?: string;
}

const RATE_LIMIT_CODES = new Set(['over_sms_send_rate_limit', 'over_request_rate_limit']);

/**
 * Maps a Supabase signInWithOtp error to a Traditional Chinese user message (US-04.1 AC-3, #172).
 */
export function otpSendErrorMessage(error: OtpErrorLike | null | undefined): string {
  if (error?.status === 429 || (error?.code !== undefined && RATE_LIMIT_CODES.has(error.code))) {
    return '驗證碼要求太頻繁，請稍後再試';
  }
  return '驗證碼傳送失敗，請稍後再試';
}
