import type { DailyTrendPoint } from '@/lib/orders/analytics';
import { formatTWD } from '@/lib/utils';
import { Card, CardTitle } from '@/components/ui/card';

export function RevenueTrendChart({ points }: { points: readonly DailyTrendPoint[] }) {
  const maxVal = Math.max(1000, ...points.map((p) => p.totalRevenue));
  // Round ceiling up to a clean 500 TWD step so Y-axis ticks are tidy.
  const yMax = Math.ceil(maxVal / 500) * 500;
  const chartHeight = 160;
  const chartWidth = 680;
  const padLeft = 56;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 28;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const step = points.length > 0 ? plotW / points.length : plotW;
  const barW = Math.max(12, Math.min(28, step * 0.58));

  const ticks = [0, Math.round(yMax / 2), yMax];

  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <CardTitle>近 14 日三通路營收趨勢</CardTitle>
          <p className="mt-0.5 text-xs text-muted">依台北時間每日有效成交實付金額堆疊（滑鼠移至長條可看當日明細）</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-xs bg-primary" />
            喜宴 QR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-xs bg-accent" />
            門市 POS
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-xs bg-foreground/75" />
            線上商店
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-label="近 14 日三通路營收趨勢圖"
          className="h-44 w-full min-w-[540px]"
        >
          {ticks.map((t) => {
            const y = padTop + plotH - (t / yMax) * plotH;
            return (
              <g key={t}>
                <line x1={padLeft} y1={y} x2={chartWidth - padRight} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
                <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--muted)">
                  {t === 0 ? '0' : `$${t.toLocaleString('en-US')}`}
                </text>
              </g>
            );
          })}

          {points.map((p, idx) => {
            const cx = padLeft + idx * step + step / 2;
            const x = cx - barW / 2;
            const hOnline = (p.onlineRevenue / yMax) * plotH;
            const hStore = (p.storeRevenue / yMax) * plotH;
            const hQr = (p.qrRevenue / yMax) * plotH;

            const yOnline = padTop + plotH - hOnline;
            const yStore = yOnline - hStore;
            const yQr = yStore - hQr;

            const tooltip = `${p.date}（${p.orderCount} 筆）\n總計 ${formatTWD(p.totalRevenue)}\n喜宴 QR：${formatTWD(p.qrRevenue)}｜門市 POS：${formatTWD(p.storeRevenue)}｜線上：${formatTWD(p.onlineRevenue)}`;

            return (
              <g key={p.date}>
                <title>{tooltip}</title>
                {p.totalRevenue === 0 ? (
                  <rect x={x} y={padTop + plotH - 2} width={barW} height={2} rx={1} fill="var(--subtle)" />
                ) : (
                  <>
                    {hOnline > 0 ? (
                      <rect x={x} y={yOnline} width={barW} height={hOnline} fill="var(--foreground)" fillOpacity={0.75} />
                    ) : null}
                    {hStore > 0 ? <rect x={x} y={yStore} width={barW} height={hStore} fill="var(--accent)" /> : null}
                    {hQr > 0 ? <rect x={x} y={yQr} width={barW} height={hQr} rx={2} fill="var(--primary)" /> : null}
                  </>
                )}
                {idx % 2 === 0 || idx === points.length - 1 ? (
                  <text x={cx} y={chartHeight - 8} textAnchor="middle" fontSize="10" fill="var(--muted)">
                    {p.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}
