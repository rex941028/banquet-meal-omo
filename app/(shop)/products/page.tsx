import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { ProductGrid } from '@/components/features/catalog/product-card';
import { hotIds } from '@/lib/recommend/hot';
import { favoriteIdsForSession } from '@/lib/favorites/server';
import { EmptyState } from '@/components/common/empty-state';
import { cn } from '@/lib/utils';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { IconSearch, IconX } from '@/components/common/icons';
import { buttonClass } from '@/components/ui/button';
import { MAX_QUERY_LENGTH } from '@/lib/products/search';
import {
  activeFilterCount,
  allergenOptions,
  applyCatalog,
  catalogUrl,
  parseCatalogState,
  SORT_LABEL,
  STORAGE_LABEL,
  type CatalogState,
  type SortKey,
} from '@/lib/products/catalog';

export const metadata: Metadata = { title: '菜單' };

type Raw = Record<string, string | string[] | undefined>;

/** Same parameters regardless of order; empty values count as different (they get tidied away). */
function sameQuery(raw: Raw, canonical: string): boolean {
  const entries = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${v}`).sort().join('&');
  const asked = Object.entries(raw).flatMap(([k, v]) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((x): [string, string] => [k, x]));
  const wanted = [...new URLSearchParams(canonical.split('?')[1] ?? '').entries()];
  return entries(asked) === entries(wanted);
}

/**
 * The menu with dish-name search (US-08.1, #10), categories that keep the search
 * (US-08.2, #34), and advanced search, filters and sort: search the description
 * and ingredients too, price range, in stock only, vegetarian, storage type,
 * allergens to avoid, and four sort orders. Everything lives in the URL; the
 * forms and links work without JavaScript.
 */
export default async function ProductsPage({ searchParams }: { searchParams: Promise<Raw> }) {
  const raw = await searchParams;
  const [all, favoriteIds, hot] = await Promise.all([getRepo().listProducts(), favoriteIdsForSession(), hotIds()]);
  const s = parseCatalogState(raw, all);
  const canonical = catalogUrl(s);
  if (!sameQuery(raw, canonical)) redirect(canonical);

  const { results, matchesAnyCategory, categories } = applyCatalog(all, s);
  const allergens = allergenOptions(all);
  const filters = activeFilterCount(s);
  const narrowed = Boolean(s.q) || filters > 0;
  const go = (patch: Partial<CatalogState>) => catalogUrl({ ...s, ...patch });
  const chip = (active: boolean) =>
    cn('inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm', active ? 'border-primary bg-primary-soft font-bold text-primary-hover' : 'border-border bg-card text-foreground');
  const trail = [
    ...(s.cat || s.q ? [{ label: '菜單', href: '/products' }] : [{ label: '菜單' }]),
    ...(s.cat ? [{ label: s.cat }] : []),
    ...(s.q ? [{ label: `搜尋「${s.q}」` }] : []),
  ];
  // Removable chips for each advanced condition that is on.
  const active: { label: string; href: string }[] = [
    ...(s.q && s.scope === 'all' ? [{ label: '也搜尋介紹與食材', href: go({ scope: 'name' }) }] : []),
    ...(s.min !== null ? [{ label: `NT$${s.min} 以上`, href: go({ min: null }) }] : []),
    ...(s.max !== null ? [{ label: `NT$${s.max} 以下`, href: go({ max: null }) }] : []),
    ...(s.inStock ? [{ label: '只看有現貨', href: go({ inStock: false }) }] : []),
    ...(s.veg ? [{ label: '只看素食', href: go({ veg: false }) }] : []),
    ...(s.storage ? [{ label: STORAGE_LABEL[s.storage], href: go({ storage: null }) }] : []),
    ...s.avoid.map((a) => ({ label: `不含${a}`, href: go({ avoid: s.avoid.filter((x) => x !== a) }) })),
  ];
  const field = 'min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base';

  return (
    <>
      <Breadcrumbs trail={trail} />
      <h1 className="text-[32px] leading-tight">菜單</h1>

      <form action="/products" method="get" role="search" aria-label="搜尋菜名" className="flex flex-col gap-2">
        {s.cat ? <input type="hidden" name="cat" value={s.cat} /> : null}
        {s.sort !== 'default' ? <input type="hidden" name="sort" value={s.sort} /> : null}
        <div className="flex items-center gap-2">
          <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 focus-within:border-primary">
            <IconSearch size={20} className="shrink-0 text-muted" />
            <span className="sr-only">菜名</span>
            <input
              type="search"
              name="q"
              defaultValue={s.q}
              maxLength={MAX_QUERY_LENGTH}
              placeholder="輸入菜名，例如：佛跳牆"
              enterKeyHint="search"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            />
            {s.q ? (
              <Link href={go({ q: '', scope: 'name' })} aria-label="清除搜尋" className="-mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted">
                <IconX size={16} />
              </Link>
            ) : null}
          </label>
          <button type="submit" className={buttonClass('primary', 'md', 'shrink-0 px-5')}>
            搜尋
          </button>
        </div>

        <details className="group rounded-2xl border border-border bg-card" open={filters > 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-[15px] font-bold">
            <span>進階搜尋與篩選{filters ? `（${filters}）` : ''}</span>
            <span aria-hidden="true" className="text-muted group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="flex flex-col gap-3 border-t border-border px-4 pt-3 pb-4">
            <fieldset className="flex flex-col gap-1">
              <legend className="text-sm font-bold">搜尋範圍</legend>
              <label className="flex min-h-9 items-center gap-2 text-[15px]">
                <input type="radio" name="scope" value="name" defaultChecked={s.scope === 'name'} className="size-5" />
                只搜菜名
              </label>
              <label className="flex min-h-9 items-center gap-2 text-[15px]">
                <input type="radio" name="scope" value="all" defaultChecked={s.scope === 'all'} className="size-5" />
                菜名、介紹與食材都搜（例如打「干貝」）
              </label>
            </fieldset>
            <fieldset className="flex flex-col gap-1">
              <legend className="text-sm font-bold">價格（新台幣）</legend>
              <div className="flex items-center gap-2">
                <input name="min" type="number" inputMode="numeric" min={0} step={10} defaultValue={s.min ?? ''} placeholder="最低" aria-label="最低價格" className={field} />
                <span aria-hidden="true">～</span>
                <input name="max" type="number" inputMode="numeric" min={0} step={10} defaultValue={s.max ?? ''} placeholder="最高" aria-label="最高價格" className={field} />
              </div>
            </fieldset>
            <div className="flex flex-col gap-1">
              <label className="flex min-h-9 items-center gap-2 text-[15px]">
                <input type="checkbox" name="stock" value="1" defaultChecked={s.inStock} className="size-5" />
                只看有現貨
              </label>
              <label className="flex min-h-9 items-center gap-2 text-[15px]">
                <input type="checkbox" name="veg" value="1" defaultChecked={s.veg} className="size-5" />
                只看素食（全素、蛋奶素、五辛素）
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm font-bold">
              保存方式
              <select name="storage" defaultValue={s.storage ?? ''} className={field}>
                <option value="">全部</option>
                {Object.entries(STORAGE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {allergens.length ? (
              <fieldset className="flex flex-col gap-1">
                <legend className="text-sm font-bold">不要含有這些過敏原</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {allergens.map((a) => (
                    <label key={a} className="flex min-h-9 items-center gap-2 text-[15px]">
                      <input type="checkbox" name="avoid" value={a} defaultChecked={s.avoid.includes(a)} className="size-5" />
                      {a}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={buttonClass('primary', 'md')}>
                套用條件
              </button>
              {filters > 0 ? (
                <Link href={catalogUrl({ ...s, scope: 'name', min: null, max: null, inStock: false, veg: false, storage: null, avoid: [] })} className={buttonClass('ghost', 'md')}>
                  清除篩選
                </Link>
              ) : null}
            </div>
          </div>
        </details>
      </form>

      {active.length ? (
        <ul aria-label="目前的篩選條件" className="flex flex-wrap gap-2">
          {active.map((a) => (
            <li key={a.label}>
              <Link href={a.href} aria-label={`取消「${a.label}」`} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-primary-soft px-3 text-sm font-bold text-primary-hover">
                {a.label}
                <IconX size={14} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <nav aria-label="商品分類" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        <Link href={go({ cat: null })} className={chip(!s.cat)} aria-current={!s.cat ? 'page' : undefined}>
          全部{narrowed ? `（${matchesAnyCategory}）` : ''}
        </Link>
        {/* While narrowing, categories with matches come first so they are not hidden off the edge at 375px. */}
        {(narrowed ? [...categories].sort((a, b) => Number(b.count > 0) - Number(a.count > 0)) : categories).map((c) => (
          <Link key={c.name} href={go({ cat: c.name })} className={chip(s.cat === c.name)} aria-current={s.cat === c.name ? 'page' : undefined}>
            {c.name}
            {narrowed ? `（${c.count}）` : ''}
          </Link>
        ))}
      </nav>

      <nav aria-label="排序" className="-mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 text-sm">
        <span className="shrink-0 text-muted">排序</span>
        {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
          <Link
            key={k}
            href={go({ sort: k })}
            aria-current={s.sort === k ? 'page' : undefined}
            className={cn('inline-flex min-h-9 shrink-0 items-center rounded-full px-3', s.sort === k ? 'bg-foreground font-bold text-background' : 'text-foreground underline-offset-4 hover:underline')}
          >
            {SORT_LABEL[k]}
          </Link>
        ))}
      </nav>

      {narrowed && results.length ? (
        <p role="status" className="text-[15px] text-muted">
          {s.cat ? `「${s.cat}」分類中` : ''}
          {s.q ? `名稱${s.scope === 'all' ? '或介紹' : ''}有「${s.q}」` : '符合條件'}的商品共 {results.length} 項
        </p>
      ) : null}

      {results.length ? (
        <ProductGrid products={results} favoriteIds={favoriteIds} back={canonical} hot={hot} />
      ) : narrowed ? (
        <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <p className="text-[17px] font-bold">
            {s.cat && matchesAnyCategory > 0 ? `「${s.cat}」分類沒有符合${s.q ? `「${s.q}」` : '條件'}的商品` : s.q ? `找不到符合「${s.q}」的商品` : '沒有符合條件的商品'}
          </p>
          <p className="text-muted">
            {s.cat && matchesAnyCategory > 0 ? `其他分類有 ${matchesAnyCategory} 項符合，可以改看全部分類。` : filters > 0 ? '放寬一些篩選條件試試。' : '換個關鍵字試試，例如只打兩三個字。'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {s.cat ? (
              <Link href={go({ cat: null })} className={buttonClass('secondary')}>
                看全部分類
              </Link>
            ) : null}
            {s.q ? (
              <Link href={go({ q: '', scope: 'name' })} className={buttonClass(s.cat ? 'ghost' : 'secondary')}>
                清除搜尋
              </Link>
            ) : null}
            {filters > 0 ? (
              <Link href={catalogUrl({ ...s, scope: 'name', min: null, max: null, inStock: false, veg: false, storage: null, avoid: [] })} className={buttonClass('ghost')}>
                清除篩選
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <EmptyState title="這個分類還沒有商品" body="看看其他分類吧。" actionHref="/products" actionLabel="看完整菜單" />
      )}
    </>
  );
}
