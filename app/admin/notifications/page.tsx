import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/utils';
import { DELIVERY_STATUS_LABEL, NOTIFICATION_TEXT, RETRY_DELAYS_MIN } from '@/lib/notifications/delivery';
import { retryNotificationDelivery } from '@/app/actions/notifications';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

const TONE = { pending: 'warning', sent: 'success', failed: 'danger', skipped: 'neutral' } as const;
const RETRY_NOTE: Record<string, string> = {
  ok: '已排入重試，下一次排程（5 分鐘內）會再發送。',
  already: '這則已經在等待發送。',
  ALREADY_SENT: '這則已經送達，不用重試。',
  NOT_FOUND: '找不到這則通知。',
};

/** 4.1 (#44): the LINE copy of every notification, why it failed, and a retry button. */
export default async function AdminNotificationsPage({ searchParams }: { searchParams: Promise<{ retry?: string; status?: string }> }) {
  await requireRole(['admin'], '/admin/notifications');
  const { retry, status } = await searchParams;
  const filter = status === 'failed' || status === 'pending' || status === 'skipped' || status === 'sent' ? status : undefined;
  const rows = await getRepo().listNotificationDeliveries({ status: filter, limit: 200 });

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">LINE 通知</h1>
        <p className="text-sm text-muted">
          每則站內通知都會試著用 LINE 發一份。失敗會在 {RETRY_DELAYS_MIN.join('、')} 分鐘後自動重試，第 4 次還失敗就停下來等你按重試。會員沒連結 LINE 時不發送，站內通知和票夾照樣有。
        </p>
      </div>
      {retry && RETRY_NOTE[retry] ? <Notice tone={retry === 'ok' || retry === 'already' ? 'success' : 'danger'}>{RETRY_NOTE[retry]}</Notice> : null}
      <nav aria-label="篩選" className="flex flex-wrap gap-2 text-sm">
        {[
          ['', '全部'],
          ['failed', '發送失敗'],
          ['pending', '等待發送'],
          ['skipped', '未發送'],
          ['sent', '已送達'],
        ].map(([k, label]) => (
          <a key={k} href={k ? `/admin/notifications?status=${k}` : '/admin/notifications'} className={(filter ?? '') === k ? 'font-bold' : ''}>
            {label}
          </a>
        ))}
      </nav>
      {rows.length === 0 ? <p className="text-sm text-muted">沒有符合的通知。</p> : null}
      <ul className="flex flex-col gap-2">
        {rows.map((d) => (
          <li key={d.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <Badge tone={TONE[d.status]}>{DELIVERY_STATUS_LABEL[d.status]}</Badge>
                <span className="font-bold">{d.memberName}</span>
                {d.orderNumber ? <span className="text-sm text-muted">訂單 {d.orderNumber}</span> : null}
              </p>
              <p className="text-sm">{NOTIFICATION_TEXT[d.kind]}</p>
              <p className="text-[13px] text-muted">
                {formatDateTime(d.createdAt)}・已試 {d.attempts} 次
                {d.sentAt ? `・${formatDateTime(d.sentAt)} 送達` : ''}
                {d.status === 'pending' && d.nextAttemptAt ? `・下次 ${formatDateTime(d.nextAttemptAt)}` : ''}
              </p>
              {d.lastError ? <p className="text-[13px] text-primary-hover">原因：{d.lastError}</p> : null}
            </div>
            {d.status === 'failed' || d.status === 'skipped' ? (
              <form action={retryNotificationDelivery}>
                <input type="hidden" name="id" value={d.id} />
                <SubmitButton variant="secondary" size="sm" pendingText="排入中…">
                  重試
                </SubmitButton>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
