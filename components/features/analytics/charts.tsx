import type { DailyPoint } from '@/types/analytics';

const money = (v: number) => `NT$ ${v.toLocaleString('en-US')}`;

/** Single-series daily revenue: area + 2px line; each day has a wide hover target with its tooltip. */
export function RevenueTrend({ data }: { data: DailyPoint[] }) {
  const W = 640;
  const H = 180;
  const pad = { l: 8, r: 8, t: 12, b: 22 };
  const max = Math.max(1, ...data.map((d) => d.revenue));
  const step = data.length > 1 ? (W - pad.l - pad.r) / (data.length - 1) : 0;
  const x = (i: number) => pad.l + i * step;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.revenue).toFixed(1)}`).join('');
  const area = `${line}L${x(data.length - 1).toFixed(1)},${H - pad.b}L${x(0).toFixed(1)},${H - pad.b}Z`;
  const ticks = data.filter((_, i) => i === 0 || i === data.length - 1 || i === Math.floor((data.length - 1) / 2));
  return (
    <figure className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label={`每日營收，最高 ${money(max)}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="currentColor" className="text-border" />
        <line x1={pad.l} x2={W - pad.r} y1={y(max)} y2={y(max)} stroke="currentColor" strokeDasharray="3 4" className="text-border" />
        <text x={W - pad.r} y={y(max) - 3} textAnchor="end" className="fill-muted text-[11px]">
          {money(max)}
        </text>
        <path d={area} className="fill-primary/15" />
        <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-primary" />
        {data.map((d, i) => (
          <g key={d.day} className="group">
            <rect x={x(i) - Math.max(step, 8) / 2} y={0} width={Math.max(step, 8)} height={H - pad.b} fill="transparent">
              <title>{`${d.day}　${money(d.revenue)}・${d.orders} 筆`}</title>
            </rect>
            <circle cx={x(i)} cy={y(d.revenue)} r={4} className="pointer-events-none fill-primary opacity-0 group-hover:opacity-100" />
          </g>
        ))}
        {ticks.map((d) => {
          const i = data.indexOf(d);
          return (
            <text key={d.day} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} className="fill-muted text-[11px]">
              {d.day.slice(5).replace('-', '/')}
            </text>
          );
        })}
      </svg>
    </figure>
  );
}

/** Horizontal bars, one colour, value labelled at the end (no legend for one series). */
export function BarList({ rows }: { rows: { label: string; value: number; display: string; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-muted">這段期間沒有資料。</p>;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-2 text-sm md:grid-cols-[minmax(0,10rem)_1fr_auto]" title={`${r.label}：${r.display}${r.note ? `（${r.note}）` : ''}`}>
          <span className="truncate">{r.label}</span>
          <span className="h-3 rounded-r bg-subtle">
            <span className="block h-3 rounded-r bg-primary" style={{ width: `${Math.max(2, Math.round((r.value / max) * 100))}%` }} />
          </span>
          <span className="tabular-nums text-muted">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'up' | 'down' }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-serif text-2xl text-primary tabular-nums">{value}</dd>
      {hint ? <dd className={tone === 'down' ? 'text-[13px] text-primary-hover' : tone === 'up' ? 'text-[13px] text-success' : 'text-[13px] text-muted'}>{hint}</dd> : null}
    </div>
  );
}
