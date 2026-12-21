'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export const ANALYTICS_TABS = [
  { href: '/admin/analytics', label: '今日總覽' },
  { href: '/admin/analytics/reports', label: '銷售報表' },
  { href: '/admin/analytics/kpi', label: '經營指標' },
  { href: '/admin/analytics/simulate', label: '營運模擬' },
  { href: '/admin/analytics/system', label: '系統狀態' },
];

/** Sub-navigation inside 數據分析; scrolls sideways on a phone instead of wrapping. */
export function AnalyticsTabs() {
  const path = usePathname();
  return (
    <nav aria-label="數據分析分頁" className="no-print -mx-1 overflow-x-auto">
      <ul className="flex w-max gap-1 px-1">
        {ANALYTICS_TABS.map((t) => {
          const active = t.href === '/admin/analytics' ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={cn('flex min-h-11 items-center rounded-full border px-4 text-[15px] whitespace-nowrap', active ? 'border-primary bg-primary-soft font-bold text-primary-hover' : 'border-border bg-card hover:bg-subtle')}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** 7 / 30 / 90-day switch kept in the URL so a refresh or shared link keeps it. */
export function PeriodSwitch({ days, base }: { days: number; base: string }) {
  return (
    <div role="group" aria-label="統計期間" className="flex gap-1">
      {[7, 30, 90].map((d) => (
        <Link
          key={d}
          href={`${base}?days=${d}`}
          aria-current={d === days ? 'true' : undefined}
          className={cn('flex min-h-11 items-center rounded-full px-4 text-[15px]', d === days ? 'bg-primary font-bold text-white' : 'bg-subtle hover:bg-border')}
        >
          近 {d} 天
        </Link>
      ))}
    </div>
  );
}
