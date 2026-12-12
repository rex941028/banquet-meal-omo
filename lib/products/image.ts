import 'server-only';
import { dataMode } from '@/lib/env';
import { createServerSupabase } from '@/lib/data/supabase/server';

export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const MAX_PRODUCT_IMAGE_BYTES = 4 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

const EXT_BY_TYPE: Record<AllowedImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function isAllowedImageType(type: string): type is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);
}

export function validateProductImage(
  file: File | null | undefined,
): { ok: true; file: File | null } | { ok: false; message: string } {
  if (!file || file.size === 0) return { ok: true, file: null };
  if (!isAllowedImageType(file.type)) {
    return { ok: false, message: '商品圖片僅支援 JPG、PNG 或 WebP 格式' };
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return { ok: false, message: '商品圖片不可超過 4 MB' };
  }
  return { ok: true, file };
}

/**
 * Validates and stores a product photo uploaded through an admin Server Action.
 * Uses Supabase Storage in supabase mode, or a base64 data URL in demo mode.
 */
export async function uploadProductImage(
  slug: string,
  file: File | null | undefined,
): Promise<{ ok: true; imageUrl?: string } | { ok: false; message: string }> {
  const checked = validateProductImage(file);
  if (!checked.ok) return checked;
  if (!checked.file) return { ok: true, imageUrl: undefined };

  const bytes = Buffer.from(await checked.file.arrayBuffer());
  if (dataMode() === 'memory') {
    return { ok: true, imageUrl: `data:${checked.file.type};base64,${bytes.toString('base64')}` };
  }

  const ext = EXT_BY_TYPE[checked.file.type as AllowedImageType];
  const objectPath = `${slug}-${Date.now()}.${ext}`;
  const sb = await createServerSupabase();
  const { error } = await sb.storage.from(PRODUCT_IMAGES_BUCKET).upload(objectPath, bytes, {
    contentType: checked.file.type,
    upsert: false,
  });
  if (error) {
    return { ok: false, message: `圖片上傳失敗：${error.message}` };
  }
  const { data } = sb.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(objectPath);
  return { ok: true, imageUrl: data.publicUrl };
}
