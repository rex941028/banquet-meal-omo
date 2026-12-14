'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { splitList } from '@/lib/products/label';
import { uploadProductImage } from '@/lib/products/image';
import { defaultValidUntil } from '@/lib/events/rules';
import { DEFAULT_VENUE_NAME } from '@/lib/utils';
import type { OrderStatus } from '@/types/domain';

export type FormState = { ok: boolean; message: string } | null;

const optionalInt = z.preprocess((v) => (v === '' || v === null ? null : Number(v)), z.number().int().positive().nullable());

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, '商品代碼僅限小寫英文、數字與連字號')
  .max(60, '商品代碼不可超過 60 字元');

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
});

function extractImageFile(formData: FormData): File | null {
  const entry = formData.get('image');
  return entry instanceof File ? entry : null;
}

function toProductPayload(v: z.infer<typeof productSchema>) {
  return {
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
  };
}

export async function createProduct(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole(['admin'], '/admin/products/new');
  const slugParsed = slugSchema.safeParse(String(formData.get('slug') ?? ''));
  if (!slugParsed.success) return { ok: false, message: slugParsed.error.issues[0]?.message ?? '商品代碼格式錯誤' };
  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '資料格式錯誤' };

  const fields = toProductPayload(parsed.data);
  const publishIntent = formData.get('intent') === 'publish';
  if (publishIntent) {
    return { ok: false, message: '新建商品尚無批號庫存，請先建立草稿並至「庫存與批號」入庫後再上架' };
  }

  const uploaded = await uploadProductImage(slugParsed.data, extractImageFile(formData));
  if (!uploaded.ok) return { ok: false, message: uploaded.message };

  const created = await getRepo().createProduct({
    slug: slugParsed.data,
    ...fields,
    imageUrl: uploaded.imageUrl ?? null,
  });
  if (!created.ok) return { ok: false, message: created.message };

  revalidatePath('/', 'layout');
  redirect(`/admin/products/${created.product.slug}`);
}

export async function saveProduct(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole(['admin'], '/admin/products');
  const slug = String(formData.get('slug') ?? '');
  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '資料格式錯誤' };

  const uploaded = await uploadProductImage(slug, extractImageFile(formData));
  if (!uploaded.ok) return { ok: false, message: uploaded.message };

  const fields = toProductPayload(parsed.data);
  const repo = getRepo();
  const existing = await repo.getProduct(slug);
  if (existing?.isActive && fields.price <= 0) {
    return { ok: false, message: '上架中商品售價必須大於 NT$0，請先下架或調整售價' };
  }

  let product;
  try {
    product = await repo.updateProduct(slug, {
      ...fields,
      ...(uploaded.imageUrl !== undefined ? { imageUrl: uploaded.imageUrl } : {}),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('PRODUCT_PRICE_INVALID')) return { ok: false, message: '售價必須大於 NT$0' };
    if (msg.includes('PRODUCT_LABEL_INCOMPLETE')) return { ok: false, message: '食品標示未填完' };
    return { ok: false, message: '儲存商品失敗，請確認欄位格式' };
  }
  if (formData.get('intent') === 'publish') {
    const res = await repo.setProductActive(slug, true);
    revalidatePath('/', 'layout');
    return res.ok ? { ok: true, message: '已上架，商品頁已更新' } : { ok: false, message: res.message ?? '無法上架' };
  }
  revalidatePath('/', 'layout');
  return { ok: true, message: product.status === 'ready' ? '已儲存，可以上架' : '已儲存草稿' };
}

export async function unpublishProduct(formData: FormData): Promise<void> {
  await requireRole(['admin'], '/admin/products');
  await getRepo().setProductActive(String(formData.get('slug') ?? ''), false);
  revalidatePath('/', 'layout');
}

const createLotSchema = z.object({
  productId: z.string().min(1, '請選擇商品'),
  locationId: z.string().min(1, '請選擇據點'),
  lotNo: z.string().trim().min(1, '請填寫批號').max(40, '批號不可超過 40 字元'),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇有效期限'),
  qty: z.coerce.number().int('進貨數量必須是整數').positive('進貨數量必須大於 0'),
  origin: z.string().trim().max(60).optional(),
  supplier: z.string().trim().max(60).optional(),
  inspectedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
});

export async function createLot(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireRole(['admin'], '/admin/inventory');
  const parsed = createLotSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '資料格式錯誤' };
  const res = await getRepo().createLot(
    {
      productId: parsed.data.productId,
      locationId: parsed.data.locationId,
      lotNo: parsed.data.lotNo,
      expiresOn: parsed.data.expiresOn,
      qty: parsed.data.qty,
      origin: parsed.data.origin || undefined,
      supplier: parsed.data.supplier || undefined,
      inspectedOn: parsed.data.inspectedOn || null,
    },
    admin.id,
  );
  revalidatePath('/', 'layout');
  return res.ok ? { ok: true, message: `已新增批號 ${res.lot.lotNo} 並記錄入庫異動` } : { ok: false, message: res.message };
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

export async function advanceOrder(formData: FormData): Promise<void> {
  await requireRole(['admin'], '/admin/orders');
  await getRepo().advanceOrder(String(formData.get('orderId') ?? ''), String(formData.get('to') ?? '') as OrderStatus);
  revalidatePath('/admin/orders', 'layout');
  revalidatePath('/account', 'layout');
}

export async function cancelOrderAdmin(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireRole(['admin'], '/admin/orders');
  const orderId = String(formData.get('orderId') ?? '');
  if (!orderId) return { ok: false, message: '缺少訂單編號' };
  const res = await getRepo().cancelOrder(orderId, admin.id, true);
  revalidatePath('/', 'layout');
  return res.ok ? { ok: true, message: '已取消訂單，保留庫存與折抵點數已釋放' } : { ok: false, message: res.message ?? '取消失敗' };
}

export async function refundOrderAdmin(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireRole(['admin'], '/admin/orders');
  const orderId = String(formData.get('orderId') ?? '');
  if (!orderId) return { ok: false, message: '缺少訂單編號' };
  const res = await getRepo().refundOrder(orderId, admin.id);
  revalidatePath('/', 'layout');
  if (!res.ok) return { ok: false, message: res.message ?? '退款失敗' };
  return {
    ok: true,
    message: res.restocked
      ? '已完成退款，冷凍庫存已回補並完成點數結算'
      : '已完成退款並完成點數結算（已交付冷凍商品或無未過期批號，未回補庫存）',
  };
}

const eventSchema = z.object({
  coupleName: z.string().trim().min(1, '請填寫新人名字').max(30),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇宴席日期'),
  discountAmount: z.coerce.number().int('優惠金額必須是整數').min(0).max(5000),
  venue: z.string().trim().max(40).default(DEFAULT_VENUE_NAME),
});

export async function createEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole(['admin'], '/admin/events');
  const parsed = eventSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? '資料格式錯誤' };
  const products = await getRepo().listProducts();
  const event = await getRepo().createEvent({
    venue: parsed.data.venue || DEFAULT_VENUE_NAME,
    coupleName: parsed.data.coupleName,
    eventDate: parsed.data.eventDate,
    discountAmount: parsed.data.discountAmount,
    validUntil: defaultValidUntil(parsed.data.eventDate),
    featuredSlugs: products.map((p) => p.slug),
  });
  revalidatePath('/admin/events');
  redirect(`/admin/events/${event.id}/card`);
}
