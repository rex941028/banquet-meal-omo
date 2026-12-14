import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { getCurrentEvent } from '@/lib/events/current';
import { resolveBundles } from '@/lib/products/bundles';
import { PRICING_RULES } from '@/lib/orders/pricing';
import { DEFAULT_VENUE_NAME, formatTWD } from '@/lib/utils';
import { BundleCard } from '@/components/features/catalog/bundle-card';
import { EventBanner } from '@/components/features/catalog/event-banner';
import { ProductGrid } from '@/components/features/catalog/product-card';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const OMO_PILLARS = [
  {
    step: '01',
    title: '主廚宴席急凍鎖鮮',
    body: `${DEFAULT_VENUE_NAME}總舖師當日現煮後 −40°C 急凍封存，完整保留高湯與食材原味。`,
  },
  {
    step: '02',
    title: '15 分鐘辦桌上桌',
    body: '每道菜皆附完整電鍋／明火復熱指引與食品標示，免備料零廚藝也能端出滿漢全席。',
  },
  {
    step: '03',
    title: '線上與門市點數共用',
    body: `手機綁定會員，線上宅配、喜宴桌卡與門市自取皆可累點折抵，滿 ${formatTWD(PRICING_RULES.freeShippingThreshold)} 享免運。`,
  },
] as const;

export default async function HomePage() {
  const repo = getRepo();
  const [products, event, reviewSummaries] = await Promise.all([
    repo.listProducts(),
    getCurrentEvent(),
    repo.listReviewSummaries(),
  ]);
  const bundles = resolveBundles(products);

  return (
    <>
      <section className="relative overflow-hidden rounded-2xl border border-border bg-foreground text-white shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-banquet.jpg"
          alt="喜宴好味滿漢桌菜主視覺"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#1f1210]/90 via-[#2a1513]/70 to-[#2a1513]/25"
        />
        <div className="relative z-10 flex min-h-72 flex-col justify-center gap-3 p-6 sm:min-h-80 sm:p-8 md:min-h-96 md:max-w-xl md:p-10">
          <span className="inline-flex w-fit items-center rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-bold tracking-wider text-amber-200 backdrop-blur-xs">
            {DEFAULT_VENUE_NAME}・OMO 冷凍功夫菜
          </span>
          <h1 className="font-serif text-3xl leading-tight font-bold text-white sm:text-4xl">
            喜宴上的招牌菜
            <br />
            回家也吃得到
          </h1>
          <p className="text-sm leading-relaxed text-white/85 sm:text-[15px]">
            把宴席上最先被舀空的佛跳牆、紅蟳米糕與東坡肉做成冷凍調理包。加熱 15 分鐘上桌，冷凍宅配或會館門市自取皆享會員點數。
          </p>
          <div className="mt-1 flex flex-wrap gap-2.5">
            <Link href="/products" className={buttonClass('primary', 'md', 'shadow-sm')}>
              立即選購招牌菜
            </Link>
            <Link
              href="/e/ajie-xiaowen"
              prefetch={false}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/40 bg-white/10 px-4 text-sm font-bold text-white backdrop-blur-xs transition-colors hover:bg-white/20"
            >
              體驗喜宴桌卡折 NT$100
            </Link>
          </div>
        </div>
      </section>

      {event ? <EventBanner event={event} /> : null}

      <section aria-label="品牌特色" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {OMO_PILLARS.map((item) => (
          <Card key={item.step} className="gap-1.5 p-4">
            <span className="font-serif text-xs font-bold tracking-widest text-primary">STEP {item.step}</span>
            <h2 className="text-base font-bold text-foreground">{item.title}</h2>
            <p className="text-sm leading-relaxed text-muted">{item.body}</p>
          </Card>
        ))}
      </section>

      {bundles.length > 0 ? (
        <section aria-label="精選套餐" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-bold text-foreground">一鍵組一桌・精選套餐</h2>
              <p className="text-sm text-muted">不用煩惱配菜，點一下整組放進購物車並自動達冷凍免運門檻。</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {bundles.map((bundle) => (
              <BundleCard key={bundle.id} bundle={bundle} />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-label="本月熱賣" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif text-xl font-bold text-foreground">本月熱賣</h2>
          <Link href="/products" className="text-sm font-bold text-primary-hover hover:underline">
            看全部（{products.length}）
          </Link>
        </div>
        <ProductGrid products={products.slice(0, 6)} reviewSummaries={reviewSummaries} />
      </section>
    </>
  );
}
