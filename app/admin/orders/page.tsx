import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { confirmTransfer } from '@/app/actions/admin';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';
import { Input, Label, Select } from '@/components/ui/field';
import { buttonClass } from '@/components/ui/button';
import { filterOrders, filtersQuery, hasFilters, parseOrderFilters } from '@/lib/orders/admin-filter';

const CONFIRM_RESULT: Record<string, { tone: 'success' | 'danger'; text: string }> = {
  ok: { tone: 'success', text: '已確認入帳，顧客會收到取貨 QR。' },
  already: { tone: 'success', text: '這筆訂單先前已確認入帳，沒有重複處理。' },
  AMOUNT_MISMATCH: { tone: 'danger', text: '入帳金額和訂單應付金額不同，請再核對一次銀行紀錄。' },
  NOT_PENDING: { tone: 'danger', text: '這筆訂單已不是待轉帳狀態（可能已逾期取消）。' },
  NOT_FOUND: { tone: 'danger', text: '找不到這筆訂單。' },
  invalid: { tone: 'danger', text: '請輸入整數的入帳金額。' },
};

/** Spec 11.5: transfers are checked against the bank by staff, then confirmed here. */
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(['admin'], '/admin/orders');
  const params = await searchParams;
  const confirm = typeof params.confirm === 'string' ? params.confirm : undefined;
  const result = confirm ? CONFIRM_RESULT[confirm] : undefined;
  const filters = parseOrderFilters(params);
  const all = await getRepo().listAllOrders();
  const rows = filterOrders(all, filters);
  const filtered = hasFilters(filters);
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
      <form method="get" role="search" aria-label="篩選訂單" className="no-print grid gap-3 rounded-3xl border border-border bg-card p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
        <div>
          <Label htmlFor="f-q">搜尋</Label>
          <Input id="f-q" name="q" type="search" defaultValue={filters.q} placeholder="訂單編號、會員、商品" className="h-11" />
        </div>
        <div>
          <Label htmlFor="f-status">狀態</Label>
          <Select id="f-status" name="status" defaultValue={filters.status} className="h-11">
            <option value="">全部狀態</option>
            {Object.entries(STATUS_LABEL).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="f-from">下單日期（起）</Label>
          <Input id="f-from" name="from" type="date" defaultValue={filters.from} className="h-11" />
        </div>
        <div>
          <Label htmlFor="f-to">下單日期（迄）</Label>
          <Input id="f-to" name="to" type="date" defaultValue={filters.to} className="h-11" />
        </div>
        <div className="flex gap-2">
          <button type="submit" className={buttonClass('primary', 'md', 'h-11')}>
            篩選
          </button>
          {filtered ? (
            <a href="/admin/orders" className={buttonClass('secondary', 'md', 'h-11')}>
              清除
            </a>
          ) : null}
        </div>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {filtered ? `符合條件 ${rows.length} 筆／共 ${all.length} 筆` : `共 ${all.length} 筆`}
        </p>
        {rows.length ? (
          <a href={`/admin/orders/export${filtersQuery(filters)}`} className={buttonClass('secondary', 'sm')} download>
            匯出 CSV（{rows.length} 筆）
          </a>
        ) : null}
      </div>
      {all.length === 0 ? <p className="text-muted">還沒有訂單。到前台下一筆試試。</p> : null}
      {all.length > 0 && rows.length === 0 ? <p className="text-muted">沒有符合條件的訂單，請放寬篩選條件。</p> : null}
      {/* relative: the sr-only amount labels are absolutely positioned; without a containing block here they escape the scroll box and widen the phone page (US-14.3 moved the table below the 1st screen, so E2E clicks missed). */}
      <div className="relative overflow-x-auto rounded-3xl border border-border bg-card">
        <table className="w-full min-w-[820px] text-[15px]">
          <thead className="bg-subtle text-left text-[13px] text-muted">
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
                    <form action={confirmTransfer} data-tour="confirm-transfer" className="flex items-center justify-end gap-2">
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
