import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime } from '@/lib/utils';
import { PRICING_RULES } from '@/lib/orders/pricing';
import { nextExpiring, type OpenCredit } from '@/lib/points/rules';
import { multiplierText, TIER_RULES, TIER_WINDOW_MONTHS, tierRule } from '@/lib/members/tiers';
import type { PointEntry, PointKind } from '@/types/domain';
import { formatTWD } from '@/lib/utils';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: '點數紀錄' };

const KIND_LABEL: Record<PointKind, string> = {
  earn: '累點',
  redeem: '折抵',
  refund: '退回',
  expire: '到期',
  clawback: '退貨扣回',
  adjust: '調整',
  birthday: '生日禮',
  referral: '推薦',
};

const isOpenCredit = (e: PointEntry): e is PointEntry & OpenCredit => e.remaining !== null && e.remaining > 0 && e.expiresAt !== null;

/** US-04.3: balance, upcoming expiry and every change, straight from the ledger. */
export default async function PointsPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/points');
  const repo = getRepo();
  const [entries, tier] = await Promise.all([repo.listPointEntries(member.id), repo.getMemberTier(member.id)]);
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
          1 點折 NT$1・每消費 NT${PRICING_RULES.twdPerPoint} 得 1 點（依等級加倍）・每筆最多折抵小計的 {PRICING_RULES.pointsCapPercent}%・
          點數自取得起 {PRICING_RULES.pointsValidMonths} 個月內有效，先到期的先用・線上與門市通用
        </p>
      </Card>
      {/* 21.1: tier, progress and the benefit of each tier. */}
      <section id="tier" aria-label="會員等級" className="scroll-mt-20">
        <Card className="gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">
              {tier.label}・點數 {multiplierText(tier.multiplierPct)}
            </h2>
            <p className="text-sm text-muted">近 {TIER_WINDOW_MONTHS} 個月消費 {formatTWD(tier.spend)}</p>
          </div>
          {tier.next ? (
            <div className="flex flex-col gap-1">
              <div className="h-2 overflow-hidden rounded-full bg-subtle" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.round((tier.spend / (tier.spend + tier.next.need)) * 100))}%` }} />
              </div>
              <p className="text-sm">
                再消費 {formatTWD(tier.next.need)} 升{tier.next.label}，之後的訂單點數 {multiplierText(tier.next.multiplierPct)}。
              </p>
            </div>
          ) : (
            <p className="text-sm">已是最高等級。</p>
          )}
          <ul className="grid grid-cols-3 gap-2 text-center text-[13px]">
            {TIER_RULES.map((r) => (
              <li key={r.tier} className={r.tier === tier.tier ? 'rounded-2xl border-2 border-primary p-2' : 'rounded-2xl border border-border p-2'}>
                <p className="font-bold">{r.label}</p>
                <p className="text-muted">{r.minSpend === 0 ? '加入即享' : `滿 ${formatTWD(r.minSpend)}`}</p>
                <p>點數 {multiplierText(r.multiplierPct)}</p>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted">
            以取貨完成的訂單實付金額計算，退貨退款會扣回；每天重算一次，超過 {TIER_WINDOW_MONTHS} 個月的訂單不再計入。點數在門市確認入帳時依當時等級發放。門檻為暫定，以會館公告為準。
          </p>
          {tier.changes.length > 0 ? (
            <ul className="flex flex-col gap-1 border-t border-border pt-2 text-[13px]" aria-label="等級異動">
              {tier.changes.map((c) => (
                <li key={c.id}>
                  {formatDateTime(c.createdAt)}・{tierRule(c.fromTier).label} → {tierRule(c.toTier).label}（{c.reason}，近 12 個月 {formatTWD(c.spend)}）
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </section>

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
