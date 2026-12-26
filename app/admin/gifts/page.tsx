import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime, formatTWD } from '@/lib/utils';
import { GIFT_STATUS_LABEL } from '@/lib/gifts/rules';
import { setGiftRequestStatus } from '@/app/actions/gifts';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/common/submit-button';

const TONE = { pending: 'warning', confirmed: 'success', declined: 'neutral' } as const;

/** US-07.3: gift box requests waiting for the venue, confirmed by phone. */
export default async function AdminGiftsPage() {
  await requireRole(['admin'], '/admin/gifts');
  const requests = await getRepo().listGiftRequests();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">禮盒訂購需求</h1>
        <p className="text-sm text-muted">新人送出後由會館打電話確認數量和日期；確認後再請對方轉帳。</p>
      </div>
      {requests.length === 0 ? <p className="text-sm text-muted">目前沒有需求。</p> : null}
      <ul className="flex flex-col gap-2">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="flex flex-wrap items-center gap-2">
                <Badge tone={TONE[r.status]}>{GIFT_STATUS_LABEL[r.status]}</Badge>
                <strong>{r.number}</strong>
                <span>{r.productName}</span>
              </p>
              <p className="text-sm">
                {r.qty} 盒・{formatTWD(r.subtotal)}・交貨 {formatDate(r.wantedOn)}
              </p>
              <p className="text-sm">
                {r.contactName} {r.contactPhone}
                {r.note ? `・${r.note}` : ''}
              </p>
              <p className="text-[13px] text-muted">送出 {formatDateTime(r.createdAt)}</p>
            </div>
            {r.status === 'pending' ? (
              <div className="flex gap-2">
                <form action={setGiftRequestStatus}>
                  <input type="hidden" name="number" value={r.number} />
                  <input type="hidden" name="status" value="confirmed" />
                  <SubmitButton size="sm">確認承接</SubmitButton>
                </form>
                <form action={setGiftRequestStatus}>
                  <input type="hidden" name="number" value={r.number} />
                  <input type="hidden" name="status" value="declined" />
                  <SubmitButton size="sm" variant="secondary">
                    無法承接
                  </SubmitButton>
                </form>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
