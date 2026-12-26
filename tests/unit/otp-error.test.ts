import { beforeEach, describe, expect, it, vi } from 'vitest';
import { otpSendErrorMessage } from '@/lib/auth/otp-error';

const mockSignInWithOtp = vi.fn();

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

vi.mock('next/cache', () => ({
  revalidatePath: () => {},
}));

vi.mock('@/lib/env', () => ({
  dataMode: () => 'supabase',
}));

vi.mock('@/lib/data/supabase/server', () => ({
  createServerSupabase: async () => ({
    auth: {
      signInWithOtp: mockSignInWithOtp,
    },
  }),
}));

import { sendOtp } from '@/app/actions/auth';

function phoneForm(phone: string): FormData {
  const fd = new FormData();
  fd.set('phone', phone);
  return fd;
}

describe('[US-04.1][AC-3] OTP send rate-limit error message (#172)', () => {
  beforeEach(() => {
    mockSignInWithOtp.mockReset();
  });

  it('[US-04.1][AC-3] returns rate-limit message when HTTP status is 429', () => {
    expect(otpSendErrorMessage({ status: 429 })).toBe('驗證碼要求太頻繁，請稍後再試');
  });

  it('[US-04.1][AC-3] returns rate-limit message for over_sms_send_rate_limit and over_request_rate_limit codes', () => {
    expect(otpSendErrorMessage({ code: 'over_sms_send_rate_limit' })).toBe('驗證碼要求太頻繁，請稍後再試');
    expect(otpSendErrorMessage({ code: 'over_request_rate_limit' })).toBe('驗證碼要求太頻繁，請稍後再試');
  });

  it('[US-04.1][AC-3] returns generic failure message for other OTP send errors', () => {
    expect(otpSendErrorMessage({ status: 500, code: 'sms_send_failed' })).toBe('驗證碼傳送失敗，請稍後再試');
    expect(otpSendErrorMessage({ status: 400, code: 'unexpected_failure' })).toBe('驗證碼傳送失敗，請稍後再試');
    expect(otpSendErrorMessage({})).toBe('驗證碼傳送失敗，請稍後再試');
    expect(otpSendErrorMessage(null)).toBe('驗證碼傳送失敗，請稍後再試');
  });

  it('[US-04.1][AC-3] sendOtp advances to code step when phone is valid and Supabase succeeds', async () => {
    mockSignInWithOtp.mockResolvedValue({ error: null });
    const state = await sendOtp({ step: 'phone' }, phoneForm('0912345678'));
    expect(state).toEqual({ step: 'code', phone: '0912345678', masked: '0912-***-678' });
  });

  it('[US-04.1][AC-3] sendOtp shows rate-limit message and stays on phone step on 429 or rate-limit code', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: { status: 429 } });
    expect(await sendOtp({ step: 'phone' }, phoneForm('0912345678'))).toEqual({
      step: 'phone',
      error: '驗證碼要求太頻繁，請稍後再試',
    });

    mockSignInWithOtp.mockResolvedValueOnce({ error: { status: 400, code: 'over_sms_send_rate_limit' } });
    expect(await sendOtp({ step: 'phone' }, phoneForm('0912345678'))).toEqual({
      step: 'phone',
      error: '驗證碼要求太頻繁，請稍後再試',
    });
  });

  it('[US-04.1][AC-3] sendOtp shows generic failure message and stays on phone step on other SMS errors', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: { status: 500, code: 'sms_provider_error' } });
    expect(await sendOtp({ step: 'phone' }, phoneForm('0912345678'))).toEqual({
      step: 'phone',
      error: '驗證碼傳送失敗，請稍後再試',
    });
  });
});
