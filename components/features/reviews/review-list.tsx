import Link from 'next/link';
import type { ProductReview } from '@/types/domain';
import { formatDate } from '@/lib/utils';
import { starsText, type RatingSummary } from '@/lib/reviews/rules';

export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span role="img" aria-label={`${rating} 顆星`} className={className ?? 'text-[#d99a2b]'}>
      {starsText(rating)}
    </span>
  );
}

/** Average and count (AC-1); hidden reviews are already left out of the summary. */
export function RatingSummaryLine({ summary }: { summary: RatingSummary }) {
  if (!summary.average) return <p className="text-[15px] text-muted">還沒有評價，取貨後歡迎來分享。</p>;
  return (
    <p className="flex flex-wrap items-baseline gap-2" data-testid="rating-summary">
      <strong className="text-3xl">{summary.average.toFixed(1)}</strong>
      <Stars rating={summary.average} className="text-lg text-[#d99a2b]" />
      <span className="text-sm text-muted">{summary.count} 則評價</span>
    </p>
  );
}

/** One review card; `showProduct` on the board, where reviews of every dish are mixed. */
export function ReviewItem({ review, showProduct }: { review: ProductReview; showProduct?: boolean }) {
  return (
    <li className="flex flex-col gap-1.5 rounded-3xl border border-border bg-card p-4">
      {showProduct && review.productSlug ? (
        <Link href={`/products/${review.productSlug}`} className="font-serif text-[16px] font-bold text-foreground">
          {review.productName}
        </Link>
      ) : null}
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Stars rating={review.rating} />
        <span className="font-bold">{review.authorLabel}</span>
        <span className="text-muted">已取貨・{formatDate(review.createdAt)}</span>
      </p>
      {review.body ? <p className="text-[15px] whitespace-pre-line">{review.body}</p> : null}
      {review.reply ? (
        <div className="rounded-2xl bg-subtle px-3.5 py-2.5 text-sm">
          <p className="font-bold">喜宴好味回覆</p>
          <p className="whitespace-pre-line">{review.reply}</p>
        </div>
      ) : null}
    </li>
  );
}
