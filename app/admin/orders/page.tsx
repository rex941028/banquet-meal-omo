import { getRepo } from '@/lib/data';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { confirmTransfer } from '@/app/actions/admin';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

const CONFIRM_RESULT: Record<string, { tone: 'success' | 'danger'; text: string }> = {
  ok: { tone: 'success', text: '已確認入帳，顧客會收到取貨 QR。' },
  already: { tone: 'success', text: '這筆訂單先前已確認入帳，沒有重複處理。' },
  AMOUNT_MISMATCH: { tone: 'danger', text: '入帳金額和訂單應付金額不同，請再核對一次銀行紀錄。' },
  NOT_PENDING: { tone: 'danger', text: '這筆訂單已不是待轉帳狀態（可能已逾期取消）。' },
  NOT_FOUND: { tone: 'danger', text: '找不到這筆訂單。' },
  invalid: { tone: 'danger', text: '請輸入整數的入帳金額。' },
};

/** Spec 11.5: transfers are checked against the bank by staff, then confirmed here. */
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ confirm?: string }> }) {
  const { confirm } = await searchParams;
  const result = confirm ? CONFIRM_RESULT[confirm] : undefined;
  const rows = await getRepo().listAllOrders();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">訂單</h1>
        <p className="text-sm text-muted">所有訂單都是會館門市自取、轉帳付款。核對銀行入帳後按「確認入帳」，系統才會發出取貨 QR。</p>
      </div>
      {result ? (
        <Notice tone={result.tone} title={result.tone === 'success' ? '完成' : '沒有確認'}>
          {result.text}
        </Notice>
      ) : null}
      {rows.length === 0 ? <p className="text-muted">還沒有訂單。到前台下一筆試試。</p> : null}
      <div className="overflow-x-auto rounded-[14px] border border-border bg-card">
        <table className="w-full min-w-[820px] text-[15px]">
          <thead className="bg-[#fcfaf7] text-left text-[13px] text-muted">
            <tr>
              {['訂單編號', '時間', '會員', '應付金額', '狀態', ''].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ order, customerName }) => (
              <tr key={order.id} className="border-t border-border">
                <td className="px-4 py-3 font-mono text-sm">{order.number}</td>
                <td className="px-4 py-3 text-sm">{formatDateTime(order.createdAt)}</td>
                <td className="px-4 py-3">{customerName}</td>
                <td className="px-4 py-3">{formatTWD(order.total)}</td>
                <td className="px-4 py-3">
                  <Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  {order.status === 'pending_payment' ? (
                    <form action={confirmTransfer} className="flex items-center justify-end gap-2">
                      <input type="hidden" name="orderId" value={order.id} />
                      <label className="sr-only" htmlFor={`amount-${order.id}`}>
                        {order.number} 入帳金額
                      </label>
                      <input
                        id={`amount-${order.id}`}
                        name="amount"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        defaultValue={order.total}
                        className="h-9 w-28 rounded-lg border border-input px-2 text-right"
                      />
                      <SubmitButton variant="secondary" size="sm">
                        確認入帳
                      </SubmitButton>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
