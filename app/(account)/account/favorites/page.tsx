import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatTWD } from '@/lib/utils';
import { favoriteState } from '@/lib/favorites/rules';
import { toggleFavorite } from '@/app/actions/favorites';
import { Card } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { ProductVisual } from '@/components/common/product-visual';
import { SubmitButton } from '@/components/common/submit-button';
import { AddToCart } from '@/components/features/catalog/add-to-cart';

export const metadata: Metadata = { title: '我的收藏' };

const TONE = { on_sale: 'text-success', sold_out: 'text-primary-hover', off_sale: 'text-muted' } as const;

/**
 * 3.2 (#86): the member's saved dishes with today's price and stock. Dishes that sold
 * out or went off sale stay here, marked and without the cart button, until removed.
 */
export default async function FavoritesPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/favorites');
  const items = await getRepo().listFavorites(member.id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Breadcrumbs home={{ label: '會員中心', href: '/account' }} trail={[{ label: '我的收藏' }]} />
      <h1 className="text-xl font-bold">我的收藏</h1>

      {items.length === 0 ? (
        <Card>
          <p>還沒有收藏的菜。</p>
          <p className="text-sm text-muted">在菜單或商品頁點愛心，就會放進這裡，方便下次回購。</p>
          <Link href="/products" className={buttonClass('secondary', 'md')}>
            去看菜單
          </Link>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="收藏清單">
          {items.map(({ product: p }) => {
            const state = favoriteState(p);
            return (
              <li key={p.id} className="flex gap-3 rounded-3xl border border-border bg-card p-3">
                <div className={state.kind === 'off_sale' ? 'size-20 shrink-0 overflow-hidden rounded-2xl opacity-60' : 'size-20 shrink-0 overflow-hidden rounded-2xl'}>
                  <ProductVisual product={p} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {state.kind === 'off_sale' ? (
                    <span className="font-serif text-[17px] leading-snug text-muted">{p.name}</span>
                  ) : (
                    <Link href={`/products/${p.slug}`} className="font-serif text-[17px] leading-snug text-foreground hover:text-primary">
                      {p.name}
                    </Link>
                  )}
                  <p className="flex items-baseline gap-2">
                    <strong>{formatTWD(p.price)}</strong>
                    <span className={`text-[13px] font-bold ${TONE[state.kind]}`}>{state.label}</span>
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <form action={toggleFavorite}>
                      <input type="hidden" name="product" value={p.id} />
                      <input type="hidden" name="slug" value={p.slug} />
                      <input type="hidden" name="back" value="/account/favorites" />
                      <input type="hidden" name="on" value="0" />
                      <SubmitButton variant="ghost" size="sm" ariaLabel={`從收藏移除 ${p.name}`} pendingText="移除中…">
                        移除
                      </SubmitButton>
                    </form>
                    <AddToCart slug={p.slug} name={p.name} compact disabled={!state.canBuy} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
