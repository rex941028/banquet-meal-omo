'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getRepo } from '@/lib/data';
import type { PosMemberPreview } from '@/lib/data/repo';
import { requireRole } from '@/lib/auth/session';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import { pointsEarnedFor } from '@/lib/orders/pricing';
import { normalizeTwPhone } from '@/lib/utils';
import { normalizeVoucherCode } from '@/lib/vouchers/rules';
import type { CartLine } from '@/types/contracts';

export async function lookupPickup(formData: FormData): Promise<void> {
  await requireRole(['staff', 'admin'], '/store');
  const code = normalizeVoucherCode(String(formData.get('code') ?? ''));
  redirect(code ? `/store?code=${encodeURIComponent(code)}` : '/store?invalid=1');
}

export async function confirmPickup(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store');
  const code = normalizeVoucherCode(String(formData.get('code') ?? ''));
  if (!code) redirect('/store?invalid=1');
  const lotNo = String(formData.get('lotNo') ?? '').trim();
  const tempOk = formData.get('tempOk') === 'on';
  const repo = getRepo();
  const storeId = resolveStoreLocationId(await repo.listLocations());
  const res = await repo.redeemPickup(code, storeId, staff.id, { lotNo, tempOk });
  revalidatePath('/store');
  revalidatePath('/store/pos');
  revalidatePath('/account/wallet');
  revalidatePath('/admin', 'layout');
  const resultParam = res.status === 'ok' ? 'redeemed' : res.status;
  redirect(`/store?code=${encodeURIComponent(code)}&result=${encodeURIComponent(resultParam)}`);
}

export async function confirmTransferAction(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store');
  const orderId = String(formData.get('orderId') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();
  if (!orderId) redirect('/store');
  const res = await getRepo().confirmBankTransfer(orderId, staff.id, note || undefined);
  revalidatePath('/store');
  revalidatePath('/account');
  revalidatePath('/account/wallet');
  revalidatePath('/admin', 'layout');
  if (!res.ok) {
    redirect(`/store?transferMsg=${encodeURIComponent(res.message)}`);
  }
  const msg = res.already
    ? '此筆轉帳先前已確認入帳（冪等處理）'
    : res.voucherCode
      ? `已確認入帳，已發放取貨憑證 ${res.voucherCode} 至會員票夾`
      : '已確認入帳，宅配訂單已進入出貨準備';
  redirect(`/store?transferMsg=${encodeURIComponent(msg)}`);
}

export async function cancelTransferAction(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store');
  const orderId = String(formData.get('orderId') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();
  if (!orderId) redirect('/store');
  const res = await getRepo().staffCancelTransferOrder(orderId, staff.id, note || undefined);
  revalidatePath('/store');
  revalidatePath('/store/pos');
  revalidatePath('/account');
  revalidatePath('/admin', 'layout');
  const msg = res.ok
    ? res.already
      ? '此訂單先前已取消（未重複回補庫存）'
      : '已確認取消並釋放保留庫存'
    : res.message;
  redirect(`/store?transferMsg=${encodeURIComponent(msg)}`);
}

export async function reissueVoucherAction(formData: FormData): Promise<void> {
  const staff = await requireRole(['staff', 'admin'], '/store');
  const orderId = String(formData.get('orderId') ?? '').trim();
  if (!orderId) redirect('/store');
  const res = await getRepo().reissueOrderVoucher(orderId, staff.id);
  revalidatePath('/store');
  revalidatePath('/account/wallet');
  const msg = res.ok ? `取貨憑證已備妥：${res.voucherCode}` : res.message;
  redirect(`/store?transferMsg=${encodeURIComponent(msg)}`);
}

export type PosMemberLookupResult =
  | { ok: true; member: PosMemberPreview }
  | { ok: false; message: string };

export async function lookupPosMemberAction(rawPhone: string): Promise<PosMemberLookupResult> {
  await requireRole(['staff', 'admin'], '/store/pos');
  const phone = normalizeTwPhone(rawPhone.trim());
  if (!phone) return { ok: false, message: '請輸入 09 開頭的 10 碼手機號碼' };
  const member = await getRepo().lookupPosMember(phone);
  if (!member) return { ok: false, message: '查無此會員手機，可留空直接結帳' };
  return { ok: true, member };
}

export type PosState =
  | { ok: true; number: string; total: number; pointsUsed: number; points: number }
  | { ok: false; message: string }
  | null;

export async function posCheckout(_prev: PosState, formData: FormData): Promise<PosState> {
  const staff = await requireRole(['staff', 'admin'], '/store/pos');
  const lines: CartLine[] = [];
  for (const [k, v] of formData.entries()) {
    if (k.startsWith('qty:')) {
      const qty = Number.parseInt(String(v), 10);
      if (qty > 0) lines.push({ slug: k.slice(4), qty });
    }
  }
  const rawPhone = String(formData.get('phone') ?? '').trim();
  const phone = rawPhone ? normalizeTwPhone(rawPhone) : null;
  if (rawPhone && !phone) return { ok: false, message: '會員手機格式錯誤，請輸入 09 開頭 10 碼，或留空' };
  const usePoints = Boolean(phone) && formData.get('usePoints') === 'on';

  const repo = getRepo();
  const storeId = resolveStoreLocationId(await repo.listLocations());
  const res = await repo.posSale(lines, storeId, phone, staff.id, usePoints);
  if (!res.ok) return res;
  revalidatePath('/store/pos');
  revalidatePath('/admin', 'layout');
  return {
    ok: true,
    number: res.order.number,
    total: res.order.total,
    pointsUsed: res.order.pointsUsed,
    points: phone ? pointsEarnedFor(res.order.total) : 0,
  };
}
