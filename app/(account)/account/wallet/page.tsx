import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { lastPickupDay } from '@/lib/orders/pickup-deadline';
import { COUPON_RULES, describeCouponTerms, describeCouponValue } from '@/lib/coupons/rules';
import {
  canPresent,
  countByStatus,
  pickupPasses,
  STATE_LABEL,
  statusLabel,
  statusOf,
  walletCoupons,
  walletStatus,
  walletTab,
  walletTickets,
  WALLET_STATUSES,
  WALLET_TABS,
  type TicketState,
  type WalletKind,
} from '@/lib/wallet/wallet';
import { SITE } from '@/lib/content/site';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { QrCode } from '@/components/common/qr-code';

export const metadata: Metadata = { title: '票夾' };

const TONE: Record<TicketState, BadgeTone> = { expiring: 'warning', valid: 'success', upcoming: 'neutral', used: 'neutral', invalid: 'neutral' };

const PASS_RULES = [
  '到門市櫃檯出示 QR，或報 6 位數取貨碼，由門市人員掃描核銷。',
  '每張取貨憑證只能核銷一次；核銷後就不能再用。',
  '冷凍調理包在門市冷凍櫃保留到取貨期限；逾期未取，冷凍品依食安規定報廢不退款，常溫品 15 天內退款。',
];

/**
 * 32.1 ticket wallet (#19): pickup passes, redemption tickets and coupons in
 * three tabs, about-to-expire first, then usable, then used. Only the signed-in
 * member's own orders and coupons are read (RLS, and memberId in demo mode).
 * The order page, the checkout result and LINE messages link here instead of
 * drawing their own QR (AC-3).
 */
export default async function WalletPage({ searchParams }: { searchParams: Promise<{ tab?: string; show?: string; status?: string }> }) {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/wallet');
  const params = await searchParams;
  const tab = walletTab(params.tab);
  const repo = getRepo();
  const [orders, coupons, tickets] = await Promise.all([repo.listMemberOrders(member.id), repo.listMemberCoupons(member.id), repo.listMemberTickets(member.id)]);
  const now = new Date();
  const passes = pickupPasses(
    orders.filter((o) => o.memberId === member.id),
    now,
  );
  const couponRows = walletCoupons(
    coupons.filter((c) => c.memberId === member.id),
    now,
  );
  const ticketRows = walletTickets(
    tickets.filter((t) => t.memberId === member.id),
    now,
  );
  const counts: Record<string, number> = {
    pass: passes.filter((p) => canPresent(p.state)).length,
    redeem: ticketRows.filter((t) => canPresent(t.state)).length,
    coupon: couponRows.filter((c) => canPresent(c.state)).length,
  };
  const kind: WalletKind = tab === 'redeem' ? 'ticket' : tab;
  const states = tab === 'pass' ? passes.map((p) => p.state) : tab === 'redeem' ? ticketRows.map((t) => t.state) : couponRows.map((c) => c.state);
  const byStatus = countByStatus(states);
  // A link to one pass (?show=) opens the status group that pass is in.
  const shownPass = params.show ? passes.find((p) => p.orderId === params.show) : undefined;
  const status = tab === 'pass' && shownPass && !params.status ? statusOf(shownPass.state) : walletStatus(params.status);
  const inStatus = (state: TicketState) => statusOf(state) === status;
  const presentable = passes.filter((p) => canPresent(p.state));
  // Open the pass the member came for, or the only one there is.
  const openId = params.show ?? (presentable.length === 1 ? presentable[0]!.orderId : undefined);
  const noneInStatus = (noun: string) => <Empty title={`沒有${statusLabel(kind, status)}的${noun}`} body={status === 'usable' ? '用過或失效的在旁邊的分類裡。' : '切換上面的分類看看。'} />;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Breadcrumbs home={{ label: '會員中心', href: '/account' }} trail={[{ label: '票夾' }]} />
      <h1 className="text-xl font-bold">票夾</h1>

      <nav aria-label="票券分類" className="grid grid-cols-3 gap-1 rounded-full bg-subtle p-1">
        {WALLET_TABS.map((t) => (
          <Link
            key={t.id}
            href={`/account/wallet?tab=${t.id}`}
            aria-current={tab === t.id ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center justify-center rounded-full text-[15px]',
              tab === t.id ? 'bg-card font-bold text-primary-hover shadow-[0_1px_0_var(--border)]' : 'text-muted',
            )}
          >
            {t.label}
            {counts[t.id] ? <CountDot n={counts[t.id]!} label={`${counts[t.id]} 張可使用`} active={tab === t.id} /> : null}
          </Link>
        ))}
      </nav>

      <nav aria-label="票券狀態" className="-mt-1 flex gap-2">
        {WALLET_STATUSES.map((st) => (
          <Link
            key={st}
            href={`/account/wallet?tab=${tab}${st === 'usable' ? '' : `&status=${st}`}`}
            aria-current={status === st ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm',
              status === st ? 'border-primary bg-primary-soft font-bold text-primary-hover' : 'border-border bg-card text-foreground',
            )}
          >
            {statusLabel(kind, st)}
            <span className="text-[13px] font-normal text-muted">{byStatus[st]}</span>
          </Link>
        ))}
      </nav>

      {tab === 'pass' ? (
        passes.length === 0 ? (
          <Empty title="目前沒有取貨憑證" body="門市確認轉帳後，取貨 QR 會放進這裡。" />
        ) : byStatus[status] === 0 ? (
          noneInStatus('取貨憑證')
        ) : (
          <ul className="flex flex-col gap-2.5" aria-label="取貨憑證">
            {passes.filter((p) => inStatus(p.state)).map((p) => (
              <li key={p.orderId} id={`pass-${p.orderId}`} className="scroll-mt-24">
                <Card className={cn('gap-1.5', !canPresent(p.state) && 'opacity-75')}>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="mb-0">取貨憑證・{p.orderNumber}</CardTitle>
                    <Badge tone={TONE[p.state]}>{STATE_LABEL[p.state]}</Badge>
                  </div>
                  <p className="text-sm">{p.items}</p>
                  {canPresent(p.state) ? (
                    <>
                      {p.dueAt ? (
                        <p className={cn('text-[15px]', p.state === 'expiring' && 'font-bold text-primary-hover')}>有效期限：{formatDate(lastPickupDay(p.dueAt))} 門市打烊前</p>
                      ) : null}
                      {p.pickupFrom ? <p className="text-[15px]">預購取貨日：{formatDate(`${p.pickupFrom}T12:00:00+08:00`)} 起</p> : null}
                      <details className="group" open={openId === p.orderId}>
                        <summary className={buttonClass('primary', 'md', 'w-full list-none group-open:hidden')}>出示取貨 QR</summary>
                        <div className="flex flex-col items-center gap-2 pt-1 text-center">
                          <QrCode value={p.token!} size={200} label={`取貨 QR code，取貨碼 ${p.token}`} />
                          <p className="text-[15px]">
                            取貨碼 <strong className="tracking-[0.2em]">{p.token}</strong>
                          </p>
                        </div>
                      </details>
                      <dl className="grid grid-cols-[4.5em_1fr] gap-x-2 gap-y-1 text-sm">
                        <dt className="text-muted">可用地點</dt>
                        <dd>
                          {SITE.storeName}・{SITE.address}
                        </dd>
                        <dt className="text-muted">使用規則</dt>
                        <dd>
                          <ul className="flex list-disc flex-col gap-0.5 pl-4">
                            {PASS_RULES.map((r) => (
                              <li key={r}>{r}</li>
                            ))}
                          </ul>
                        </dd>
                      </dl>
                    </>
                  ) : (
                    <p className="text-sm text-muted">
                      {p.note}
                      {p.usedAt ? `・使用時間 ${formatDateTime(p.usedAt)}` : ''}
                      {p.state === 'invalid' ? '・這張憑證已不能取貨' : ''}
                    </p>
                  )}
                  <Link href={`/account/orders/${p.orderId}`} className="text-sm">
                    查看訂單明細
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {tab === 'redeem' ? (
        <>
          {ticketRows.length === 0 ? (
            <Empty title="目前沒有兌換券" body="會館發放兌換券（例如到店兌換的小菜或伴手禮）時，會放進這裡。" />
          ) : byStatus[status] === 0 ? (
            noneInStatus('兌換券')
          ) : (
            <ul className="flex flex-col gap-2.5" aria-label="兌換券">
              {ticketRows.filter((r) => inStatus(r.state)).map(({ ticket: t, state, note }) => (
                <li key={t.id} id={`ticket-${t.code}`} className="scroll-mt-24">
                  <Card className={cn('gap-1.5', !canPresent(state) && 'opacity-75')}>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="mb-0">{t.title}</CardTitle>
                      <Badge tone={TONE[state]}>{note ?? STATE_LABEL[state]}</Badge>
                    </div>
                    {t.description ? <p className="text-sm">{t.description}</p> : null}
                    <p className={cn('text-[13px] text-muted', state === 'expiring' && 'font-bold text-primary-hover')}>
                      有效期限 {formatDate(t.startsAt)} – {formatDate(t.endsAt)}
                      {state === 'used' && t.usedAt ? `・${formatDateTime(t.usedAt)} 已兌換` : ''}
                    </p>
                    {canPresent(state) ? (
                      <>
                        <details className="group">
                          <summary className={buttonClass('primary', 'md', 'w-full list-none group-open:hidden')}>出示兌換 QR</summary>
                          <div className="flex flex-col items-center gap-2 pt-1 text-center">
                            <QrCode value={t.code} size={200} label={`兌換券 QR code，券號 ${t.code}`} />
                            <p className="text-[15px]">
                              券號 <strong className="tracking-[0.15em]">{t.code}</strong>
                            </p>
                          </div>
                        </details>
                        <p className="text-[13px] text-muted">
                          可用地點：{SITE.storeName} 櫃檯・每張限用一次，門市掃碼後就會變成已兌換
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-muted">{state === 'used' ? '這張券已兌換，不能再用。' : '這張券目前不能兌換。'}</p>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      {tab === 'coupon' ? (
        <>
          {couponRows.length === 0 ? (
            <Empty title="目前沒有優惠券" body="會館發放優惠券時會放進這裡，結帳時就能選用。" />
          ) : byStatus[status] === 0 ? (
            noneInStatus('優惠券')
          ) : (
            <ul className="flex flex-col gap-2.5" aria-label="優惠券">
              {couponRows.filter((r) => inStatus(r.state)).map(({ coupon: mc, state, note }) => (
                <li key={mc.id}>
                  <Card className={cn('gap-1', !canPresent(state) && 'opacity-75')}>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="mb-0">{mc.coupon.title}</CardTitle>
                      <Badge tone={TONE[state]}>{note && state !== 'used' ? note : STATE_LABEL[state]}</Badge>
                    </div>
                    <p className="text-lg font-bold text-primary-hover">{describeCouponValue(mc.coupon)}</p>
                    <p className="text-sm">{describeCouponTerms(mc.coupon)}</p>
                    <p className={cn('text-[13px] text-muted', state === 'expiring' && 'font-bold text-primary-hover')}>
                      有效期限 {formatDate(mc.coupon.startsAt)} – {formatDate(mc.coupon.endsAt)}
                      {state === 'used' && mc.usedAt ? `・${formatDateTime(mc.usedAt)} 已使用` : ''}
                    </p>
                    <p className="text-[13px] text-muted">可用地點：線上結帳時選用（不用到門市出示）</p>
                  </Card>
                </li>
              ))}
            </ul>
          )}
          <Card className="gap-1.5">
            <CardTitle className="mb-1">優惠券使用規則</CardTitle>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
              {COUPON_RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <Card className="items-center py-8 text-center">
      <p className="font-bold">{title}</p>
      <p className="text-sm text-muted">{body}</p>
    </Card>
  );
}

/** Filled circle with the number knocked out in white, like an app badge. */
function CountDot({ n, label, active }: { n: number; label: string; active: boolean }) {
  return (
    <span
      aria-label={label}
      className={cn('ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[12px] leading-none font-bold text-white', active ? 'bg-primary' : 'bg-muted')}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}
