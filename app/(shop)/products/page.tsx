import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { ProductGrid } from '@/components/features/catalog/product-card';
import { EmptyState } from '@/components/common/empty-state';
import { cn } from '@/lib/utils';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { IconSearch, IconX } from '@/components/common/icons';
import { buttonClass } from '@/components/ui/button';
import { catalogHref, filterCatalog, MAX_QUERY_LENGTH, normalizeQuery } from '@/lib/products/search';

export const metadata: Metadata = { title: '菜單' };

/**
 * The menu with dish-name search (US-08.1, #10) and categories that keep the
 * search (US-08.2, #34). Everything lives in the URL (?q=…&cat=…), so a
 * reload or a shared link shows the same list; the form works without JavaScript.
 */
export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string | string[] }> }) {
  const params = await searchParams;
  const q = normalizeQuery(params.q);
  const all = await getRepo().listProducts();
  const { results, matchesAnyCategory, categories, category: cat } = filterCatalog(all, q, params.cat);
  // Keep the URL tidy (spaces trimmed, blank search or unknown category dropped) so it always matches what is shown.
  const canonical = catalogHref(q, cat);
  const asked = catalogHref(typeof params.q === 'string' ? params.q : q, params.cat ?? null);
  if (asked !== canonical) redirect(canonical);
  const chip = (active: boolean) =>
    cn('inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm', active ? 'border-primary bg-primary-soft font-bold text-primary-hover' : 'border-border bg-card text-foreground');
  const trail = [
    ...(cat || q ? [{ label: '菜單', href: '/products' }] : [{ label: '菜單' }]),
    ...(cat ? [{ label: cat }] : []),
    ...(q ? [{ label: `搜尋「${q}」` }] : []),
  ];

  return (
    <>
      <Breadcrumbs trail={trail} />
      <h1 className="text-[32px] leading-tight">菜單</h1>

      <form action="/products" method="get" role="search" aria-label="搜尋菜名" className="flex items-center gap-2">
        {cat ? <input type="hidden" name="cat" value={cat} /> : null}
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 focus-within:border-primary">
          <IconSearch size={20} className="shrink-0 text-muted" />
          <span className="sr-only">菜名</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={MAX_QUERY_LENGTH}
            placeholder="輸入菜名，例如：佛跳牆"
            enterKeyHint="search"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          {q ? (
            <Link href={catalogHref('', cat)} aria-label="清除搜尋" className="-mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted">
              <IconX size={16} />
            </Link>
          ) : null}
        </label>
        <button type="submit" className={buttonClass('primary', 'md', 'shrink-0 px-5')}>
          搜尋
        </button>
      </form>

      <nav aria-label="商品分類" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        <Link href={catalogHref(q, null)} className={chip(!cat)} aria-current={!cat ? 'page' : undefined}>
          全部{q ? `（${matchesAnyCategory}）` : ''}
        </Link>
        {/* While searching, categories with matches come first so they are not hidden off the edge at 375px. */}
        {(q ? [...categories].sort((a, b) => Number(b.count > 0) - Number(a.count > 0)) : categories).map((c) => (
          <Link key={c.name} href={catalogHref(q, c.name)} className={chip(cat === c.name)} aria-current={cat === c.name ? 'page' : undefined}>
            {c.name}
            {q ? `（${c.count}）` : ''}
          </Link>
        ))}
      </nav>

      {q && results.length ? (
        <p role="status" className="text-[15px] text-muted">
          {cat ? `「${cat}」分類中` : ''}名稱有「{q}」的商品共 {results.length} 項
        </p>
      ) : null}

      {results.length ? (
        <ProductGrid products={results} />
      ) : q ? (
        <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <p className="text-[17px] font-bold">{cat && matchesAnyCategory > 0 ? `「${cat}」分類沒有符合「${q}」的商品` : `找不到符合「${q}」的商品`}</p>
          <p className="text-muted">
            {cat && matchesAnyCategory > 0 ? `其他分類有 ${matchesAnyCategory} 項符合，可以改看全部分類。` : '換個關鍵字試試，例如只打兩三個字。'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {cat ? (
              <Link href={catalogHref(q, null)} className={buttonClass('secondary')}>
                看全部分類
              </Link>
            ) : null}
            <Link href={catalogHref('', cat)} className={buttonClass(cat ? 'ghost' : 'secondary')}>
              清除搜尋
            </Link>
          </div>
        </div>
      ) : (
        <EmptyState title="這個分類還沒有商品" body="看看其他分類吧。" actionHref="/products" actionLabel="看完整菜單" />
      )}
    </>
  );
}
