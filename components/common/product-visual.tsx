'use client';
import { useEffect, useRef, useState } from 'react';
import type { Product } from '@/types/domain';
import { cn } from '@/lib/utils';

/**
 * Product image, or a labelled colour block until the venue supplies photos. Fills its parent, so
 * the parent's fixed aspect ratio keeps the layout still either way. `brand` (US-12.6 menu cards)
 * uses the brand brick red instead of the product's own tone.
 */
export function ProductVisual({ product, className, large, brand }: { product: Pick<Product, 'name' | 'tone' | 'imageUrl'>; className?: string; large?: boolean; brand?: boolean }) {
  // A photo that fails to load falls back to the same block, in the same frame (US-12.6 AC-4).
  const [broken, setBroken] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // An image can fail before React attaches onError; catch that once hydrated.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setBroken(true);
  }, []);
  if (product.imageUrl && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={img} src={product.imageUrl} alt={product.name} onError={() => setBroken(true)} className={cn('h-full w-full object-cover', className)} />;
  }
  return (
    <div
      data-testid="photo-placeholder"
      role="img"
      aria-label={product.name}
      className={cn('flex h-full w-full flex-col items-center justify-center gap-1 px-12 text-center text-white', brand && 'bg-primary', className)}
      style={brand ? undefined : { background: product.tone }}
    >
      <span className={cn('line-clamp-2 font-serif font-bold', large ? 'text-3xl' : 'text-xl')}>{product.name}</span>
      <span className="text-xs opacity-90">商品照片</span>
    </div>
  );
}
