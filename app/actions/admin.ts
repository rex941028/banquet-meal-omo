'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { LABEL_FIELDS, missingLabelFields, splitList } from '@/lib/products/label';

export type FormState = { ok: boolean; message: string } | null;

const optionalInt = z.preprocess((v) => (v === '' || v === null ? null : Number(v)), z.number().int().positive().nullable());

const productSchema = z.object({
  name: z.string().trim().min(1, '請填寫商品名稱').max(40),
  price: z.coerce.number().int('售價必須是整數').min(0),
  servings: z.string().trim().max(20),
  category: z.string().trim().max(10),
  description: z.string().trim().max(300),
  ingredients: z.string(),
  allergens: z.string(),
  netWeightG: optionalInt,
  storage: z.string().trim().max(60),
  shelfLifeDays: optionalInt,
  heating: z.string(),
  storageType: z.enum(['frozen', 'ambient', 'goods']).default('frozen'),
  dietType: z.enum(['', 'meat', 'vegan', 'ovo', 'lacto', 'lacto_ovo', 'five_pungent']).default(''),
  ingredientOrigin: z.string().trim().max(200).default(''),
  madeIn: z.string().trim().max(100).default(''),
  additives: z.string().default(''),
  makerName: z.string().trim().max(100).default(''),
  makerPhone: z.string().trim().max(40).default(''),
  makerAddress: z.string().trim().max(200).default(''),
  liabilityInsuranceNo: z.string().trim().max(100).default(''),
  foodBusinessRegNo: z.string().trim().max(60).default(''),
});

export async function saveProduct(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireRole(['admin'], '/admin/products');
  const slug = String(formData.get('slug') ?? '');
  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '資料格式錯誤' };
  const v = parsed.data;
  const product = await getRepo().updateProduct(slug, {
    name: v.name,
    price: v.price,
    servings: v.servings,
    category: v.category,
    description: v.description,
    ingredients: splitList(v.ingredients),
    allergens: splitList(v.allergens),
    netWeightG: v.netWeightG,
    storage: v.storage,
    shelfLifeDays: v.shelfLifeDays,
    heating: v.heating.split('\n').map((s) => s.trim()).filter(Boolean),
    storageType: v.storageType,
    dietType: v.dietType,
    ingredientOrigin: v.ingredientOrigin,
    madeIn: v.madeIn,
    additives: splitList(v.additives),
    makerName: v.makerName,
    makerPhone: v.makerPhone,
    makerAddress: v.makerAddress,
    liabilityInsuranceNo: v.liabilityInsuranceNo,
    foodBusinessRegNo: v.foodBusinessRegNo,
  }, admin.id);
  if (formData.get('intent') === 'publish') {
    const res = await getRepo().setProductActive(slug, true);
    revalidatePath('/', 'layout');
    if (!res.ok) {
      const missing = missingLabelFields(product);
      const names = LABEL_FIELDS.filter((f) => missing.includes(f.key)).map((f) => f.label);
      return { ok: false, message: names.length ? `無法上架，還缺：${names.join('、')}` : (res.message ?? '無法上架') };
    }
    return { ok: true, message: '已上架，商品頁已更新' };
  }
  revalidatePath('/', 'layout');
  return { ok: true, message: product.status === 'ready' ? '已儲存，可以上架' : '已儲存草稿' };
}

export async function unpublishProduct(formData: FormData): Promise<void> {
  await requireRole(['admin'], '/admin/products');
  await getRepo().setProductActive(String(formData.get('slug') ?? ''), false);
  revalidatePath('/', 'layout');
}

const adjustSchema = z.object({
  lotId: z.string().min(1),
  delta: z.coerce.number().int('請輸入整數').refine((n) => n !== 0, '數量不可為 0'),
  reason: z.string().trim().min(1, '請選擇調整原因'),
});

export async function adjustStock(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireRole(['admin'], '/admin/inventory');
  const parsed = adjustSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '資料格式錯誤' };
  const res = await getRepo().adjustStock(parsed.data.lotId, parsed.data.delta, parsed.data.reason, admin.id);
  revalidatePath('/', 'layout');
  return res.ok ? { ok: true, message: '已調整並留下紀錄' } : { ok: false, message: res.message ?? '調整失敗' };
}

const confirmSchema = z.object({
  orderId: z.string().min(1),
  amount: z.coerce.number().int('金額必須是整數').min(0),
});

/** Spec 11.5 / 32.3: staff confirm a transfer after checking the bank record; the pickup QR is issued then. */
export async function confirmTransfer(formData: FormData): Promise<void> {
  const staff = await requireRole(['admin'], '/admin/orders');
  const parsed = confirmSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect('/admin/orders?confirm=invalid');
  const res = await getRepo().confirmPayment({ orderId: parsed.data.orderId, amount: parsed.data.amount, staffId: staff.id });
  revalidatePath('/', 'layout');
  redirect(`/admin/orders?confirm=${res.ok ? (res.alreadyProcessed ? 'already' : 'ok') : res.reason}`);
}
