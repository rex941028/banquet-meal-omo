import Link from 'next/link';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { buttonClass } from '@/components/ui/button';

export const metadata: Metadata = { title: '品牌故事', description: '喜宴好味把婚宴會館的招牌菜做成冷凍調理包，讓沒能到場的家人也嘗得到。' };

// 示意文字：師傅、會館與品牌緣起的實際內容請會館提供後替換。
const CHAPTERS = [
  { title: '宴席散場後，最常被問的一句話', body: '「這道還有剩嗎？可以帶回去給家裡的長輩嗎？」每一場婚宴結束，總有客人這樣問。佛跳牆、紅蟳米糕、東坡肉，是宴席上最先被舀空的那幾道。' },
  { title: '照宴席的做法，一份一份封起來', body: '我們請會館的師傅用宴席同樣的配方和火候備料，煮好後急速冷凍、真空封裝。回家只要隔水加熱或放進電鍋，就是宴席上的那個味道。' },
  { title: '每一道菜，都有一句祝福', body: '台灣喜宴的菜名都是吉祥話：團圓、步步高升、早生貴子。不論是年夜飯、家宴，還是送給長輩，都可以把這些祝福一起帶上桌。' },
];

export default function AboutPage() {
  return (
    <>
      <Breadcrumbs trail={[{ label: '品牌故事' }]} />
      <section className="-mx-5 bg-kraft px-6 py-10 md:mx-0 md:rounded-[32px] md:px-12">
        <p className="text-sm font-bold text-primary-hover">品牌故事</p>
        <h1 className="mt-2 text-[34px] leading-tight md:text-5xl">從宴席廚房，到你家餐桌</h1>
      </section>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 py-4">
        {CHAPTERS.map((c, i) => (
          <section key={c.title} className="flex gap-4">
            <span aria-hidden="true" className="font-serif text-4xl leading-none text-primary/70">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="flex flex-col gap-2">
              <h2 className="text-2xl leading-snug">{c.title}</h2>
              <p className="text-[17px] leading-8">{c.body}</p>
            </div>
          </section>
        ))}
        <p className="text-sm text-muted">本頁文字為示意，正式內容待會館提供。</p>
        <Link href="/products" className={buttonClass('primary', 'lg', 'self-start')}>
          看看有哪些菜
        </Link>
      </div>
    </>
  );
}
