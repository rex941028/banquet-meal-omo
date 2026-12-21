'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { getSession, requireRole } from '@/lib/auth/session';
import { POLICY_VERSION } from '@/lib/content/policies';
import { checkInvoice } from '@/lib/orders/invoice';

const placeSchema = z.object({
  campaignId: z.string().uuid(),
  pickupOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇取貨日'),
  acceptTerms: z.enum(['on'], { message: '請先勾選同意服務條款與退換貨政策' }),
  invoiceType: z.enum(['member', 'mobile', 'citizen', 'company', 'donation']).default('member'),
  invoiceValue: z.string().max(32).optional(),
});

/**
 * US-12.1: a member places a preorder. Quantities come as qty_<slug>; the
 * database checks the period, the quota and the pickup date again.
 * Redirects to the transfer page, or back with ?error=message.
 */
export async function placePreorder(formData: FormData): Promise<void> {
  const campaignId = String(formData.get('campaignId') ?? '');
  const back = (message: string) => redirect(`/preorder/${campaignId}?error=${encodeURIComponent(message)}`);
  const member = await getSession();
  if (!member) back('請先完成手機驗證');
  const parsed = placeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(parsed.error.issues[0]?.message ?? '資料格式錯誤');
  const v = parsed.data!;
  const invoice = { type: v.invoiceType, value: v.invoiceType === 'member' ? undefined : v.invoiceValue };
  const invoiceCheck = checkInvoice(invoice);
  if (!invoiceCheck.ok) back(invoiceCheck.message);
  const lines = [...formData.entries()].flatMap(([k, val]) => {
    const qty = Number(val);
    return k.startsWith('qty_') && Number.isInteger(qty) && qty > 0 && qty <= 99 ? [{ slug: k.slice(4), qty }] : [];
  });
  const res = await getRepo().placePreorder({ memberId: member!.id, campaignId: v.campaignId, lines, pickupOn: v.pickupOn, invoice, termsVersion: POLICY_VERSION });
  revalidatePath('/', 'layout');
  if (!res.ok) back(res.message);
  else redirect(`/checkout/pay?order=${res.order.id}`);
}

const itemSchema = z.object({ slug: z.string().min(1), earlyPrice: z.number().int().positive().nullable(), quota: z.number().int().min(1).max(9999) });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇日期');
const saveSchema = z.object({
  title: z.string().trim().min(1, '請填寫檔期名稱').max(60),
  opensOn: date,
  closesOn: date,
  earlyUntilOn: z.union([z.literal(''), date]).optional(),
  pickupFrom: date,
  pickupTo: date,
});

/** US-12.1: an admin creates a campaign with up to 3 products. */
export async function savePreorderCampaign(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/preorders');
  const back = (q: string) => redirect(`/admin/preorders?${q}`);
  const parsed = saveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(`error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const v = parsed.data!;
  const items = [0, 1, 2].flatMap((n) => {
    const slug = String(formData.get(`slug${n}`) ?? '');
    if (!slug) return [];
    const early = String(formData.get(`early${n}`) ?? '');
    const item = itemSchema.safeParse({ slug, earlyPrice: early === '' ? null : Number(early), quota: Number(formData.get(`quota${n}`)) });
    return [item.success ? item.data : null];
  });
  if (items.some((i) => i === null)) back(`error=${encodeURIComponent('早鳥價與份數要是正整數')}`);
  // Taipei days: open from the start of the first day, close at the end of the last.
  const res = await getRepo().savePreorderCampaign({
    title: v.title,
    opensAt: new Date(`${v.opensOn}T00:00:00+08:00`).toISOString(),
    closesAt: new Date(`${v.closesOn}T23:59:59+08:00`).toISOString(),
    earlyUntil: v.earlyUntilOn ? new Date(`${v.earlyUntilOn}T23:59:59+08:00`).toISOString() : null,
    pickupFrom: v.pickupFrom,
    pickupTo: v.pickupTo,
    items: items.filter((i) => i !== null),
    staffId: admin.id,
  });
  revalidatePath('/', 'layout');
  back(res.ok ? 'saved=1' : `error=${encodeURIComponent(res.message)}`);
}

export async function togglePreorder(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/preorders');
  const res = await getRepo().setPreorderActive(String(formData.get('id') ?? ''), formData.get('active') === 'true', admin.id);
  revalidatePath('/', 'layout');
  redirect(res.ok ? '/admin/preorders?saved=1' : `/admin/preorders?error=${encodeURIComponent(res.message)}`);
}
