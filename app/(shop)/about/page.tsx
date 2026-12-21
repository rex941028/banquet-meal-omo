import Link from 'next/link';
import type { Metadata } from 'next';
import { OTHER_BRANCHES, SITE } from '@/lib/content/site';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { buttonClass } from '@/components/ui/button';
import { StorePhoto } from '@/components/common/store-photo';
import { BrandPhoto, type BrandPhotoKey } from '@/components/common/brand-photo';

export const metadata: Metadata = { title: '品牌故事', description: '喜宴好味是聖言之約 VERBUM 婚宴會館的調理包品牌，從新莊創始店出發，把宴席上的招牌菜帶回家。' };

// Sources: verbum-wedding db/seeds/site_contents_brand.sql (品牌介紹、品牌故事) and the team-confirmed
// branch facts; the 新莊創始店 chapter is the project's own setting. See docs/content-sources.md.
const CHAPTERS: { title: string; body: string; photo?: BrandPhotoKey }[] = [
  {
    title: '一切從新莊的一場小婚禮開始',
    body: '聖言之約的故事，始於一場在自家庭院舉辦的小型婚禮。那天沒有華麗的舞台，只有親手佈置的花藝與家人準備的料理，卻讓每一位賓客都記得。後來我們在新莊、輔大校園旁開了第一間會館，也就是現在的新莊創始店。',
    photo: 'courtyardWedding',
  },
  {
    title: '每一場婚禮，都是兩個家庭的約定',
    body: '聖言之約 VERBUM 是一座以「承諾」為名的婚宴會館。從場地、料理到流程，我們都以「單一場域・全心籌備」為原則，讓新人與賓客在同一個地方，完成最重要的一天。之後陸續開了台北忠孝館與台中西屯館。',
    photo: 'banquetHall',
  },
  {
    title: '宴席散場後，最常被問的一句話',
    body: '「這道還有剩嗎？可以帶回去給家裡的長輩嗎？」每一場婚宴結束，總有客人這樣問。於是我們請會館的師傅，用宴席同樣的配方和火候，把最常被打包的那幾道做成冷凍調理包，這就是「喜宴好味」。',
    photo: 'kitchenPacking',
  },
  {
    title: '回到創始店，把喜宴菜帶回家',
    body: '調理包目前在新莊創始店取貨。回家隔水加熱或放進電鍋，就是宴席上的那個味道，也把菜名裡的祝福一起帶上桌。',
  },
];

export default function AboutPage() {
  return (
    <>
      <Breadcrumbs trail={[{ label: '品牌故事' }]} />
      <section className="-mx-5 bg-kraft px-6 py-10 md:mx-0 md:rounded-[32px] md:px-12">
        <p className="text-sm font-bold text-primary-hover">{SITE.brand} 的調理包品牌</p>
        <h1 className="mt-2 text-[34px] leading-tight md:text-5xl">從宴席廚房，到你家餐桌</h1>
      </section>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 py-4">
        {CHAPTERS.map((c, i) => (
          <section key={c.title} className="flex gap-4">
            <span aria-hidden="true" className="font-serif text-4xl leading-none text-primary/70">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h2 className="text-2xl leading-snug">{c.title}</h2>
              <p className="text-[17px] leading-8">{c.body}</p>
              {c.photo ? <BrandPhoto photo={c.photo} className="mt-2 rounded-3xl" sizes="(min-width: 768px) 600px, 100vw" /> : null}
            </div>
          </section>
        ))}
        <StorePhoto />
        <section className="grid gap-3 md:grid-cols-3">
          <div className="rounded-3xl bg-primary p-5 text-white">
            <p className="text-sm opacity-90">創始店・調理包取貨</p>
            <p className="font-serif text-xl">新莊創始店</p>
            <p className="mt-1 text-[15px] leading-6 opacity-90">{SITE.address}</p>
          </div>
          {OTHER_BRANCHES.map((b) => (
            <div key={b.name} className="rounded-3xl bg-card p-5">
              <p className="text-sm text-muted">婚宴會館（暫不提供取貨）</p>
              <p className="font-serif text-xl">{b.name}</p>
              <p className="mt-1 text-[15px] leading-6 text-muted">{b.address}</p>
            </div>
          ))}
        </section>
        <Link href="/products" className={buttonClass('primary', 'lg', 'self-start')}>
          看看有哪些菜
        </Link>
      </div>
    </>
  );
}
