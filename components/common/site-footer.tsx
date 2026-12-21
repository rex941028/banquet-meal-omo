import Link from 'next/link';
import { SITE } from '@/lib/content/site';
import { OperatorInfo } from '@/components/common/operator-info';

const LINKS = [
  { href: '/products', label: '菜單' },
  { href: '/about', label: '品牌故事' },
  { href: '/guide', label: '訂購與取貨說明' },
  { href: '/faq', label: '常見問題' },
  { href: '/column', label: '專欄' },
  { href: '/reviews', label: '顧客評價' },
];

const POLICY_LINKS = [
  { href: '/privacy', label: '隱私權政策' },
  { href: '/terms', label: '服務條款' },
  { href: '/returns', label: '退換貨政策' },
];

/** Storefront footer: site links, store facts and the LINE contact. Sits above the phone tab bar. */
export function SiteFooter() {
  return (
    <footer className="no-print mt-8 bg-foreground pb-40 text-[#f6eddc] md:pb-0">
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
          <p className="font-bold">{SITE.storeName}</p>
          <p className="opacity-80">營業時間 {SITE.hours}</p>
          <OperatorInfo className="mt-1 text-[14px] leading-6" />
        </div>
      </div>
      <nav aria-label="政策" className="mx-auto flex max-w-5xl flex-wrap gap-x-5 border-t border-white/15 px-5 py-3 text-[14px]">
        {POLICY_LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center hover:underline">
            {l.label}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
