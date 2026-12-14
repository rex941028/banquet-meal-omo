import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { lotExpiryStatus } from '@/lib/inventory/expiry';
import { formatDate, formatDateTime } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { AdjustStockForm } from '@/components/features/admin/adjust-stock-form';
import { CreateLotForm } from '@/components/features/admin/create-lot-form';

function defaultFutureDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export default async function InventoryPage() {
  const repo = getRepo();
  const [lots, log, products, locations] = await Promise.all([
    repo.listLots(),
    repo.listAdjustments(),
    repo.listProducts({ includeInactive: true }),
    repo.listLocations(),
  ]);
  const now = new Date();

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">庫存與批號</h1>
          <p className="text-sm text-muted">同一商品依地點與批號分開記錄；出貨依「先到期先出」。訂單保留中的數量不能被調整掉。</p>
        </div>
        <a href="/api/admin/export/inventory" download className={buttonClass('secondary', 'sm')}>
          匯出庫存 CSV
        </a>
      </div>
      <CreateLotForm
        products={products.map((p) => ({ id: p.id, name: p.name }))}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
        defaultExpiresOn={defaultFutureDate(180)}
        defaultInspectedOn={defaultFutureDate(0)}
      />
      <div className="overflow-x-auto rounded-[14px] border border-border bg-card">
        <table className="w-full min-w-[840px] text-[15px]">
          <thead className="bg-[#fcfaf7] text-left text-[13px] text-muted">
            <tr>
              {['商品', '地點', '批號', '產銷履歷', '有效期限', '數量', ''].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lots.map((l) => {
              const expiry = lotExpiryStatus(l.expiresOn, now);
              return (
                <tr key={l.id} className="border-t border-border align-top">
                  <td className="px-4 py-3">{l.productName}</td>
                  <td className="px-4 py-3">{l.locationName}</td>
                  <td className="px-4 py-3 font-mono text-sm">
                    <div>{l.lotNo}</div>
                    <Link href={`/trace/${encodeURIComponent(l.lotNo)}`} className="text-xs text-primary hover:underline">
                      包裝 QR
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    <div>{l.origin || '台灣在地嚴選'}</div>
                    <div>{l.supplier || '喜宴好味中央廚房嚴選供應鏈'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span>{formatDate(`${l.expiresOn}T12:00:00+08:00`)}</span>
                    {expiry.status === 'expired' ? (
                      <Badge tone="danger" className="ml-2">
                        已過期（不列入可售）
                      </Badge>
                    ) : expiry.status === 'expiring_soon' ? (
                      <Badge tone="warning" className="ml-2">
                        {expiry.daysLeft === 0 ? '今日到期' : `即將到期（剩 ${expiry.daysLeft} 天）`}
                      </Badge>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <strong>{l.qty}</strong>
                    {l.qty <= 2 ? <Badge tone="danger" className="ml-2">低庫存</Badge> : null}
                  </td>
                  <td className="px-4 py-3">
                    <AdjustStockForm lotId={l.id} label={`${l.productName} ${l.lotNo}`} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {log.length ? (
        <section className="flex flex-col gap-2 rounded-[14px] border border-border bg-card p-4">
          <h2 className="font-bold">異動紀錄</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {log.map((a) => {
              const lot = lots.find((l) => l.id === a.lotId);
              return (
                <li key={a.id}>
                  {formatDateTime(a.createdAt)}・{lot ? `${lot.productName}（${lot.lotNo}）` : a.lotId} {a.delta > 0 ? '+' : ''}
                  {a.delta}・原因：{a.reason}・{a.actor}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
