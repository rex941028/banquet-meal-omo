import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/utils';
import { NOTIFICATION_TEXT, notificationPath } from '@/lib/notifications/delivery';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: '通知' };

/**
 * 4.1 (#44): every notification about the member's orders and points, with the
 * time, the reason and a link. Only the member's own notifications are read
 * (RLS on notifications). Pickup codes stay on the order page and in the wallet.
 */
export default async function NotificationsPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/notifications');
  const repo = getRepo();
  const [notes, orders] = await Promise.all([repo.listNotifications(member.id), repo.listMemberOrders(member.id)]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Breadcrumbs home={{ label: '會員中心', href: '/account' }} trail={[{ label: '通知' }]} />
      <h1 className="text-xl font-bold">通知</h1>
      {notes.length === 0 ? (
        <Card>
          <p>目前沒有通知。</p>
          <p className="text-sm text-muted">入帳確認、取貨提醒、點數到期和貨到通知都會通知你；連結 LINE 後也會收到 LINE 訊息。</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {notes.map((n) => {
            const number = orders.find((o) => o.id === n.orderId)?.number;
            return (
              <li key={n.id}>
                <Link href={notificationPath(n)} className="flex flex-col gap-0.5 rounded-3xl border border-border bg-card p-4 text-foreground hover:border-primary-line">
                  <span className="text-[15px]">{number ? `訂單 ${number}：${NOTIFICATION_TEXT[n.kind]}` : NOTIFICATION_TEXT[n.kind]}</span>
                  <span className="text-xs text-muted">{formatDateTime(n.createdAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
