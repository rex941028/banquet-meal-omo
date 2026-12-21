import Image, { type StaticImageData } from 'next/image';
import { cn } from '@/lib/utils';
import familyTable from '@/public/brand/family-table.jpg';
import courtyardWedding from '@/public/brand/courtyard-wedding.jpg';
import banquetHall from '@/public/brand/banquet-hall.jpg';
import kitchenPacking from '@/public/brand/kitchen-packing.jpg';
import preorderTable from '@/public/brand/preorder-table.jpg';
import stepBrowse from '@/public/brand/step-browse.jpg';
import stepPay from '@/public/brand/step-pay.jpg';
import stepPickup from '@/public/brand/step-pickup.jpg';
import giftBox from '@/public/brand/gift-box.jpg';
import familyMeal from '@/public/brand/family-meal.jpg';

/**
 * Brand and page illustrations (Gemini-generated, docs/content-sources.md). Like the store photo,
 * they show a fictional setting, so each one is labelled 示意圖.
 */
export const BRAND_PHOTOS = {
  familyTable: { src: familyTable, alt: '家裡的木餐桌上擺著東坡肉、清蒸魚、佛跳牆和米糕，家人拿著筷子夾菜，旁邊是大同電鍋' },
  courtyardWedding: { src: courtyardWedding, alt: '透天厝庭院裡掛著燈串和紙花，幾張鋪紅桌巾的圓桌已擺好喜宴菜、碗筷和飲料，等著賓客入座' },
  banquetHall: { src: banquetHall, alt: '開席前的婚宴會館宴會廳，水晶吊燈下排著鋪米色桌巾、擺好餐具和花藝的圓桌' },
  kitchenPacking: { src: kitchenPacking, alt: '會館廚房裡，師傅把剛做好的紅燒肉舀進真空袋，旁邊盤子上排著已封好的調理包' },
  preorderTable: { src: preorderTable, alt: '過年前的木餐桌上擺著蹄膀、佛跳牆、清蒸魚、烏魚子和年糕，旁邊有橘子、小金桔盆栽和紅包，窗上貼著窗花' },
  stepBrowse: { src: stepBrowse, alt: '一隻手拿著手機，螢幕上是喜宴好味網站的菜單頁，後面的餐桌上放著牛皮紙包裝的調理包和陶碗' },
  stepPay: { src: stepPay, alt: '木桌上一隻手拿起手機，旁邊是磚紅色零錢包、一杯熱茶和牛皮紙便條' },
  stepPickup: { src: stepPickup, alt: '門市櫃台上，店員把米色帆布、磚紅色提把的保冷袋遞給客人，後面是冷凍櫃' },
  familyMeal: { src: familyMeal, alt: '從上方俯拍的圓桌，家人的手正夾東坡肉、舀湯，桌上還有米糕和一碗碗白飯' },
  giftBox: { src: giftBox, alt: '半開的牛皮紙禮盒裡放著三包調理包和一張磚紅色小卡，旁邊有乾燥花和磚紅色布巾' },
} satisfies Record<string, { src: StaticImageData; alt: string }>;

export type BrandPhotoKey = keyof typeof BRAND_PHOTOS;

/** One brand illustration. With `fill`, it covers its parent, which must be positioned and sized. */
export function BrandPhoto({ photo, className, sizes = '(min-width: 768px) 640px, 100vw', fill = false, priority = false }: { photo: BrandPhotoKey; className?: string; sizes?: string; fill?: boolean; priority?: boolean }) {
  const { src, alt } = BRAND_PHOTOS[photo];
  return (
    <figure className={cn('relative overflow-hidden rounded-[28px] bg-kraft', className)}>
      {fill ? (
        <Image src={src} alt={alt} placeholder="blur" sizes={sizes} priority={priority} fill className="object-cover" />
      ) : (
        <Image src={src} alt={alt} placeholder="blur" sizes={sizes} priority={priority} className="h-auto w-full" />
      )}
      <figcaption className="absolute right-3 bottom-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] text-white">示意圖</figcaption>
    </figure>
  );
}
