import Link from 'next/link';
import type { Metadata } from 'next';
import { FAQ, FAQ_CATEGORIES } from '@/lib/content/faq';
import { SITE } from '@/lib/content/site';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { FaqList } from '@/components/common/faq-list';

export const metadata: Metadata = { title: '常見問題', description: '取貨、付款、加熱保存、退貨與送禮的常見問題。' };

export default function FaqPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Breadcrumbs trail={[{ label: '常見問題' }]} />
      <h1 className="text-[32px] leading-tight">常見問題</h1>
      <nav aria-label="問題分類" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {FAQ_CATEGORIES.map((c) => (
          <a key={c} href={`#${encodeURIComponent(c)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-card px-4 text-[15px]">
            {c}
          </a>
        ))}
      </nav>
      {FAQ_CATEGORIES.map((c) => (
        <section key={c} id={c} className="flex scroll-mt-20 flex-col gap-2">
          <h2 className="text-xl text-primary-hover">{c}</h2>
          <FaqList items={FAQ.filter((f) => f.category === c)} />
        </section>
      ))}
      <p className="rounded-3xl bg-kraft px-5 py-4 text-[16px] leading-7">
        找不到答案？加入 LINE 官方帳號{' '}
        <Link href={SITE.lineUrl} className="font-bold text-primary-hover underline underline-offset-4">
          {SITE.lineId}
        </Link>
        ，由真人客服回覆。
      </p>
    </div>
  );
}
