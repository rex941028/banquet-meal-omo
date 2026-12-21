import Link from 'next/link';
import type { ProductReview } from '@/types/domain';
import { summarize } from '@/lib/reviews/rules';
import { RatingSummaryLine, ReviewItem } from './review-list';

const SHOWN = 5;

/** 21.3: reviews on the product page, newest first, with the average of visible reviews. */
export function ProductReviews({ slug, reviews }: { slug: string; reviews: ProductReview[] }) {
  const summary = summarize(reviews);
  return (
    <section aria-labelledby="reviews-title" className="flex flex-col gap-3 md:col-span-2">
      <h2 id="reviews-title" className="text-2xl">
        顧客評價
      </h2>
      <RatingSummaryLine summary={summary} />
      {reviews.length ? (
        <ul className="flex flex-col gap-2.5">
          {reviews.slice(0, SHOWN).map((r) => (
            <ReviewItem key={r.id} review={r} />
          ))}
        </ul>
      ) : null}
      <p className="text-[13px] text-muted">只有在門市取過這道菜的會員能評價，每筆訂單每道菜一則。</p>
      {reviews.length > SHOWN ? (
        <Link href={`/reviews?product=${slug}`} className="text-sm font-bold">
          看全部 {reviews.length} 則評價
        </Link>
      ) : null}
    </section>
  );
}
