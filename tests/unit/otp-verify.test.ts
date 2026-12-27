import { beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyOtp } from '@/app/actions/auth';

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  setCookie: vi.fn(),
  getMember: vi.fn(),
  savePendingFavorite: vi.fn(),
  savePendingRestock: vi.fn(),
  bindPendingLine: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: mocks.setCookie }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/env', async (original) => ({ ...(await original<typeof import('@/lib/env')>()), dataMode: () => 'supabase' }));
vi.mock('@/lib/data', () => ({ getRepo: () => ({ getMember: mocks.getMember }) }));
vi.mock('@/lib/data/supabase/server', () => ({ createServerSupabase: async () => ({ auth: { verifyOtp: mocks.verify } }) }));
vi.mock('@/lib/favorites/pending', () => ({ savePendingFavorite: mocks.savePendingFavorite }));
vi.mock('@/lib/restock/pending', () => ({ savePendingRestock: mocks.savePendingRestock }));
vi.mock('@/lib/auth/line', () => ({ bindPendingLine: mocks.bindPendingLine }));

function submit(code: string) {
  const form = new FormData();
  form.set('phone', '0912345678');
  form.set('code', code);
  return verifyOtp({ step: 'code', phone: '0912345678', masked: '' }, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.bindPendingLine.mockResolvedValue(null);
});

describe('checking a six-digit sign-in code', () => {
  // Supabase answers a wrong code and an expired one with the same error code.
  it.each([
    ['wrong or expired', { status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' }],
    ['refused without details', {}],
  ])('[US-04.1][AC-2] shows the message, stays on the code step and signs nobody in when the code is %s', async (_name, error) => {
    mocks.verify.mockResolvedValue({ data: { user: null, session: null }, error });
    expect(await submit('123456')).toMatchObject({ step: 'code', phone: '0912345678', error: '驗證碼錯誤或已過期' });
    expect(mocks.verify).toHaveBeenCalledWith({ phone: '+886912345678', token: '123456', type: 'sms' });
    for (const signedInOnly of [mocks.setCookie, mocks.getMember, mocks.savePendingFavorite, mocks.savePendingRestock, mocks.bindPendingLine, mocks.revalidatePath]) {
      expect(signedInOnly).not.toHaveBeenCalled();
    }
  });

  it('[US-04.1][AC-2] does not ask the sign-in service about a five-digit code', async () => {
    expect(await submit('12345')).toMatchObject({ step: 'code', error: '請輸入 6 位數驗證碼' });
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it('[US-04.1][AC-1] finishes signing in when the code is right', async () => {
    mocks.verify.mockResolvedValue({ data: { user: { id: 'm1' } }, error: null });
    expect(await submit('123456')).toEqual({ step: 'done' });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });
});
