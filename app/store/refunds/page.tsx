import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime, formatTWD } from '@/lib/utils';
import { isRefundLate, REFUND_DAYS } from '@/lib/refunds/rules';
import { markRefundPaid } from '@/app/actions/store';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

type Search = { result?: string };

const RESULT_TEXT: Record<string, { tone: 'success' | 'danger'; text: string }> = {
  ok: { tone: 'success', text: '已標記為退款完成。' },
  already: { tone: 'success', text: '這筆先前已標記退款，沒有重複處理。' },
  NOT_FOUND: { tone: 'danger', text: '找不到這筆退款。' },
};

const SOURCE_LABEL = { return: '退貨', overdue: '逾期未取（常溫品）' } as const;

/** CPA art. 19-2: money goes back within 15 days of a return or an overdue order. */
export default async function StoreRefundsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireRole(['staff', 'admin'], '/store/refunds');
  const { result } = await searchParams;
  const refunds = await getRepo().listRefunds();
  const open = refunds.filter((r) => r.refundedAt === null);
  const done = refunds.filter((r) => r.refundedAt !== null).slice(-10).reverse();
  const now = new Date();
  const notice = result ? RESULT_TEXT[result] : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold">待退款</h1>
        <p className="text-sm text-muted">
          退貨與逾期未取的常溫品，要在 {REFUND_DAYS} 天內退款到顧客的轉帳帳戶（消保法第 19 條之 2）。退款匯出後按「已退款」。冷凍品逾期不退款。
        </p>
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {open.length === 0 ? (
        <Notice tone="success">目前沒有待退款。</Notice>
      ) : (
        <ul className="flex flex-col gap-3">
          {open.map((r) => {
            const late = isRefundLate(r, now);
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-card p-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-bold">
                    {r.orderNumber}・{formatTWD(r.amount)}
                  </p>
                  <p className="text-sm text-muted">
                    {SOURCE_LABEL[r.source]}・{formatDate(r.dueAt)} 前要退款
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {late ? <Badge tone="danger">已超過期限</Badge> : null}
                  <form action={markRefundPaid}>
                    <input type="hidden" name="refundId" value={r.id} />
                    <SubmitButton>已退款</SubmitButton>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {done.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-bold">最近完成</h2>
          <ul className="flex flex-col gap-1 text-sm text-muted">
            {done.map((r) => (
              <li key={r.id}>
                {r.orderNumber}・{formatTWD(r.amount)}・{formatDateTime(r.refundedAt!)}・{r.refundedBy}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
