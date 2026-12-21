import Image, { type StaticImageData } from 'next/image';
import { cn } from '@/lib/utils';
import familyTable from '@/public/brand/family-table.jpg';
import courtyardWedding from '@/public/brand/courtyard-wedding.jpg';
import banquetHall from '@/public/brand/banquet-hall.jpg';
import kitchenPacking from '@/public/brand/kitchen-packing.jpg';

/**
 * Brand-story illustrations (Gemini-generated, docs/content-sources.md). Like the store photo,
 * they show a fictional setting, so each one is labelled 示意圖.
 */
export const BRAND_PHOTOS = {
  familyTable: { src: familyTable, alt: '家裡的木餐桌上擺著東坡肉、清蒸魚、佛跳牆和米糕，家人拿著筷子夾菜，旁邊是大同電鍋' },
  courtyardWedding: { src: courtyardWedding, alt: '傍晚的透天厝庭院裡，掛著紙扇花和燈串，家人圍著鋪紅桌巾的圓桌吃喜宴' },
  banquetHall: { src: banquetHall, alt: '開席前的婚宴會館宴會廳，水晶吊燈下排著鋪米色桌巾、擺好餐具和花藝的圓桌' },
  kitchenPacking: { src: kitchenPacking, alt: '會館廚房裡，師傅把剛做好的紅燒肉舀進真空袋，旁邊盤子上排著已封好的調理包' },
} satisfies Record<string, { src: StaticImageData; alt: string }>;

export type BrandPhotoKey = keyof typeof BRAND_PHOTOS;

/** One brand illustration. With `fill`, it covers its parent, which must be positioned and sized. */
export function BrandPhoto({ photo, className, sizes = '(min-width: 768px) 640px, 100vw', fill = false }: { photo: BrandPhotoKey; className?: string; sizes?: string; fill?: boolean }) {
  const { src, alt } = BRAND_PHOTOS[photo];
  return (
    <figure className={cn('relative overflow-hidden rounded-[28px] bg-kraft', className)}>
      {fill ? (
        <Image src={src} alt={alt} placeholder="blur" sizes={sizes} fill className="object-cover" />
      ) : (
        <Image src={src} alt={alt} placeholder="blur" sizes={sizes} className="h-auto w-full" />
      )}
      <figcaption className="absolute right-3 bottom-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] text-white">示意圖</figcaption>
    </figure>
  );
}
