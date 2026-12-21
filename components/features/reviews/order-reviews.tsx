import type { Order, ProductReview } from '@/types/domain';
import { canReview, REVIEW_ERROR, REVIEW_MAX_LENGTH, type ReviewErrorCode } from '@/lib/reviews/rules';
import { submitReview } from '@/app/actions/reviews';
import { Card, CardTitle } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';
import { StarInput } from './star-input';
import { Stars } from './review-list';

const DONE: Record<string, string> = { ok: '謝謝你的評價，已經放到商品頁了。', updated: '評價已更新。' };

/**
 * 21.3 on the order page: after pickup, one form per dish (sending again edits
 * it). Before pickup it only explains when reviews open (AC-2).
 */
export function OrderReviews({ order, reviews, result, resultItem }: { order: Order; reviews: ProductReview[]; result?: string; resultItem?: string }) {
  if (order.items.length === 0) return null;
  if (!canReview(order.status)) {
    if (order.status === 'cancelled' || order.status === 'refunded' || order.status === 'overdue') return null;
    return (
      <Card className="gap-1">
        <CardTitle className="mb-0">評價</CardTitle>
        <p className="text-sm text-muted">只有取貨後才能評價。取完貨回到這裡，就能為吃過的菜打分數。</p>
      </Card>
    );
  }
  return (
    <Card className="gap-3" aria-labelledby="order-reviews-title">
      <CardTitle id="order-reviews-title" className="mb-0">
        評價這次的菜
      </CardTitle>
      {order.items.map((item) => {
        const mine = reviews.find((r) => r.productId === item.productId);
        const here = resultItem === item.productId ? result : undefined;
        const error = here && here in REVIEW_ERROR ? REVIEW_ERROR[here as ReviewErrorCode] : null;
        return (
          <div key={item.productId} id={`review-${item.productId}`} className="flex scroll-mt-24 flex-col gap-2 border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0">
            <p className="font-bold">{item.name}</p>
            {here && DONE[here] ? <Notice tone="success">{DONE[here]}</Notice> : null}
            {error ? <Notice tone="danger">{error}</Notice> : null}
            {mine ? (
              <div className="flex flex-col gap-1 rounded-2xl bg-subtle px-3.5 py-2.5 text-sm">
                <p className="flex items-center gap-2">
                  <Stars rating={mine.rating} />
                  <span className="text-muted">你的評價{mine.isHidden ? '・已被隱藏，不會顯示在商品頁' : ''}</span>
                </p>
                {mine.body ? <p className="whitespace-pre-line">{mine.body}</p> : null}
                {mine.reply ? <p className="text-muted">喜宴好味回覆：{mine.reply}</p> : null}
              </div>
            ) : null}
            <details className="group" open={!mine || Boolean(error)}>
              <summary className="cursor-pointer list-none text-sm font-bold text-primary-hover group-open:hidden">修改評價</summary>
              <form action={submitReview} className="flex flex-col gap-2">
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="productId" value={item.productId} />
                <StarInput name="rating" defaultValue={mine?.rating} label={`${item.name} 的星等`} />
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-bold">想說的話（選填，最多 {REVIEW_MAX_LENGTH} 字）</span>
                  <textarea
                    name="body"
                    defaultValue={mine?.body ?? ''}
                    maxLength={REVIEW_MAX_LENGTH}
                    rows={3}
                    placeholder="味道、份量、加熱方式…"
                    className="rounded-2xl border border-border bg-card px-3.5 py-2.5 text-base"
                  />
                </label>
                <SubmitButton variant="secondary" pendingText="送出中…">
                  {mine ? '更新評價' : '送出評價'}
                </SubmitButton>
              </form>
            </details>
          </div>
        );
      })}
    </Card>
  );
}
