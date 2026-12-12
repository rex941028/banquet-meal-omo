import type { ProductReview } from '@/types/domain';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';

function Stars({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'lg' }) {
  const full = Math.round(rating);
  return (
    <span
      className={size === 'lg' ? 'text-lg tracking-wider text-accent' : 'text-sm tracking-wide text-accent'}
      aria-label={`${rating} 顆星（滿分 5 顆星）`}
    >
      {'★'.repeat(Math.max(0, Math.min(5, full)))}
      <span className="text-border">{'★'.repeat(Math.max(0, 5 - full))}</span>
    </span>
  );
}

export function ReviewList({ reviews }: { reviews: readonly ProductReview[] }) {
  const count = reviews.length;
  const avg = count > 0 ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : 0;

  return (
    <Card className="gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>賓客口碑評價</CardTitle>
        <span className="text-xs text-muted">僅限已購會員針對實買訂單撰寫</span>
      </div>

      {count === 0 ? (
        <p className="text-sm text-muted">目前尚無評價，購買這道菜後可於會員訂單明細留下第一則心得。</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 rounded-xl bg-subtle/70 p-4 sm:grid-cols-[140px_minmax(0,1fr)] sm:items-center">
            <div className="flex flex-col items-start sm:items-center">
              <strong className="font-serif text-4xl font-bold text-foreground">{avg.toFixed(1)}</strong>
              <Stars rating={avg} size="lg" />
              <span className="mt-0.5 text-xs text-muted">共 {count} 則已購驗證評價</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {[5, 4, 3, 2, 1].map((star) => {
                const n = reviews.filter((r) => r.rating === star).length;
                const pct = Math.round((n * 100) / count);
                return (
                  <div key={star} className="flex items-center gap-2 text-xs">
                    <span className="w-8 shrink-0 text-right font-medium text-muted">{star} 星</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-card">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-6 shrink-0 text-muted">{n}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <ul className="flex flex-col divide-y divide-border">
            {reviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-1.5 py-3.5 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-foreground">{review.authorName}</strong>
                  <Stars rating={review.rating} />
                  <Badge tone="success">已購驗證</Badge>
                  {review.eventCoupleName ? (
                    <Badge tone="brand">{review.eventCoupleName} 喜宴賓客</Badge>
                  ) : null}
                  <span className="ml-auto text-xs text-muted">{formatDate(review.createdAt)}</span>
                </div>
                <p className="text-[15px] leading-relaxed text-foreground/90">{review.comment}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
