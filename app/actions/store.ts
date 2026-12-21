'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import { normalizeTicketCode } from '@/lib/wallet/wallet';

/** Accepts the 6-digit code typed by staff or read by a barcode scanner (which types it too). */
const tokenSchema = z.string().trim().regex(/^\d{6}$/);

export async function lookupPickup(formData: FormData): Promise<void> {
  await requireRole(['staff', 'admin'], '/store');
  // 32.1: the same scanner field takes redemption tickets (RD + 6 digits).
  const ticket = normalizeTicketCode(formData.get('code'));
  if (ticket) redirect(`/store/tickets?code=${ticket}`);
  const token = tokenSchema.safeParse(formData.get('code'));
  redirect(token.success ? `/store?code=${token.data}` : '/store?invalid=1');
}

/** 32.1: look up a redemption ticket from the ticket screen. */
export async function lookupTicket(formData: FormData): Promise<void> {
  await requireRole(['staff', 'admin'], '/store/tickets');
  const ticket = normalizeTicketCode(formData.get('code'));
  redirect(ticket ? `/store/tickets?code=${ticket}` : '/store/tickets?invalid=1');
}

/** 32.1: staff hand the item over and redeem the ticket; the database uses it once. */
export async function confirmTicket(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store/tickets');
  const ticket = normalizeTicketCode(formData.get('code'));
  if (!ticket) redirect('/store/tickets?invalid=1');
  const res = await getRepo().redeemTicket(ticket, staff.id, true);
  revalidatePath('/', 'layout');
  redirect(`/store/tickets?code=${ticket}&result=${res.status === 'ok' ? 'redeemed' : res.status}`);
}

export async function confirmPickup(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store');
  const token = tokenSchema.safeParse(formData.get('code'));
  if (!token.success) redirect('/store?invalid=1');
  const res = await getRepo().redeemPickup(token.data, resolveStoreLocationId(), staff.id);
  revalidatePath('/store');
  redirect(`/store?code=${token.data}&result=${res.status === 'ok' ? 'redeemed' : res.status}`);
}

const returnSchema = z.object({
  orderId: z.string().uuid(),
  orderNumber: z.string().trim().min(1).max(32),
  requestKey: z.string().min(8).max(64),
  reason: z.string().max(200),
});
const conditionSchema = z.enum(['frozen', 'unopened', 'opened', 'intact', 'damaged']);
const dispositionSchema = z.enum(['restock', 'quarantine']);

/**
 * Spec 31.4: register a return. The form posts qty_<slug>, condition_<slug> and
 * disposition_<slug> per order line; the database decides whether the requested
 * handling is allowed. requestKey is generated when the form renders, so a
 * double submit or a browser retry is recorded only once.
 */
export async function registerReturn(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store/returns');
  const parsed = returnSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/store/returns?result=INVALID');
  const v = parsed.data;
  const lines = [...formData.keys()]
    .filter((k) => k.startsWith('qty_'))
    .map((k) => {
      const slug = k.slice(4);
      return {
        slug,
        qty: Number(formData.get(k) ?? 0),
        condition: conditionSchema.catch('frozen').parse(formData.get(`condition_${slug}`)),
        disposition: dispositionSchema.catch('quarantine').parse(formData.get(`disposition_${slug}`)),
      };
    })
    .filter((l) => Number.isInteger(l.qty) && l.qty > 0);
  const res = await getRepo().registerReturn({ orderId: v.orderId, lines, reason: v.reason, requestKey: v.requestKey, staffId: staff.id });
  revalidatePath('/', 'layout');
  const query = new URLSearchParams({ number: v.orderNumber, result: res.ok ? (res.alreadyProcessed ? 'already' : 'ok') : res.code });
  if (!res.ok && res.slug) query.set('slug', res.slug);
  redirect(`/store/returns?${query.toString()}`);
}

/** CPA art. 19-2: staff confirm a refund has been sent back. Idempotent. */
export async function markRefundPaid(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store/refunds');
  const id = z.string().uuid().safeParse(formData.get('refundId'));
  if (!id.success) redirect('/store/refunds?result=NOT_FOUND');
  const res = await getRepo().markRefundPaid(id.data, staff.id);
  revalidatePath('/', 'layout');
  redirect(`/store/refunds?result=${res.ok ? (res.alreadyPaid ? 'already' : 'ok') : res.reason}`);
}
