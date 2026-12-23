'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { isStaffRole, STAFF_ERRORS } from '@/lib/staff/rules';

function done(res: { ok: true } | { ok: false; message: string }, ok: string): never {
  revalidatePath('/admin/staff');
  redirect(res.ok ? `/admin/staff?done=${ok}` : `/admin/staff?error=${encodeURIComponent(res.message)}`);
}

/** 補充 US-14.4 (#138) AC-1 / AC-4: an admin adds a staff member by phone with a role. */
export async function addStaff(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/staff');
  const role = String(formData.get('role') ?? '');
  if (!isStaffRole(role)) done({ ok: false, message: STAFF_ERRORS.INVALID_ROLE }, '');
  done(await getRepo().addStaff(String(formData.get('phone') ?? ''), role, admin.id), 'added');
}

export async function changeStaffRole(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/staff');
  const role = String(formData.get('role') ?? '');
  if (!isStaffRole(role)) done({ ok: false, message: STAFF_ERRORS.INVALID_ROLE }, '');
  done(await getRepo().setStaffRole(String(formData.get('id') ?? ''), role, admin.id), 'role');
}

/** AC-2 / AC-3: disable (or enable again); an admin cannot disable themselves or the last admin. */
export async function setStaffDisabled(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/staff');
  const disabled = formData.get('disabled') === '1';
  done(await getRepo().setStaffDisabled(String(formData.get('id') ?? ''), disabled, admin.id), disabled ? 'disabled' : 'enabled');
}
