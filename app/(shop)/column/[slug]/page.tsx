import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { COLUMNS, getColumn } from '@/lib/content/columns';
import { columnCover } from '@/lib/content/column-covers';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { SimpleMarkdown } from '@/components/common/simple-markdown';
import { buttonClass } from '@/components/ui/button';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return COLUMNS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = getColumn((await params).slug);
  return c ? { title: c.title, description: c.summary } : {};
}

export default async function ColumnPage({ params }: Props) {
  const article = getColumn((await params).slug);
  if (!article) notFound();
  const cover = columnCover(article.slug);
  const next = COLUMNS[(COLUMNS.indexOf(article) + 1) % COLUMNS.length]!;
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Breadcrumbs trail={[{ label: '專欄', href: '/column' }, { label: article.title }]} />
      <header className="flex flex-col gap-2">
        <p className="font-serif text-primary">第 {article.n} 篇</p>
        <h1 className="text-[30px] leading-tight md:text-4xl">{article.title}</h1>
      </header>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="aspect-video w-full rounded-[32px] object-cover" />
      )}
      <SimpleMarkdown source={article.body} />
      <div className="flex flex-col gap-3 rounded-[32px] bg-kraft p-5 md:flex-row md:items-center md:justify-between">
        <Link href={`/column/${next.slug}`} className="inline-flex min-h-11 items-center font-serif text-lg">
          下一篇：{next.title} ›
        </Link>
        <Link href="/products" className={buttonClass('primary', 'md')}>
          看菜單
        </Link>
      </div>
    </article>
  );
}
