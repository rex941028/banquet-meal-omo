import 'server-only';
import type { Repo } from '@/lib/data/repo';
import { siteUrl } from '@/lib/env';
import { lineMessage, type SendOutcome } from './delivery';
import { sendLinePush } from './line';

export type Sender = (lineUserId: string | null, text: string) => Promise<SendOutcome>;

/**
 * 4.1 (#44): send the LINE copies that are due, one at a time, and report each
 * result. Safe to run from several cron jobs: rows are claimed with skip locked.
 */
export async function deliverDueNotifications(repo: Repo, opts: { send?: Sender; now?: Date; limit?: number } = {}) {
  const send = opts.send ?? sendLinePush;
  const now = opts.now ?? new Date();
  const claimed = await repo.claimNotificationDeliveries(opts.limit ?? 50, now);
  const result = { sent: 0, failed: 0, skipped: 0, retrying: 0 };
  for (const d of claimed) {
    const outcome = await send(d.lineUserId, lineMessage(d, siteUrl()));
    const status = await repo.recordNotificationDelivery(d.id, outcome, now);
    if (status === 'sent') result.sent += 1;
    else if (status === 'skipped') result.skipped += 1;
    else if (status === 'failed') result.failed += 1;
    else if (status === 'pending') result.retrying += 1;
  }
  return result;
}
