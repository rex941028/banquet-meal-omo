import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime, formatTWD, maskPhone } from '@/lib/utils';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { signOut } from '@/app/actions/auth';
import { markAllNotificationsReadAction, markNotificationReadAction } from '@/app/actions/account';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { SubmitButton } from '@/components/common/submit-button';
import { ProfileNameForm } from '@/components/features/account/profile-name-form';

export const metadata: Metadata = { title: '會員中心' };

const NOTE: Record<string, string> = {
  order_paid: '付款成功，訂單成立',
  ready_for_pickup: '已可到門市取貨',
  shipped: '商品已出貨',
  voucher_issued: '轉帳已確認，取貨憑證已發放至我的票夾',
  order_cancelled: '轉帳訂單已取消，保留庫存已釋放',
};

export default async function AccountPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account');
  const repo = getRepo();
  const [orders, notes] = await Promise.all([repo.listMemberOrders(member.id), repo.listNotifications(member.id)]);
  const visible = orders;
  const recentNotes = notes.slice(0, 10);
  const unreadCount = notes.filter((n) => !n.readAt).length;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted">
              {member.displayName ? `${member.displayName}・` : ''}
              {maskPhone(member.phone)}
            </p>
            <p className="text-3xl font-bold">
              {member.points} <span className="text-base">點</span>
            </p>
            <p className="text-[13px] text-muted">1 點折 NT$1・線上與門市通用</p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <Link href="/account/wallet" className="shrink-0 rounded-lg bg-primary-soft px-3 py-1.5 text-sm font-bold text-primary-hover">
              我的票夾（QR）
            </Link>
            <Link href="/account/points" className="shrink-0 text-sm font-bold">
              點數紀錄
            </Link>
          </div>
        </div>
        <ProfileNameForm currentName={member.displayName} />
      </Card>

      {recentNotes.length ? (
        <section aria-labelledby="notes" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="notes" className="flex items-center gap-2 text-[17px] font-bold">
              最新通知
              {unreadCount > 0 ? <Badge tone="danger">{unreadCount} 則未讀</Badge> : <Badge tone="neutral">全部已讀</Badge>}
            </h2>
            {unreadCount > 0 ? (
              <form action={markAllNotificationsReadAction}>
                <SubmitButton variant="ghost" size="sm" pendingText="更新中…">
                  全部標記已讀
                </SubmitButton>
              </form>
            ) : null}
          </div>
          <ul className="flex flex-col gap-1.5">
            {recentNotes.map((n) => {
              const o = orders.find((x) => x.id === n.orderId);
              const unread = !n.readAt;
              return (
                <li
                  key={n.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-[15px] ${
                    unread ? 'border-primary-line bg-primary-soft/40' : 'border-border bg-card opacity-80'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {unread ? <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="未讀" /> : null}
                      {o ? (
                        <Link href={n.linkPath ?? `/account/orders/${o.id}`} className={unread ? 'font-bold' : ''}>
                          {`${o.number}：${n.message || NOTE[n.kind] || '訂單通知'}`}
                        </Link>
                      ) : (
                        <span className={unread ? 'font-bold' : ''}>{n.message || NOTE[n.kind] || '訂單通知'}</span>
                      )}
                    </div>
                    <span className="block text-xs text-muted">{formatDateTime(n.createdAt)}</span>
                  </div>
                  {unread ? (
                    <form action={markNotificationReadAction}>
                      <input type="hidden" name="notificationId" value={n.id} />
                      <SubmitButton variant="secondary" size="sm" pendingText="…">
                        標記已讀
                      </SubmitButton>
                    </form>
                  ) : (
                    <span className="text-xs text-muted">已讀</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="orders" className="flex flex-col gap-2">
        <h2 id="orders" className="text-[17px] font-bold">
          我的訂單
        </h2>
        {visible.length === 0 ? <p className="text-sm text-muted">還沒有訂單。</p> : null}
        <ul className="flex flex-col gap-2">
          {visible.map((o) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.id}`} className="flex flex-col gap-1 rounded-[14px] border border-border bg-card p-4 text-foreground hover:border-primary-line">
                <span className="flex items-center justify-between gap-2">
                  <strong>{o.number}</strong>
                  <Badge tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                </span>
                <span className="flex justify-between text-sm text-muted">
                  <span className="truncate">{o.items.map((i) => i.name).join('、')}</span>
                  <span>{formatTWD(o.total)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <form action={signOut}>
        <SubmitButton variant="ghost" className="w-full">
          登出
        </SubmitButton>
      </form>
    </div>
  );
}
