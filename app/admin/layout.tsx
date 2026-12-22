import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth/session';
import { viewerMayOpen, VIEWER_PREFIX } from '@/lib/staff/rules';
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
      <main className="flex min-w-0 flex-1 flex-col gap-5 p-5 md:p-8">{children}</main>
    </div>
  );
}
