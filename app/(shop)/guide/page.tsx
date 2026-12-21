import Link from 'next/link';
import type { Metadata } from 'next';
import { faqBy } from '@/lib/content/faq';
import { getColumn } from '@/lib/content/columns';
import { SITE } from '@/lib/content/site';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { SimpleMarkdown } from '@/components/common/simple-markdown';
import { FaqList } from '@/components/common/faq-list';
import { OperatorInfo } from '@/components/common/operator-info';
import { StorePhoto } from '@/components/common/store-photo';

export const metadata: Metadata = { title: '訂購與取貨說明', description: '從下單、轉帳到會館門市自取的完整流程，以及取貨地點、交通與保存方式。' };

/** The how-to-buy page: column #9 (first order) plus the pickup, payment and transport FAQs. */
export default function GuidePage() {
  const intro = getColumn('first-order');
  const faqs = faqBy(['取貨', '付款', '取消', '交通']);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Breadcrumbs trail={[{ label: '訂購與取貨說明' }]} />
      <h1 className="text-[32px] leading-tight">訂購與取貨說明</h1>
      <section className="rounded-[32px] bg-kraft px-5 py-6 md:px-8">
        <h2 className="text-xl">取貨門市</h2>
        <StorePhoto className="mt-3" priority />
        <dl className="mt-2 grid grid-cols-[4.5em_minmax(0,1fr)] gap-y-1.5 text-[16px] leading-7">
          <dt className="text-foreground/70">門市</dt>
          <dd>{SITE.storeName}</dd>
          <dt className="text-foreground/70">地址</dt>
          <dd>{SITE.address}</dd>
          <dt className="text-foreground/70">營業時間</dt>
          <dd>{SITE.hours}</dd>
          <dt className="text-foreground/70">交通</dt>
          <dd>{SITE.transit}</dd>
          <dt className="text-foreground/70">公車</dt>
          <dd>{SITE.bus}</dd>
          <dt className="text-foreground/70">開車</dt>
          <dd>{SITE.car}</dd>
        </dl>
      </section>
      <section className="rounded-[32px] bg-card px-5 py-6 md:px-8" aria-labelledby="operator">
        <h2 id="operator" className="text-xl">營業人資訊</h2>
        <OperatorInfo className="mt-2 text-[16px] leading-7" />
      </section>
      {intro ? (
        <section className="rounded-[32px] bg-card px-5 py-6 md:px-8">
          <SimpleMarkdown source={intro.body} />
        </section>
      ) : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-2xl">常見問題</h2>
        <FaqList items={faqs} />
        <Link href="/faq" className="inline-flex min-h-11 items-center font-bold text-primary">
          看全部常見問題 ›
        </Link>
      </section>
    </div>
  );
}
