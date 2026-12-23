'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';

/** 補充 US-14.1 (#135) AC-5: a second administrator signs off a large refund. */
export async function reviewAudit(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/audit');
  const id = String(formData.get('id') ?? '');
  const back = String(formData.get('back') ?? '/admin/audit');
  const safeBack = back.startsWith('/admin/audit') ? back : '/admin/audit';
  const res = await getRepo().reviewAuditEntry(id, admin.id);
  revalidatePath('/admin/audit');
  revalidatePath('/admin/analytics');
  const join = safeBack.includes('?') ? '&' : '?';
  redirect(res.ok ? `${safeBack}${join}reviewed=1` : `${safeBack}${join}error=${encodeURIComponent(res.message)}`);
}
