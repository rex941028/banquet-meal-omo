import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { NEXT_STATUS } from '@/lib/data/repo';
import { filterAdminOrders } from '@/lib/orders/filter';
import { CHANNEL_LABEL, STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { formatDateTime, formatTWD } from '@/lib/utils';
import type { Channel, OrderStatus } from '@/types/domain';
import { advanceOrder } from '@/app/actions/admin';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/field';
import { SubmitButton } from '@/components/common/submit-button';

const STATUS_OPTIONS = Object.keys(STATUS_LABEL) as OrderStatus[];
const CHANNEL_OPTIONS = Object.keys(CHANNEL_LABEL) as Channel[];

type Search = { status?: string; channel?: string; q?: string };

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const status = STATUS_OPTIONS.includes(params.status as OrderStatus) ? (params.status as OrderStatus) : '';
  const channel = CHANNEL_OPTIONS.includes(params.channel as Channel) ? (params.channel as Channel) : '';
  const q = params.q ?? '';

  const allRows = await getRepo().listAllOrders();
  const rows = filterAdminOrders(allRows, { status, channel, q });
  const hasFilter = Boolean(status || channel || q.trim());
  const exportParams = new URLSearchParams();
  if (status) exportParams.set('status', status);
  if (channel) exportParams.set('channel', channel);
  if (q.trim()) exportParams.set('q', q.trim());
  const exportHref = exportParams.toString() ? `/api/admin/export/orders?${exportParams.toString()}` : '/api/admin/export/orders';

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">訂單</h1>
          <p className="text-sm text-muted">「來源」顯示訂單來自線上、喜宴 QR 或門市；點選訂單編號可查看明細、取消或退款。</p>
        </div>
        <a href={exportHref} download className={buttonClass('secondary', 'sm')}>
          {hasFilter ? '匯出篩選結果 CSV' : '匯出全部訂單 CSV'}
        </a>
      </div>

      <form key={`${status}|${channel}|${q}`} method="get" className="grid grid-cols-1 gap-3 rounded-[14px] border border-border bg-card p-4 sm:grid-cols-4 sm:items-end">
        <div>
          <Label htmlFor="filter-q">搜尋編號或會員</Label>
          <Input id="filter-q" name="q" defaultValue={q} placeholder="訂單編號或顧客姓名" />
        </div>
        <div>
          <Label htmlFor="filter-status">訂單狀態</Label>
          <Select id="filter-status" name="status" defaultValue={status}>
            <option value="">全部狀態</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="filter-channel">通路來源</Label>
          <Select id="filter-channel" name="channel" defaultValue={channel}>
            <option value="">全部通路</option>
            {CHANNEL_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={buttonClass('primary', 'md', 'flex-1')}>
            篩選
          </button>
          {hasFilter ? (
            <Link href="/admin/orders" className={buttonClass('secondary', 'md')}>
              重設
            </Link>
          ) : null}
        </div>
      </form>

      <p className="text-sm text-muted">
        顯示 {rows.length} 筆{hasFilter ? `（共 ${allRows.length} 筆）` : ''}
      </p>

      {rows.length === 0 ? <p className="text-muted">{hasFilter ? '沒有符合條件的訂單。' : '還沒有訂單。到前台下一筆試試。'}</p> : null}

      <div className="overflow-x-auto rounded-[14px] border border-border bg-card">
        <table className="w-full min-w-[860px] text-[15px]">
          <thead className="bg-[#fcfaf7] text-left text-[13px] text-muted">
            <tr>
              {['訂單編號', '時間', '會員', '來源', '取貨', '金額', '狀態', '操作'].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ order, customerName }) => {
              const next = NEXT_STATUS[order.status];
              return (
                <tr key={order.id} className="border-t border-border">
                  <td className="px-4 py-3 font-mono text-sm">
                    <Link href={`/admin/orders/${order.id}`} className="font-bold underline-offset-2 hover:underline">
                      {order.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm">{formatDateTime(order.createdAt)}</td>
                  <td className="px-4 py-3">{customerName}</td>
                  <td className="px-4 py-3">{CHANNEL_LABEL[order.channel]}</td>
                  <td className="px-4 py-3">{order.channel === 'store' ? '現場' : order.fulfillment === 'pickup' ? '自取' : '宅配'}</td>
                  <td className="px-4 py-3">{formatTWD(order.total)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      {next && order.fulfillment === 'delivery' ? (
                        <form action={advanceOrder}>
                          <input type="hidden" name="orderId" value={order.id} />
                          <input type="hidden" name="to" value={next} />
                          <SubmitButton variant="secondary" size="sm">
                            改為「{STATUS_LABEL[next]}」
                          </SubmitButton>
                        </form>
                      ) : null}
                      <Link href={`/admin/orders/${order.id}`} className="inline-flex min-h-9 items-center px-2 text-sm font-bold">
                        詳情
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
