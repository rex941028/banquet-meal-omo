import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_PRODUCT_IMAGE_BYTES, uploadProductImage, validateProductImage } from '@/lib/products/image';

const savedDataMode = process.env.DATA_MODE;

beforeEach(() => {
  process.env.DATA_MODE = 'demo';
});

afterEach(() => {
  if (savedDataMode === undefined) delete process.env.DATA_MODE;
  else process.env.DATA_MODE = savedDataMode;
});

describe('validateProductImage', () => {
  it('treats null, undefined, or empty File as no upload', () => {
    expect(validateProductImage(null)).toEqual({ ok: true, file: null });
    expect(validateProductImage(undefined)).toEqual({ ok: true, file: null });
    expect(validateProductImage(new File([], 'empty.png', { type: 'image/png' }))).toEqual({ ok: true, file: null });
  });

  it('accepts jpeg, png, and webp within the size limit', () => {
    const jpeg = new File([new Uint8Array([1, 2, 3])], 'dish.jpg', { type: 'image/jpeg' });
    const png = new File([new Uint8Array([1, 2, 3])], 'dish.png', { type: 'image/png' });
    const webp = new File([new Uint8Array([1, 2, 3])], 'dish.webp', { type: 'image/webp' });
    expect(validateProductImage(jpeg)).toEqual({ ok: true, file: jpeg });
    expect(validateProductImage(png)).toEqual({ ok: true, file: png });
    expect(validateProductImage(webp)).toEqual({ ok: true, file: webp });
  });

  it('rejects unsupported MIME types such as svg', () => {
    const svg = new File(['<svg></svg>'], 'evil.jpg', { type: 'image/svg+xml' });
    const res = validateProductImage(svg);
    expect(res.ok).toBe(false);
  });

  it('rejects files exceeding MAX_PRODUCT_IMAGE_BYTES', () => {
    const tooLarge = new File([new Uint8Array(MAX_PRODUCT_IMAGE_BYTES + 1)], 'huge.png', { type: 'image/png' });
    const res = validateProductImage(tooLarge);
    expect(res.ok).toBe(false);
  });
});

describe('uploadProductImage in memory demo mode', () => {
  it('returns undefined imageUrl when no file is provided', async () => {
    const empty = new File([], '', { type: '' });
    expect(await uploadProductImage('ba-bao-fan', empty)).toEqual({ ok: true, imageUrl: undefined });
  });

  it('converts a valid image into a data URL in demo mode', async () => {
    const png = new File([new Uint8Array([137, 80, 78, 71])], 'dish.png', { type: 'image/png' });
    const res = await uploadProductImage('ba-bao-fan', png);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.imageUrl).toMatch(/^data:image\/png;base64,/);
    }
  });
});
