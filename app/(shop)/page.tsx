import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { COLUMNS } from '@/lib/content/columns';
import { columnCover } from '@/lib/content/column-covers';
import { SITE } from '@/lib/content/site';
import { ProductGrid } from '@/components/features/catalog/product-card';
import { hotIds } from '@/lib/recommend/hot';
import { favoriteIdsForSession } from '@/lib/favorites/server';
import { ProductVisual } from '@/components/common/product-visual';
import { buttonClass } from '@/components/ui/button';
import { StorePhoto } from '@/components/common/store-photo';
import { BrandPhoto, type BrandPhotoKey } from '@/components/common/brand-photo';

const STEPS: { title: string; body: string; photo: BrandPhotoKey }[] = [
  { title: '線上挑菜', body: '加入購物車、送出訂單，商品先為你保留 24 小時。', photo: 'stepBrowse' },
  { title: '轉帳付款', body: '照付款頁的帳號轉帳，一鍵就能複製帳號和金額。', photo: 'stepPay' },
  { title: '門市自取', body: '門市確認入帳後，出示會員中心的取貨 QR 就能帶回家。', photo: 'stepPickup' },
];

/** Brand front door: hero, picks, how to buy, story, store and column. The full menu lives at /products. */
export default async function HomePage() {
  const [products, favoriteIds, hot] = await Promise.all([getRepo().listProducts(), favoriteIdsForSession(), hotIds()]);
  const picks = products.slice(0, 4);
  const hero = products.find((p) => p.imageUrl) ?? products[0];

  return (
    <>
      <section className="-mx-5 -mt-4 overflow-hidden bg-kraft md:mx-0 md:mt-0 md:grid md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:rounded-[32px]">
        <div className="flex flex-col gap-3 px-6 pt-8 pb-6 md:justify-center md:px-10 md:py-12">
          <p className="text-sm font-bold text-primary-hover">婚宴會館主廚的家常味</p>
          <h1 className="text-[34px] leading-[1.2] md:text-[46px]">
            <span className="whitespace-nowrap">喜宴上的招牌菜，</span>
            <br />
            <span className="whitespace-nowrap">回家也吃得到</span>
          </h1>
          <p className="max-w-md text-[16px] leading-7 text-foreground/80">每一道都是宴席上最先被舀空的那一盤。冷凍保存，加熱 15 分鐘就上桌，到會館門市自取。</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href="/products" className={buttonClass('primary', 'lg')}>
              看菜單
            </Link>
            <Link href="/guide" className={buttonClass('secondary', 'lg', 'border-transparent bg-card/80')}>
              第一次購買
            </Link>
          </div>
        </div>
        {hero ? (
          <div className="aspect-[4/3] md:aspect-auto md:min-h-[420px]" aria-hidden="true">
            <ProductVisual product={hero} large />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 pt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-2xl">本月推薦</h2>
          <Link href="/products" className="inline-flex min-h-11 items-center text-[15px] font-bold text-primary">
            看完整菜單 ›
          </Link>
        </div>
        <ProductGrid products={picks} favoriteIds={favoriteIds} back="/" hot={hot} />
      </section>

      <section aria-labelledby="how" className="mt-6 rounded-[32px] bg-card px-5 py-7 md:px-10">
        <h2 id="how" className="text-2xl">怎麼買？三步驟帶回家</h2>
        <ol className="mt-4 grid gap-3 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-3 rounded-3xl bg-background p-4">
              <BrandPhoto photo={s.photo} fill className="aspect-[4/3] rounded-2xl" sizes="(min-width: 768px) 320px, 100vw" />
              <div className="flex gap-3">
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-serif text-lg text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="font-serif text-lg">{s.title}</p>
                  <p className="text-[15px] leading-6 text-muted">{s.body}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <Link href="/guide" className="mt-3 inline-flex min-h-11 items-center text-[15px] font-bold text-primary">
          完整的訂購與取貨說明 ›
        </Link>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-[32px] bg-primary px-6 py-7 text-white">
          <h2 className="text-2xl">從宴席廚房到你家餐桌</h2>
          <p className="text-[16px] leading-7 text-white/90">會館的師傅每天為婚宴備菜，我們把客人最常打包的那幾道，照宴席的做法做成調理包，讓沒能到場的家人也嘗得到。</p>
          <Link href="/about" className="mt-1 inline-flex min-h-11 items-center font-bold text-white underline underline-offset-4">
            看我們的故事
          </Link>
          <BrandPhoto photo="familyTable" fill className="mt-2 min-h-72 flex-1 rounded-2xl" sizes="(min-width: 768px) 480px, 100vw" />
        </div>
        <div className="flex flex-col gap-2 rounded-[32px] bg-card px-6 py-7">
          <h2 className="text-2xl">取貨門市</h2>
          <StorePhoto className="rounded-2xl" sizes="(min-width: 768px) 480px, 100vw" />
          <dl className="grid grid-cols-[4.5em_minmax(0,1fr)] gap-y-1.5 text-[15px] leading-6">
            <dt className="text-muted">門市</dt>
            <dd>{SITE.storeName}</dd>
            <dt className="text-muted">地址</dt>
            <dd>{SITE.address}</dd>
            <dt className="text-muted">營業時間</dt>
            <dd>{SITE.hours}</dd>
            <dt className="text-muted">交通</dt>
            <dd>{SITE.transit}</dd>
          </dl>
        </div>
      </section>

      <section className="mt-6 flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-2xl">喜宴好味專欄</h2>
          <Link href="/column" className="inline-flex min-h-11 items-center text-[15px] font-bold text-primary">
            全部文章 ›
          </Link>
        </div>
        <ul className="grid gap-3 md:grid-cols-3">
          {COLUMNS.slice(0, 3).map((c) => {
            const cover = columnCover(c.slug);
            return (
              <li key={c.slug}>
                <Link href={`/column/${c.slug}`} className="flex h-full flex-col gap-1.5 rounded-3xl bg-card p-5 hover:bg-subtle">
                  {cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" className="-mx-5 -mt-5 mb-1 aspect-video w-[calc(100%+2.5rem)] max-w-none rounded-t-3xl object-cover" />
                  )}
                  <span className="font-serif text-lg leading-snug">{c.title}</span>
                  <span className="line-clamp-2 text-[15px] leading-6 text-muted">{c.summary}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
