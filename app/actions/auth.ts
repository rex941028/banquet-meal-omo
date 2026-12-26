'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { dataMode } from '@/lib/env';
import { getRepo } from '@/lib/data';
import { DEMO_SESSION_COOKIE } from '@/lib/auth/session';
import { demoUpsertMember } from '@/lib/data/memory';
import { createServerSupabase } from '@/lib/data/supabase/server';
import { savePendingFavorite } from '@/lib/favorites/pending';
import { savePendingRestock } from '@/lib/restock/pending';
import { bindPendingLine } from '@/lib/auth/line';
import { otpSendErrorMessage } from '@/lib/auth/otp-error';
import { maskPhone, normalizeTwPhone, toE164 } from '@/lib/utils';

export type OtpState =
  | { step: 'phone'; error?: string }
  | { step: 'code'; phone: string; masked: string; error?: string }
  | { step: 'done'; line?: 'bound' | 'taken' };

const DISABLED = '這個帳號已停用，請洽管理者';
const codeSchema = z.string().regex(/^\d{6}$/, '請輸入 6 位數驗證碼');

export async function sendOtp(_prev: OtpState, formData: FormData): Promise<OtpState> {
  const phone = normalizeTwPhone(String(formData.get('phone') ?? ''));
  if (!phone) return { step: 'phone', error: '請輸入 09 開頭的 10 碼手機號碼' };

  if (dataMode() === 'supabase') {
    const sb = await createServerSupabase();
    const { error } = await sb.auth.signInWithOtp({ phone: toE164(phone) });
    if (error) return { step: 'phone', error: otpSendErrorMessage(error) };
  }
  return { step: 'code', phone, masked: maskPhone(phone) };
}

export async function verifyOtp(_prev: OtpState, formData: FormData): Promise<OtpState> {
  const phone = normalizeTwPhone(String(formData.get('phone') ?? ''));
  if (!phone) return { step: 'phone', error: '請重新輸入手機號碼' };
  const prev = { step: 'code' as const, phone, masked: maskPhone(phone) };
  const parsed = codeSchema.safeParse(String(formData.get('code') ?? '').trim());
  if (!parsed.success) return { ...prev, error: parsed.error.issues[0]?.message ?? '驗證碼格式錯誤' };

  let line: 'bound' | 'taken' | null = null;
  if (dataMode() === 'supabase') {
    const sb = await createServerSupabase();
    const { data, error } = await sb.auth.verifyOtp({ phone: toE164(prev.phone), token: parsed.data, type: 'sms' });
    if (error) return { ...prev, error: '驗證碼錯誤或已過期' };
    if (data.user && (await getRepo().getMember(data.user.id))?.disabledAt) {
      // 補充 US-14.4 AC-2: a disabled staff account cannot sign in again.
      await sb.auth.signOut();
      return { ...prev, error: DISABLED };
    }
    if (data.user) {
      await savePendingFavorite(data.user.id);
      await savePendingRestock(data.user.id);
      line = await bindPendingLine(data.user.id);
    }
  } else {
    // Demo mode: any 6 digits sign in. Never enable in production (DATA_MODE / missing Supabase keys).
    const member = demoUpsertMember(prev.phone);
    if (member.disabledAt) return { ...prev, error: DISABLED };
    (await cookies()).set(DEMO_SESSION_COOKIE, member.id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7 });
    await savePendingFavorite(member.id);
    await savePendingRestock(member.id);
    line = await bindPendingLine(member.id);
  }
  revalidatePath('/', 'layout');
  // 1.5 (#93) AC-2: a LINE identity waiting for this phone check is now bound to the member.
  return line ? { step: 'done', line } : { step: 'done' };
}

export async function signOut(): Promise<void> {
  if (dataMode() === 'supabase') {
    const sb = await createServerSupabase();
    await sb.auth.signOut();
  } else {
    (await cookies()).delete(DEMO_SESSION_COOKIE);
  }
  revalidatePath('/', 'layout');
}
