import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/utils';
import { HIDE_REASON_MAX_LENGTH, REPLY_MAX_LENGTH, summarize } from '@/lib/reviews/rules';
import { moderateReview } from '@/app/actions/reviews';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';
import { Stars } from '@/components/features/reviews/review-list';

/** 21.8: every review, hidden ones included; admins hide unsuitable ones and reply. */
export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/reviews');
  const { saved, error } = await searchParams;
  const reviews = await getRepo().listReviews({ includeHidden: true });
  const summary = summarize(reviews);
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">商品評價</h1>
        <p className="text-sm text-muted">
          共 {reviews.length} 則，顯示中 {summary.count} 則{summary.average ? `，平均 ${summary.average.toFixed(1)} 星` : ''}。隱藏的評價不會出現在商品頁，也不算進平均。
        </p>
      </div>
      {saved ? <Notice tone="success">已儲存。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {reviews.length === 0 ? <p className="text-sm text-muted">還沒有評價。</p> : null}
      <ul className="flex flex-col gap-2">
        {reviews.map((r) => (
          <li key={r.id} id={`r-${r.id}`} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
            <p className="flex flex-wrap items-center gap-2">
              {r.isHidden ? <Badge tone="neutral">已隱藏</Badge> : <Badge tone="success">顯示中</Badge>}
              <Link href={`/products/${r.productSlug}`} className="font-bold">
                {r.productName || '（已下架商品）'}
              </Link>
              <Stars rating={r.rating} />
              <span className="text-sm text-muted">
                {r.authorLabel}・{formatDateTime(r.createdAt)}
              </span>
            </p>
            {r.body ? <p className="text-[15px] whitespace-pre-line">{r.body}</p> : <p className="text-sm text-muted">（只有星等）</p>}
            <form action={moderateReview} className="flex flex-col gap-2 rounded-2xl bg-subtle p-3">
              <input type="hidden" name="id" value={r.id} />
              <label className="flex items-center gap-2 text-sm font-bold">
                <input type="checkbox" name="hidden" defaultChecked={r.isHidden} className="size-5" />
                隱藏這則評價
              </label>
              <label className="flex flex-col gap-1 text-sm">
                隱藏原因（只有後台看得到）
                <input name="reason" defaultValue={r.hiddenReason ?? ''} maxLength={HIDE_REASON_MAX_LENGTH} className="min-h-11 rounded-xl border border-border bg-card px-3" />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                回覆顧客（會顯示在商品頁，留空就不回覆）
                <textarea name="reply" defaultValue={r.reply ?? ''} maxLength={REPLY_MAX_LENGTH} rows={2} className="rounded-xl border border-border bg-card px-3 py-2" />
              </label>
              <SubmitButton size="sm" pendingText="儲存中…" className="self-start">
                儲存
              </SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
