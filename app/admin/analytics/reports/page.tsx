import Link from 'next/link';
import { requireRole } from '@/lib/auth/session';
import { loadReport } from '@/lib/analytics/load';
import { parseRange, pct, rangeQuery, RANGE_ERROR, tpeDay } from '@/lib/analytics/metrics';
import { coPurchase, topPairs } from '@/lib/analytics/co-purchase';
import { geminiConfigured } from '@/lib/analytics/ai-summary';
import { BarList, RevenueTrend, Stat } from '@/components/features/analytics/charts';
import { RangeForm } from '@/components/features/analytics/range-form';
import { Notice } from '@/components/ui/notice';
import { AiSummaryPanel } from '@/components/features/analytics/ai-summary-panel';
import { Badge } from '@/components/ui/badge';
import type { CsvSection } from '@/lib/analytics/csv';

export const dynamic = 'force-dynamic';

const money = (v: number) => `NT$ ${v.toLocaleString('en-US')}`;

function Block({ id, title, csv, q, children }: { id: string; title: string; csv?: CsvSection; q: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-[17px] font-bold">
          {title}
        </h2>
        {csv ? (
          <a href={`/admin/analytics/export?section=${csv}&${q}`} className="flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline">
            下載 CSV
          </a>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** 補充 US-13.1: revenue by product and category for a date range, net of returns and refunds; plus customers, inventory and operations. */
export default async function AnalyticsReports({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(['admin', 'viewer'], '/admin/analytics/reports');
  const sp = await searchParams;
  const parsed = parseRange(sp);
  if (!parsed.range) {
    const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
    return (
      <>
        <RangeForm base="/admin/analytics/reports" preset={null} from={one(sp.from)} to={one(sp.to)} />
        <Notice tone="warning" title="日期區間有誤" role="alert">
          {RANGE_ERROR[parsed.error]}
        </Notice>
      </>
    );
  }
  const { src, report: r } = await loadReport(parsed.range);
  const q = rangeQuery(r);
  const days = r.days;
  const names = new Map(src.products.map((p) => [p.id, p.name]));
  const periodOrders = src.orders.filter((o) => tpeDay(o.createdAt) >= r.from);
  const pairs = topPairs(coPurchase(periodOrders), 5);
  const change = r.revenue.change;
  return (
    <>
      <RangeForm base="/admin/analytics/reports" preset={r.preset} from={r.from} to={r.to} />
      <p className="text-sm text-muted">
        {r.from}～{r.to}（{days} 天）・只計已確認入帳的訂單，已扣除退貨與退款
        <a href={`/admin/analytics/export?section=summary&${q}`} className="ml-3 font-bold text-primary underline-offset-4 hover:underline">
          下載總表 CSV
        </a>
      </p>

      {r.revenue.orders === 0 ? (
        <Notice tone="info" title="這段期間沒有銷售">
          沒有已確認入帳的訂單。可以換一段日期，或先到「訂單與入帳」確認轉帳。
        </Notice>
      ) : null}

      <AiSummaryPanel query={q} configured={geminiConfigured()} />

      <Block id="rev-h" title="① 營收" csv="daily" q={q}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="營收" value={money(r.revenue.total)} hint={change === null ? '前一期沒有資料' : `比前 ${days} 天 ${change >= 0 ? '+' : ''}${Math.round(change * 100)}%`} tone={change === null ? undefined : change >= 0 ? 'up' : 'down'} />
          <Stat label="確認入帳訂單" value={`${r.revenue.orders} 筆`} />
          <Stat label="客單價" value={money(r.revenue.aov)} />
          <Stat label="下單數（含未付款）" value={`${r.ops.placed} 筆`} />
        </dl>
        <RevenueTrend data={r.revenue.daily} />
        <p className="text-[13px] text-muted">
          商品金額 {money(r.revenue.itemsValue)} − 活動折扣 {money(r.revenue.promotionDeducted)} − 加購折扣 {money(r.revenue.addonDeducted)} − 優惠券折抵 {money(r.revenue.couponDeducted)} − 點數折抵 {money(r.revenue.pointsDeducted)} ＝ 實收 {money(r.revenue.total)}。滑過圖表看每日金額。
        </p>
      </Block>

      <div className="grid gap-5 md:grid-cols-2">
        <Block id="top-h" title="② 熱銷商品前 10 名" csv="products" q={q}>
          <BarList rows={r.top.map((t, i) => ({ label: `${i + 1}. ${t.name}`, value: t.revenue, display: `${t.qty} 份・${money(t.revenue)}` }))} />
        </Block>
        <div className="flex flex-col gap-5">
          <Block id="cat-h" title="分類營收占比" csv="categories" q={q}>
            <BarList rows={r.categories.map((c) => ({ label: c.category, value: c.revenue, display: pct(c.share), note: money(c.revenue) }))} />
          </Block>
          <Block id="pair-h" title="最常一起買的組合" q={q}>
            {pairs.length ? (
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-[15px]">
                {pairs.map((p) => (
                  <li key={`${p.a}-${p.b}`}>
                    {names.get(p.a) ?? p.a} ＋ {names.get(p.b) ?? p.b} <span className="text-muted">・{p.count} 筆訂單</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">還沒有一張訂單同時買兩道菜。</p>
            )}
            <p className="text-[13px] text-muted">同一套計算也用在商品頁的「你可能也喜歡」。</p>
          </Block>
        </div>
      </div>

      <Block id="tbl-h" title="依商品與分類彙總" csv="products" q={q}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[15px]">
            <caption className="sr-only">依商品彙總的份數、訂單數與營收</caption>
            <thead className="text-left text-[13px] text-muted">
              <tr>
                {['商品', '分類', '份數', '訂單數', '營收'].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.products.map((p) => (
                <tr key={p.productId} className="border-t border-border">
                  <td className="px-3 py-2">{p.name}</td>
                  <td className="px-3 py-2">{p.category}</td>
                  <td className="px-3 py-2 tabular-nums">{p.qty}</td>
                  <td className="px-3 py-2 tabular-nums">{p.orders}</td>
                  <td className="px-3 py-2 tabular-nums">{money(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {r.categories.map((c) => (
                <tr key={c.category} className="border-t border-border bg-subtle/60 text-sm">
                  <th scope="row" className="px-3 py-2 text-left font-medium" colSpan={2}>
                    分類小計・{c.category}
                  </th>
                  <td className="px-3 py-2 tabular-nums">{c.qty}</td>
                  <td className="px-3 py-2 tabular-nums">{c.orders}</td>
                  <td className="px-3 py-2 tabular-nums">{money(c.revenue)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-border font-bold">
                <th scope="row" className="px-3 py-2 text-left" colSpan={2}>
                  合計
                </th>
                <td className="px-3 py-2 tabular-nums">{r.products.reduce((s, p) => s + p.qty, 0)}</td>
                <td className="px-3 py-2 tabular-nums">{r.revenue.orders}</td>
                <td className="px-3 py-2 tabular-nums">{money(r.revenue.itemsValue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-[13px] text-muted">訂單數是含有這項商品的訂單；一張訂單可能出現在多個分類，所以分類訂單數加總可能大於合計。</p>
      </Block>

      <Block id="cus-h" title="③ 會員" q={q}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="有消費的會員" value={`${r.customers.active} 位`} />
          <Stat label="新客" value={`${r.customers.newCustomers} 位`} hint="第一次付款落在這段期間" />
          <Stat label="回購客" value={`${r.customers.returning} 位`} />
          <Stat label="回購率" value={pct(r.customers.repeatRate)} hint="期間內付款 2 次以上" />
        </dl>
        <p className="text-[13px] text-muted">另有 {r.customers.guestOrders} 筆訂單未連結會員。</p>
      </Block>

      <Block id="inv-h" title="④ 庫存" csv="inventory" q={q}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="現有庫存（全部地點）" value={`${r.inventory.onHand} 份`} />
          <Stat label="可賣天數" value={r.inventory.coverDays === null ? '—' : `${r.inventory.coverDays} 天`} hint="庫存 ÷ 平均每日售出" />
          <Stat label="30 天內到期批號" value={`${r.inventory.expiring.length} 個`} />
          <Stat label="滯銷商品" value={`${r.inventory.slow.length} 項`} />
        </dl>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 font-bold">即期批號</h3>
            {r.inventory.expiring.length ? (
              <ul className="flex flex-col gap-1 text-sm">
                {r.inventory.expiring.slice(0, 8).map((l) => (
                  <li key={l.lotId} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {l.productName} <span className="font-mono text-muted">{l.lotNo}</span>
                    </span>
                    <Badge tone={l.daysLeft <= 7 ? 'danger' : 'warning'}>{l.daysLeft < 0 ? '已過期' : `剩 ${l.daysLeft} 天`}・{l.qty} 份</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">30 天內沒有到期的批號。</p>
            )}
          </div>
          <div>
            <h3 className="mb-2 font-bold">滯銷（有庫存、幾乎沒賣）</h3>
            {r.inventory.slow.length ? (
              <ul className="flex flex-col gap-1 text-sm">
                {r.inventory.slow.map((s) => (
                  <li key={s.productId} className="flex justify-between gap-2">
                    <span className="truncate">{s.name}</span>
                    <span className="text-muted tabular-nums">
                      庫存 {s.onHand}・售出 {s.soldQty}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">沒有滯銷商品。</p>
            )}
          </div>
        </div>
        <Link href="/admin/inventory" className="text-sm font-bold text-primary underline-offset-4 hover:underline">
          到庫存與批號調整 ›
        </Link>
      </Block>

      <Block id="ops-h" title="⑤ 營運" q={q}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="準時取貨率" value={pct(r.ops.pickupRate)} />
          <Stat label="逾期未取率" value={pct(r.ops.overdueRate)} />
          <Stat label="退貨率" value={pct(r.ops.returnRate)} />
          <Stat label="未轉帳取消率" value={pct(r.ops.cancelRate)} />
          <Stat label="點數發放" value={`${r.ops.pointsIssued} 點`} />
          <Stat label="點數折抵" value={`${r.ops.pointsRedeemed} 點`} hint="1 點折 NT$ 1" />
          <Stat label="點數到期" value={`${r.ops.pointsExpired} 點`} />
          <Stat label="未完成退款" value={`${r.ops.refundsOpen} 筆`} hint={money(r.ops.refundsOpenAmount)} tone={r.ops.refundsOpen ? 'down' : undefined} />
        </dl>
      </Block>
    </>
  );
}
