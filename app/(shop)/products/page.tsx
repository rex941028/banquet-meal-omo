import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { filterAndSortProducts, type ProductSort } from '@/lib/products/filter';
import { ProductGrid } from '@/components/features/catalog/product-card';
import { EmptyState } from '@/components/common/empty-state';
import { buttonClass } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: '全部商品' };

const VALID_SORTS: readonly ProductSort[] = ['featured', 'price_asc', 'price_desc'];

function buildProductsHref(params: { cat?: string; q?: string; sort?: ProductSort }): string {
  const sp = new URLSearchParams();
  if (params.cat) sp.set('cat', params.cat);
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.sort && params.sort !== 'featured') sp.set('sort', params.sort);
  const qs = sp.toString();
  return qs ? `/products?${qs}` : '/products';
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string; sort?: string }> }) {
  const { cat = '', q = '', sort: rawSort } = await searchParams;
  const sort: ProductSort = VALID_SORTS.includes(rawSort as ProductSort) ? (rawSort as ProductSort) : 'featured';

  const repo = getRepo();
  const [all, reviewSummaries] = await Promise.all([repo.listProducts(), repo.listReviewSummaries()]);
  const categories = [...new Set(all.map((p) => p.category))];
  const products = filterAndSortProducts(all, { category: cat, q, sort });
  const hasFilter = Boolean(cat || q.trim() || sort !== 'featured');

  const chip = (active: boolean) =>
    cn(
      'inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm',
      active ? 'border-primary bg-primary-soft font-bold text-primary-hover' : 'border-border bg-card text-foreground',
    );

  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold">全部商品</h1>
        <span className="text-sm text-muted">
          共 {products.length} 項{hasFilter ? `（全部 ${all.length} 項）` : ''}
        </span>
      </div>

      <form
        key={`${cat}|${q}|${sort}`}
        method="get"
        action="/products"
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        {cat ? <input type="hidden" name="cat" value={cat} /> : null}
        <Input
          name="q"
          type="search"
          defaultValue={q}
          placeholder="搜尋菜色名稱、成分（例如 佛跳牆、明蝦、蛋酥）"
          aria-label="搜尋商品"
          className="sm:flex-1"
        />
        <div className="flex gap-2">
          <Select name="sort" defaultValue={sort} aria-label="排序方式" className="min-w-0 flex-1 sm:w-40 sm:flex-none">
            <option value="featured">精選推薦</option>
            <option value="price_asc">價格：低到高</option>
            <option value="price_desc">價格：高到低</option>
          </Select>
          <button type="submit" className={buttonClass('primary', 'md', 'shrink-0')}>
            搜尋
          </button>
          {hasFilter ? (
            <Link href="/products" className={buttonClass('secondary', 'md', 'shrink-0')}>
              重設
            </Link>
          ) : null}
        </div>
      </form>

      <nav aria-label="商品分類" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        <Link href={buildProductsHref({ q, sort })} className={chip(!cat)} aria-current={!cat ? 'page' : undefined}>
          全部
        </Link>
        {categories.map((c) => (
          <Link
            key={c}
            href={buildProductsHref({ cat: c, q, sort })}
            className={chip(cat === c)}
            aria-current={cat === c ? 'page' : undefined}
          >
            {c}
          </Link>
        ))}
      </nav>

      {products.length ? (
        <ProductGrid products={products} reviewSummaries={reviewSummaries} />
      ) : (
        <EmptyState title="找不到符合條件的商品" body="換個關鍵字或看看全部喜宴招牌菜吧。" actionHref="/products" actionLabel="看全部商品" />
      )}
    </>
  );
}
