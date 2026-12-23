'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

/** 21.14 (#92): a new member enters a friend's referral code before their first order. */
export async function applyReferral(formData: FormData): Promise<void> {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account');
  const code = String(formData.get('code') ?? '').slice(0, 20);
  const res = await getRepo().applyReferralCode(member.id, code);
  revalidatePath('/account');
  redirect(`/account?referral=${res.ok ? 'ok' : encodeURIComponent(res.message)}#referral`);
}
