import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime } from '@/lib/utils';
import { PRICING_RULES } from '@/lib/orders/pricing';
import { nextExpiring, type OpenCredit } from '@/lib/points/rules';
import type { PointEntry, PointKind } from '@/types/domain';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: '點數紀錄' };

const KIND_LABEL: Record<PointKind, string> = {
  earn: '累點',
  redeem: '折抵',
  refund: '退回',
  expire: '到期',
  clawback: '退貨扣回',
  adjust: '調整',
};

const isOpenCredit = (e: PointEntry): e is PointEntry & OpenCredit => e.remaining !== null && e.remaining > 0 && e.expiresAt !== null;

/** US-04.3: balance, upcoming expiry and every change, straight from the ledger. */
export default async function PointsPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/points');
  const repo = getRepo();
  const entries = await repo.listPointEntries(member.id);
  // Read the balance after the ledger call: it expires due credits first.
  const balance = (await repo.getMember(member.id))?.points ?? member.points;
  const soon = nextExpiring(entries.filter(isOpenCredit), new Date());

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-xl font-bold">點數紀錄</h1>
      <Card className="gap-1">
        <p className="text-3xl font-bold">
          {balance} <span className="text-base">點</span>
        </p>
        {soon ? (
          <p className="text-sm text-primary-hover">
            {soon.points} 點將於 {formatDate(soon.expiresAt)} 到期
          </p>
        ) : null}
        <p className="text-[13px] text-muted">
          1 點折 NT$1・每消費 NT${PRICING_RULES.twdPerPoint} 得 1 點・每筆最多折抵小計的 {PRICING_RULES.pointsCapPercent}%・
          點數自取得起 {PRICING_RULES.pointsValidMonths} 個月內有效，先到期的先用・線上與門市通用
        </p>
      </Card>
      <Card className="gap-0 p-0 px-4">
        {entries.length === 0 ? <p className="py-4 text-sm text-muted">還沒有點數紀錄，目前 0 點。</p> : null}
        <ul>
          {entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 border-b border-border py-3 last:border-0">
              <div className="min-w-0">
                <p className="text-[15px]">
                  <span className="mr-1.5 rounded bg-subtle px-1.5 py-0.5 text-xs text-muted">{KIND_LABEL[e.kind]}</span>
                  {e.reason}
                </p>
                <p className="text-xs text-muted">
                  {formatDateTime(e.createdAt)}
                  {e.delta > 0 && e.expiresAt ? `・${formatDate(e.expiresAt)} 到期` : ''}
                </p>
              </div>
              <strong className={e.delta > 0 ? 'shrink-0 text-success' : 'shrink-0 text-primary-hover'}>
                {e.delta > 0 ? '+' : '−'}
                {Math.abs(e.delta)}
              </strong>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
