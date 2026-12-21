import Image from 'next/image';
import { cn } from '@/lib/utils';
import photo from '@/public/stores/xinzhuang.jpg';

/**
 * The 新莊創始店 storefront. The store is the project's own fictional setting,
 * so the picture is an AI illustration and says so (docs/content-sources.md).
 */
export function StorePhoto({ className, priority = false, sizes = '(min-width: 768px) 640px, 100vw' }: { className?: string; priority?: boolean; sizes?: string }) {
  return (
    <figure className={cn('relative overflow-hidden rounded-[28px] bg-kraft', className)}>
      <Image src={photo} alt="喜宴好味新莊創始店的店面：木頭招牌、磚紅色遮陽棚，玻璃門後是冷凍櫃與取貨櫃檯，門口立著「自取取貨處」黑板" placeholder="blur" sizes={sizes} priority={priority} className="h-auto w-full" />
      <figcaption className="absolute right-3 bottom-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] text-white">示意圖</figcaption>
    </figure>
  );
}
