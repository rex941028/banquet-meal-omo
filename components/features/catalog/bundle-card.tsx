'use client';
import Link from 'next/link';
import { useActionState, useEffect, useRef } from 'react';
import { addBundleToCart, type CartActionState } from '@/app/actions/cart';
import { SubmitButton } from '@/components/common/submit-button';
import { useToast } from '@/components/common/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { ResolvedBundle } from '@/lib/products/bundles';
import { PRICING_RULES } from '@/lib/orders/pricing';
import { formatTWD } from '@/lib/utils';

export function BundleCard({ bundle }: { bundle: ResolvedBundle }) {
  const [state, action] = useActionState<CartActionState, FormData>(addBundleToCart, null);
  const { showToast } = useToast();
  const lastAtRef = useRef<number>(0);

  useEffect(() => {
    if (!state || state.at === lastAtRef.current) return;
    lastAtRef.current = state.at;
    showToast({
      message: state.message,
      tone: state.ok ? 'success' : 'danger',
      href: state.ok ? '/cart' : undefined,
      actionLabel: state.ok ? '前往購物車' : undefined,
    });
  }, [showToast, state]);

  return (
    <Card className="relative justify-between gap-3 overflow-hidden border-primary-line/70 bg-gradient-to-br from-card via-card to-primary-soft/35 p-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">{bundle.badge}</Badge>
          {bundle.qualifiesFreeShipping ? (
            <Badge tone="success">達免運門檻・現省 {formatTWD(PRICING_RULES.deliveryFee)}</Badge>
          ) : null}
        </div>
        <h3 className="font-serif text-xl font-bold text-foreground">{bundle.name}</h3>
        <p className="text-sm text-muted">{bundle.tagline}</p>
        <p className="text-xs font-medium text-muted">{bundle.servings}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {bundle.items.map((item) => (
            <Link
              key={item.id}
              href={`/products/${item.slug}`}
              className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground hover:border-primary hover:text-primary"
            >
              {item.name}
              {item.available <= 0 ? '（缺貨）' : ''}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-3 border-t border-border/70 pt-3">
        <div>
          <span className="block text-xs text-muted">組合原價合計</span>
          <strong className="text-xl font-bold text-primary-hover">{formatTWD(bundle.totalPrice)}</strong>
        </div>
        <form action={action}>
          <input type="hidden" name="bundleId" value={bundle.id} />
          <SubmitButton variant="primary" size="md" pendingText="組菜中…" disabled={!bundle.available}>
            {bundle.available ? '一鍵整組加入' : '目前缺貨'}
          </SubmitButton>
        </form>
      </div>
    </Card>
  );
}
