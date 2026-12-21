'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { splitList } from '@/lib/products/label';
import { checkTraceDocument } from '@/lib/trace/rules';

const schema = z.object({
  productSlug: z.string().min(1, '請選擇商品'),
  lotNo: z.string().trim().min(1, '請填寫批號').max(40),
  origin: z.string().trim().min(1, '請填寫產地').max(80),
  supplier: z.string().trim().min(1, '請填寫供應商').max(80),
  receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請選擇驗收日期'),
  allergens: z.string().max(200).default(''),
  published: z.enum(['on']).optional(),
});

const back = (q: string) => redirect(`/admin/trace?${q}`);

/**
 * 12.10: an admin uploads the certificate of one product lot with its origin,
 * supplier, receiving date and allergens. The file is checked here and again by
 * the bucket; a refused record leaves no file behind. Redirects with ?saved=id or ?error=message.
 */
export async function saveTraceRecord(formData: FormData): Promise<void> {
  const admin = await requireRole(['admin'], '/admin/trace');
  const parsed = schema.safeParse(Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === 'string')));
  if (!parsed.success) back(`error=${encodeURIComponent(parsed.error.issues[0]?.message ?? '資料格式錯誤')}`);
  const v = parsed.data!;
  const file = formData.get('document');
  let document: { name: string; type: string; bytes: Uint8Array } | null = null;
  if (file instanceof File && file.size > 0) {
    const bad = checkTraceDocument(file);
    if (bad) back(`error=${encodeURIComponent(bad)}`);
    document = { name: file.name.slice(0, 120), type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  const res = await getRepo().saveTraceRecord({
    productSlug: v.productSlug,
    lotNo: v.lotNo,
    origin: v.origin,
    supplier: v.supplier,
    receivedOn: v.receivedOn,
    allergens: splitList(v.allergens),
    published: v.published === 'on',
    document,
    staffId: admin.id,
  });
  revalidatePath('/admin/trace');
  revalidatePath('/trace', 'layout');
  back(res.ok ? `saved=${res.id}` : `error=${encodeURIComponent(res.message)}`);
}
