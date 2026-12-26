'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { CreateOrderErrorCode } from '@/types/contracts';
import { getRepo } from '@/lib/data';
import { getSession, requireRole } from '@/lib/auth/session';
import { readCart, writeCart } from '@/lib/cart/cookie';
import { POLICY_VERSION } from '@/lib/content/policies';
import { checkInvoice } from '@/lib/orders/invoice';
import { planReorder, reorderNotice, REORDER_COOKIE } from '@/lib/orders/reorder';

export type CheckoutState = { error: string; code?: CreateOrderErrorCode | 'AUTH' | 'INVALID' | 'TERMS'; slug?: string } | null;

const RELOAD = '請重新整理頁面後再送出';

const schema = z.object({
  usePoints: z.enum(['on']).optional(),
  acceptTerms: z.enum(['on'], { message: '請先勾選同意服務條款與退換貨政策' }),
  invoiceType: z.enum(['member', 'mobile', 'citizen', 'company', 'donation']).default('member'),
  invoiceValue: z.string().max(32).optional(),
  slotId: z.string().uuid({ message: '請選擇取貨時段' }),
  memberCouponId: z.union([z.literal(''), z.string().uuid()]).optional(),
  requestKey: z.string({ message: RELOAD }).min(8, RELOAD).max(64, RELOAD),
});

/**
 * createOrder (contract in types/contracts.ts). Prices and points are
 * recomputed on the server — nothing from the form is trusted (rule 3).
 * Orders are picked up at the venue store and paid by bank transfer.
 * requestKey is made when the checkout page opens, so a request that arrives
 * twice ends on the transfer page of the one order it placed (31.2 AC-3).
 */
export async function createOrder(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const member = await getSession();
  if (!member) return { error: '請先完成手機驗證', code: 'AUTH' };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // US-11.1 AC-2: no order without agreeing to the terms and the return policy.
    if (issue?.path[0] === 'acceptTerms') return { error: '請先勾選同意服務條款與退換貨政策，才能建立訂單', code: 'TERMS' };
    return { error: issue?.message ?? '資料格式錯誤', code: 'INVALID' };
  }
  const v = parsed.data;

  // Spec 11.10: only the value of the chosen type is sent; the database checks it again.
  const invoice = { type: v.invoiceType, value: v.invoiceType === 'member' ? undefined : v.invoiceValue };
  const invoiceCheck = checkInvoice(invoice);
  if (!invoiceCheck.ok) return { error: invoiceCheck.message, code: 'INVALID_INVOICE' };

  const lines = await readCart();
  // US-12.2: add-ons come as addon_<slug> = qty; the database checks the offer and the limit.
  const addons = [...formData.entries()].flatMap(([k, val]) => {
    const qty = Number(val);
    return k.startsWith('addon_') && Number.isInteger(qty) && qty > 0 && qty <= 99 ? [{ slug: k.slice(6), qty }] : [];
  });
  const result = await getRepo().placeOrder({
    memberId: member.id,
    lines,
    addons,
    usePoints: v.usePoints === 'on',
    termsVersion: POLICY_VERSION,
    slotId: v.slotId,
    memberCouponId: v.memberCouponId || undefined,
    invoice,
    requestKey: v.requestKey,
  });

  if (!result.ok) return { error: result.message, code: result.code, slug: result.slug };
  await writeCart([]);
  redirect(`/checkout/pay?order=${result.order.id}`);
}

const cancelSchema = z.object({ orderId: z.string().uuid() });

/**
 * US-04.4 AC-3: the member cancels their own order while the transfer is still
 * pending. The hold is released and spent points come back exactly once.
 * Redirects to the order page with ?cancel=ok | already | NOT_PENDING | NOT_FOUND.
 */
export async function cancelOrder(formData: FormData): Promise<void> {
  const parsed = cancelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/account');
  const { orderId } = parsed.data;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${orderId}`);
  const res = await getRepo().cancelOrder(orderId, member.id);
  revalidatePath('/', 'layout');
  redirect(`/account/orders/${orderId}?cancel=${res.ok ? (res.alreadyCancelled ? 'already' : 'ok') : res.reason}`);
}

const rescheduleSchema = z.object({ orderId: z.string().uuid(), slotId: z.string().uuid() });

/**
 * 31.7 AC-3: the member moves their own order to another slot that has room,
 * before the pickup deadline. The pickup code stays the same, so there is only
 * ever one valid code. Redirects with ?slot=ok | already | NOT_FOUND |
 * NOT_CHANGEABLE | SLOT_INVALID | SLOT_FULL.
 */
export async function reschedulePickup(formData: FormData): Promise<void> {
  const parsed = rescheduleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/account');
  const { orderId, slotId } = parsed.data;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${orderId}`);
  const res = await getRepo().reschedulePickup(orderId, member.id, slotId);
  revalidatePath('/', 'layout');
  redirect(`/account/orders/${orderId}?slot=${res.ok ? (res.alreadyThere ? 'already' : 'ok') : res.reason}`);
}

const reorderSchema = z.object({ orderId: z.string().uuid() });

/**
 * US-12.5: put a past order's items back into the cart and go to the cart.
 * Only the member's own order (AC-3): someone else's order, or one that does
 * not exist, gives the same "not found" so nothing about it leaks. Quantities
 * are capped by what can be sold now (AC-2); what was left out goes to the
 * cart page in a short-lived cookie.
 */
export async function reorder(formData: FormData): Promise<void> {
  const parsed = reorderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/account?reorder=NOT_FOUND');
  const { orderId } = parsed.data;
  const member = await requireRole(['customer', 'staff', 'admin'], `/account/orders/${orderId}`);
  const repo = getRepo();
  const order = await repo.getOrder(orderId);
  if (!order || order.memberId !== member.id) redirect('/account?reorder=NOT_FOUND');

  const [products, cart] = await Promise.all([repo.listProducts(), readCart()]);
  const plan = planReorder(order.items, products, cart);
  await writeCart(plan.cart);
  (await cookies()).set(REORDER_COOKIE, JSON.stringify(reorderNotice(plan, products)), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/cart',
    maxAge: 120,
  });
  revalidatePath('/', 'layout');
  redirect('/cart?reorder=1');
}
