import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth/session';
import { loadInbox } from '@/lib/inbox/load';
import { INBOX_TYPE_LABEL } from '@/lib/inbox/build';
import { markAllInboxRead, openInboxItem } from '@/app/actions/inbox';
import { formatDateTime } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/common/submit-button';

export const metadata: Metadata = { title: '通知' };
export const dynamic = 'force-dynamic';

/** 補充 US-14.3 (#137): what is waiting, newest first; read marks are per staff member. */
export default async function InboxPage() {
  const me = await requireRole(['admin'], '/admin/inbox');
  const { items, unread } = await loadInbox(me.id);
  const unreadKeys = new Set(unread.map((i) => i.key));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">通知</h1>
          <p className="text-sm text-muted">待確認轉帳、低庫存、批號將到期、客服轉真人與新評價。已讀只影響你自己。</p>
        </div>
        {unread.length ? (
          <form action={markAllInboxRead}>
            <SubmitButton variant="secondary" size="sm" pendingText="處理中…">
              全部標為已讀
            </SubmitButton>
          </form>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="rounded-3xl border border-border bg-card p-4 text-[15px]">目前沒有通知。</p>
      ) : (
        <ul aria-label="通知清單" className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card">
          {items.map((i) => {
            const isUnread = unreadKeys.has(i.key);
            return (
              <li key={i.key}>
                <form action={openInboxItem}>
                  <input type="hidden" name="key" value={i.key} />
                  <button type="submit" className="flex min-h-14 w-full items-center gap-3 p-4 text-left hover:bg-subtle" aria-label={`${isUnread ? '未讀，' : ''}${INBOX_TYPE_LABEL[i.type]}：${i.title}`}>
                    <span aria-hidden className={isUnread ? 'size-2.5 shrink-0 rounded-full bg-primary' : 'size-2.5 shrink-0'} />
                    <Badge tone={i.type === 'transfer' || i.type === 'handoff' ? 'warning' : i.type === 'review' ? 'success' : 'danger'}>{INBOX_TYPE_LABEL[i.type]}</Badge>
                    <span className={isUnread ? 'min-w-0 flex-1 font-bold' : 'min-w-0 flex-1 text-muted'}>{i.title}</span>
                    {i.at ? <span className="hidden shrink-0 text-sm text-muted md:inline">{formatDateTime(i.at)}</span> : null}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
