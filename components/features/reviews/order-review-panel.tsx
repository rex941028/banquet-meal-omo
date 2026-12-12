'use client';
import { useActionState, useState } from 'react';
import { submitReviewAction, type ReviewActionState } from '@/app/actions/reviews';
import { SubmitButton } from '@/components/common/submit-button';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import type { OrderItem, ProductReview } from '@/types/domain';
import { cn } from '@/lib/utils';

function ItemReviewForm({
  orderId,
  item,
  existing,
}: {
  orderId: string;
  item: OrderItem;
  existing?: ProductReview;
}) {
  const [rating, setRating] = useState<number>(existing?.rating ?? 5);
  const [comment, setComment] = useState<string>(existing?.comment ?? '');
  const [state, action] = useActionState<ReviewActionState, FormData>(submitReviewAction, null);

  return (
    <form action={action} className="flex flex-col gap-2.5 rounded-xl border border-border bg-background/50 p-3.5">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="productId" value={item.productId} />
      <input type="hidden" name="rating" value={rating} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-foreground">{item.name}</span>
        {existing || state?.ok ? <Badge tone="success">已評價</Badge> : <Badge tone="neutral">尚未評價</Badge>}
      </div>

      <div className="flex items-center gap-1" role="radiogroup" aria-label={`${item.name} 評分`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setRating(star)}
            aria-label={`${star} 顆星`}
            aria-pressed={rating === star}
            className={cn(
              'min-h-9 min-w-9 rounded-lg text-xl transition-colors',
              star <= rating ? 'text-accent' : 'text-border hover:text-accent/60',
            )}
          >
            ★
          </button>
        ))}
        <span className="ml-2 text-xs text-muted">{rating} / 5 顆星</span>
      </div>

      <textarea
        name="comment"
        rows={2}
        minLength={2}
        maxLength={300}
        required
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="分享加熱後的口感、份量或家人反應（2–300 字）"
        className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus:border-primary"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className={cn('text-xs', state?.ok ? 'text-success' : 'text-primary-hover')}>
          {state?.message ?? ''}
        </p>
        <SubmitButton variant={existing ? 'secondary' : 'primary'} size="sm" pendingText="送出中…">
          {existing ? '更新評價' : '送出評價'}
        </SubmitButton>
      </div>
    </form>
  );
}

export function OrderReviewPanel({
  orderId,
  items,
  existingReviews,
}: {
  orderId: string;
  items: readonly OrderItem[];
  existingReviews: readonly ProductReview[];
}) {
  const byProduct = new Map(existingReviews.map((r) => [r.productId, r]));
  // Deduplicate by productId in case historical order items ever repeat.
  const uniqueItems = Array.from(new Map(items.map((i) => [i.productId, i])).values());

  return (
    <Card className="gap-3">
      <div>
        <CardTitle>評價這次買的菜</CardTitle>
        <p className="mt-0.5 text-xs text-muted">你的評價會加上「已購驗證」徽章顯示於商品頁（姓名自動隱藏保護隱私）。</p>
      </div>
      <div className="flex flex-col gap-3">
        {uniqueItems.map((item) => (
          <ItemReviewForm key={item.productId} orderId={orderId} item={item} existing={byProduct.get(item.productId)} />
        ))}
      </div>
    </Card>
  );
}
