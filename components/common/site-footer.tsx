import Link from 'next/link';
import { SITE } from '@/lib/content/site';

const LINKS = [
  { href: '/products', label: '菜單' },
  { href: '/about', label: '品牌故事' },
  { href: '/guide', label: '訂購與取貨說明' },
  { href: '/faq', label: '常見問題' },
  { href: '/column', label: '專欄' },
];

/** Storefront footer: site links, store facts and the LINE contact. Sits above the phone tab bar. */
export function SiteFooter() {
  return (
    <footer className="no-print mt-8 bg-foreground pb-20 text-[#f6eddc] md:pb-0">
      <div className="mx-auto grid max-w-5xl gap-6 px-5 py-8 md:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <p className="font-serif text-2xl">喜宴好味</p>
          <p className="text-sm leading-6 opacity-80">婚宴會館的招牌菜，做成冷凍調理包帶回家。</p>
        </div>
        <nav aria-label="網站地圖">
          <ul className="grid grid-cols-2 gap-x-4 text-[15px]">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="inline-flex min-h-11 items-center hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-1 text-[15px] leading-6">
          <p>{SITE.storeName}</p>
          <p className="opacity-80">{SITE.address}</p>
          <p className="opacity-80">營業時間 {SITE.hours}</p>
          <p>
            LINE 客服{' '}
            <Link href={SITE.lineUrl} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
              {SITE.lineId}
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
