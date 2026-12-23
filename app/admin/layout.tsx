import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth/session';
import { viewerMayOpen, VIEWER_PREFIX } from '@/lib/staff/rules';
import Link from 'next/link';
import { loadInbox } from '@/lib/inbox/load';
import { badgeText } from '@/lib/inbox/build';
import { TourLauncher } from '@/components/features/tour/tour-launcher';
import { BackOfficeNav } from '@/components/common/back-office-nav';

export const metadata: Metadata = { title: '後台' };

/** Administrators (US-8.2); report viewers only reach the reports (補充 US-14.4). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const member = await requireRole(['admin', 'viewer'], '/admin');
  if (member.role === 'viewer') {
    // middleware.ts passes the path, which a layout cannot read otherwise.
    const path = (await headers()).get('x-pathname') ?? '';
    if (!viewerMayOpen(path)) redirect(`/login?next=${encodeURIComponent(path || '/admin')}&denied=1`);
  }
  const viewer = member.role === 'viewer';
  // 補充 US-14.3: unread notifications for this admin (viewers get none).
  const badge = viewer ? null : badgeText((await loadInbox(member.id)).unread.length);
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="no-print border-b border-border bg-card p-3 md:w-60 md:shrink-0 md:border-r md:border-b-0 md:p-5">
        <BackOfficeNav
          title="喜宴好味・後台"
          items={viewer ? [{ href: VIEWER_PREFIX, label: '數據分析' }] : [
            { href: '/admin/analytics', label: '數據分析' },
            { href: '/admin/products', label: '商品' },
            { href: '/admin/inventory', label: '庫存與批號' },
            { href: '/admin/orders', label: '訂單與入帳' },
            { href: '/admin/chat', label: 'AI 客服紀錄' },
            // The rest stay desktop only so the swipeable phone row stays short.
            { href: '/admin/coupons', label: '優惠券', desktopOnly: true },
            { href: '/admin/tickets', label: '兌換券', desktopOnly: true },
            { href: '/admin/promotions', label: '滿額活動', desktopOnly: true },
            { href: '/admin/bundles', label: '組合與加購', desktopOnly: true },
            { href: '/admin/preorders', label: '年節預購', desktopOnly: true },
            { href: '/admin/notifications', label: 'LINE 通知', desktopOnly: true },
            { href: '/admin/trace', label: '產銷履歷', desktopOnly: true },
            { href: '/admin/gifts', label: '禮盒需求', desktopOnly: true },
            { href: '/admin/alerts', label: '庫存警示', desktopOnly: true },
            { href: '/admin/recalls', label: '批號召回', desktopOnly: true },
            { href: '/admin/reviews', label: '商品評價', desktopOnly: true },
            { href: '/admin/audit', label: '操作紀錄', desktopOnly: true },
            { href: '/admin/staff', label: '員工與權限', desktopOnly: true },
          ]}
        />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-5 p-5 md:p-8">
        {viewer ? null : (
          <div className="no-print -mb-2 flex justify-end gap-2">
            <TourLauncher />
            <Link
              href="/admin/inbox"
              aria-label={badge ? `通知，${badge} 則未讀` : '通知'}
              className="relative inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[15px] hover:bg-subtle"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              通知
              {badge ? (
                <span data-testid="inbox-badge" className="ml-1 min-w-6 rounded-full bg-primary px-1.5 text-center text-[13px] font-bold leading-6 text-white tabular-nums">
                  {badge}
                </span>
              ) : null}
            </Link>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
