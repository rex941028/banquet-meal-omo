import Link from 'next/link';
import type { Metadata } from 'next';
import { COLUMNS } from '@/lib/content/columns';
import { columnCover } from '@/lib/content/column-covers';
import { Breadcrumbs } from '@/components/common/breadcrumbs';

export const metadata: Metadata = { title: '喜宴好味專欄', description: '菜名裡的祝福、家宴份量與備餐時間軸、加熱與送禮的小撇步。' };

export default function ColumnIndexPage() {
  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs trail={[{ label: '專欄' }]} />
      <h1 className="text-[32px] leading-tight">喜宴好味專欄</h1>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {COLUMNS.map((c) => {
          const cover = columnCover(c.slug);
          return (
            <li key={c.slug}>
              <Link href={`/column/${c.slug}`} className="flex h-full flex-col gap-2 rounded-3xl bg-card p-5 hover:bg-subtle">
                {cover && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cover} alt="" className="-mx-5 -mt-5 mb-1 aspect-video w-[calc(100%+2.5rem)] max-w-none rounded-t-3xl object-cover" />
                )}
                <span className="font-serif text-sm text-primary">第 {c.n} 篇</span>
                <span className="font-serif text-xl leading-snug">{c.title}</span>
                <span className="line-clamp-3 text-[15px] leading-6 text-muted">{c.summary}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
