import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { computeOmoAnalytics } from '@/lib/orders/analytics';
import { CHANNEL_LABEL } from '@/lib/orders/status';
import { isEventActive } from '@/lib/events/rules';
import { formatDate, formatTWD } from '@/lib/utils';
import { RevenueTrendChart } from '@/components/features/admin/revenue-trend-chart';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';

export default async function AdminDashboardPage() {
  const repo = getRepo();
  const [orders, eventStats, lots] = await Promise.all([
    repo.listAllOrders({ limit: 500 }),
    repo.listEventStats(),
    repo.listLots(),
  ]);

  const stats = computeOmoAnalytics(orders, lots);
  const maxDishRevenue = stats.topDishes[0]?.revenue ?? 0;
  const stockAlerts = stats.expiredLots + stats.expiringSoonLots + stats.lowStockLots;
  const pointsUsageShare = stats.totalOrders > 0 ? Math.round((stats.pointsRedeemedOrders * 100) / stats.totalOrders) : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">OMO 營運總覽</h1>
          <p className="text-sm text-muted">整合線上商店、喜宴 QR 與門市 POS 有效成交數據（已排除待付款、已取消與已退款訂單）。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/admin/export/orders" download className={buttonClass('secondary', 'sm')}>
            匯出訂單 CSV
          </a>
          <a href="/api/admin/export/inventory" download className={buttonClass('secondary', 'sm')}>
            匯出庫存 CSV
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="gap-1">
          <span className="text-sm text-muted">有效總營收</span>
          <strong className="text-2xl font-bold">{formatTWD(stats.totalRevenue)}</strong>
          <span className="text-[13px] text-muted">
            {stats.totalOrders} 筆有效成交・客單價 {formatTWD(stats.averageOrderValue)}
          </span>
        </Card>
        <Card className="gap-1">
          <span className="text-sm text-muted">喜宴 QR 帶動營收</span>
          <strong className="text-2xl font-bold text-primary-hover">{formatTWD(stats.qrRevenue)}</strong>
          <span className="text-[13px] text-muted">
            {stats.qrOrders} 筆・占總營收 {stats.qrRevenueShare}%
          </span>
        </Card>
        <Card className="gap-1">
          <span className="text-sm text-muted">OMO 跨通路與點數</span>
          <strong className="text-2xl font-bold">{stats.crossChannelMembers} 位跨通路會員</strong>
          <span className="text-[13px] text-muted">
            點數折抵 {stats.pointsRedeemedOrders} 筆（占 {pointsUsageShare}%）
          </span>
        </Card>
        <Card className="gap-1">
          <span className="text-sm text-muted">庫存與效期警示</span>
          <strong className="text-2xl font-bold">{stockAlerts} 項</strong>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {stats.expiredLots > 0 ? <Badge tone="danger">已過期 {stats.expiredLots}</Badge> : null}
            {stats.expiringSoonLots > 0 ? <Badge tone="warning">即期 {stats.expiringSoonLots}</Badge> : null}
            {stats.lowStockLots > 0 ? <Badge tone="warning">低庫存 {stats.lowStockLots}</Badge> : null}
            {stockAlerts === 0 ? <span className="text-success">目前全部正常</span> : null}
          </div>
          <Link href="/admin/inventory" className="mt-1 text-[13px] font-bold">
            前往庫存與批號 ›
          </Link>
        </Card>
      </div>

      <RevenueTrendChart points={stats.dailyTrend} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="gap-4">
          <div className="flex items-baseline justify-between">
            <CardTitle>三通路營收對比</CardTitle>
            <Link href="/admin/orders" className="text-xs font-bold">
              查看全部訂單 ›
            </Link>
          </div>
          <div className="flex flex-col gap-3">
            {stats.channels.map((ch) => (
              <div key={ch.channel} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-bold">
                    {CHANNEL_LABEL[ch.channel]}
                    <span className="ml-2 font-normal text-muted">{ch.orders} 筆</span>
                  </span>
                  <span>
                    <strong>{formatTWD(ch.revenue)}</strong>
                    <span className="ml-2 text-xs text-muted">{ch.sharePercent}%</span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-subtle">
                  <div
                    className={ch.channel === 'qr' ? 'h-full rounded-full bg-primary' : ch.channel === 'store' ? 'h-full rounded-full bg-accent' : 'h-full rounded-full bg-foreground/70'}
                    style={{ width: `${ch.sharePercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="gap-4">
          <div className="flex items-baseline justify-between">
            <CardTitle>熱銷菜色排行（Top 5）</CardTitle>
            <Link href="/admin/products" className="text-xs font-bold">
              管理商品 ›
            </Link>
          </div>
          {stats.topDishes.length === 0 ? (
            <p className="text-sm text-muted">尚無有效成交紀錄，到前台或門市 POS 結帳一筆即可看到排行。</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {stats.topDishes.map((dish, idx) => {
                const width = maxDishRevenue > 0 ? Math.round((dish.revenue * 100) / maxDishRevenue) : 0;
                return (
                  <li key={dish.productId} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-bold">
                        {idx + 1}. {dish.name}
                        <span className="ml-2 font-normal text-muted">售出 {dish.qtySold} 份</span>
                      </span>
                      <strong>{formatTWD(dish.revenue)}</strong>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                      <div className="h-full rounded-full bg-primary/85" style={{ width: `${width}%` }} />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      </div>

      <Card className="gap-3">
        <div className="flex items-baseline justify-between">
          <CardTitle>近期喜宴場次成效</CardTitle>
          <Link href="/admin/events" className="text-sm font-bold">
            管理全部場次 ›
          </Link>
        </div>
        {eventStats.length === 0 ? (
          <p className="text-sm text-muted">目前尚無喜宴場次。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead className="border-b border-border text-left text-xs text-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">新人</th>
                  <th className="py-2 pr-4 font-medium">宴席日期</th>
                  <th className="py-2 pr-4 font-medium">優惠狀態</th>
                  <th className="py-2 pr-4 font-medium">帶動訂單</th>
                  <th className="py-2 pr-4 font-medium">帶動營收</th>
                  <th className="py-2 text-right font-medium" />
                </tr>
              </thead>
              <tbody>
                {eventStats.slice(0, 5).map(({ event, orders: count, revenue }) => (
                  <tr key={event.id} className="border-b border-border/60 last:border-b-0">
                    <td className="py-2.5 pr-4 font-bold">{event.coupleName}</td>
                    <td className="py-2.5 pr-4">{formatDate(`${event.eventDate}T12:00:00+08:00`)}</td>
                    <td className="py-2.5 pr-4">
                      {isEventActive(event) ? <Badge tone="success">進行中</Badge> : <Badge tone="neutral">已結束</Badge>}
                    </td>
                    <td className="py-2.5 pr-4">{count} 筆</td>
                    <td className="py-2.5 pr-4 font-bold">{formatTWD(revenue)}</td>
                    <td className="py-2.5 text-right">
                      <Link href={`/admin/events/${event.id}/card`} className="font-bold">
                        桌卡 QR
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
