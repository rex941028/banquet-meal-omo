import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { cn, formatDate, formatDateTime, formatTWD, maskPhone } from '@/lib/utils';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { NOTIFICATION_TEXT as NOTE } from '@/lib/notifications/delivery';
import { nextExpiring, type OpenCredit } from '@/lib/points/rules';
import { multiplierText } from '@/lib/members/tiers';
import { saveBirthday } from '@/app/actions/birthday';
import { BIRTHDAY_CHANGES_ALLOWED, BIRTHDAY_GIFT_POINTS } from '@/lib/members/birthday';
import { applyReferral } from '@/app/actions/referral';
import { REFERRAL_POINTS } from '@/lib/members/referral';

import { signOut } from '@/app/actions/auth';
import type { Order, OrderStatus, PointEntry } from '@/types/domain';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { SubmitButton } from '@/components/common/submit-button';
import { Card } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { IconBell, IconChevron, IconCoin, IconGift, IconHeart, IconTicket } from '@/components/common/icons';

export const metadata: Metadata = { title: '會員中心' };

type Tab = 'active' | 'done' | 'all';
const TABS: { key: Tab; label: string }[] = [
  { key: 'active', label: '進行中' },
  { key: 'done', label: '已完成' },
  { key: 'all', label: '全部' },
];
const ACTIVE: OrderStatus[] = ['pending_payment', 'ready_for_pickup'];

const isOpenCredit = (e: PointEntry): e is PointEntry & OpenCredit => e.remaining !== null && e.remaining > 0 && e.expiresAt !== null;

/** What the member should do next for an order that is still open. */
function nextStep(o: Order): { text: string; href: string; cta: string } | null {
  if (o.status === 'pending_payment') return { text: '請完成轉帳，門市確認入帳後就能取貨', href: `/account/orders/${o.id}`, cta: '查看轉帳資訊' };
  if (o.status === 'ready_for_pickup')
    return {
      text: o.pickupDueAt ? `請於 ${formatDate(o.pickupDueAt)} 前到門市取貨` : '可以到門市取貨了',
      href: '/account/wallet',
      cta: '出示取貨 QR',
    };
  return null;
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ reorder?: string; tab?: string; birthday?: string; referral?: string }> }) {
  const { reorder, tab: tabParam, birthday: birthdayMsg, referral: referralMsg } = await searchParams;
  const member = await requireRole(['customer', 'staff', 'admin'], '/account');
  const repo = getRepo();
  const [orders, notes, coupons, entries, favorites, tier, birthday, referral] = await Promise.all([
    repo.listMemberOrders(member.id),
    repo.listNotifications(member.id),
    repo.listMemberCoupons(member.id),
    repo.listPointEntries(member.id),
    repo.listFavorites(member.id),
    repo.getMemberTier(member.id),
    repo.getBirthday(member.id),
    repo.getReferral(member.id),
  ]);
  // Read the balance after the ledger call: it expires due credits first.
  const points = (await repo.getMember(member.id))?.points ?? member.points;
  const soon = nextExpiring(entries.filter(isOpenCredit), new Date());
  const couponCount = coupons.filter((c) => c.status === 'available').length;

  const visible = orders.filter((o) => o.status !== 'cancelled' || o.pointsUsed > 0);
  const active = visible.filter((o) => ACTIVE.includes(o.status));
  const tab: Tab = tabParam === 'done' || tabParam === 'all' || tabParam === 'active' ? tabParam : 'all';
  const shown = tab === 'all' ? visible : tab === 'active' ? active : visible.filter((o) => !ACTIVE.includes(o.status));
  const counts: Record<Tab, number> = { active: active.length, done: visible.length - active.length, all: visible.length };

  const shortcuts = [
    { href: '/account/wallet', label: '票夾', hint: '取貨 QR', icon: IconTicket, badge: active.filter((o) => o.status === 'ready_for_pickup').length },
    { href: '/account/coupons', label: '我的優惠券', hint: couponCount ? `${couponCount} 張可用` : '目前沒有', icon: IconGift, badge: couponCount },
    { href: '/account/points', label: '點數紀錄', hint: `${points} 點`, icon: IconCoin, badge: 0 },
    { href: '/account/notifications', label: '通知', hint: notes.length ? `${notes.length} 則` : '目前沒有', icon: IconBell, badge: 0 },
    { href: '/account/favorites', label: '我的收藏', hint: favorites.length ? `${favorites.length} 道菜` : '目前沒有', icon: IconHeart, badge: 0 },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {reorder === 'NOT_FOUND' ? (
        <Notice tone="danger" title="找不到這筆訂單">
          只能再買一次自己的訂單，請從下方「我的訂單」重新開啟。
        </Notice>
      ) : null}

      {/* Member card: who, how many points, what expires next. */}
      <section aria-label="會員資訊" className="flex flex-col gap-4 rounded-[32px] bg-primary p-6 text-white md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-[15px] opacity-90">
            {member.displayName ? `${member.displayName}，您好` : '您好'}・{maskPhone(member.phone)}
          </p>
          <h1 className="font-serif text-2xl">會員中心</h1>
          {/* 21.1: tier, spend and what the next tier needs. */}
          <Link href="/account/points#tier" className="mt-1 flex flex-col gap-0.5 text-[13px] opacity-95 hover:opacity-100">
            <span>
              <span className="mr-1.5 rounded-full bg-white px-2.5 py-0.5 text-[13px] font-bold text-primary">{tier.label}</span>
              點數 {multiplierText(tier.multiplierPct)}
            </span>
            <span>
              近 12 個月消費 {formatTWD(tier.spend)}
              {tier.next ? `・再 ${formatTWD(tier.next.need)} 升${tier.next.label}` : '・已是最高等級'}
            </span>
          </Link>
        </div>
        <div className="flex flex-col gap-1 md:items-end">
          <p className="text-sm opacity-90">可用點數</p>
          <p className="text-4xl font-bold leading-none">
            {points}
            <span className="ml-1 text-base font-normal">點</span>
          </p>
          <p className="text-[13px] opacity-90">{soon ? `${soon.points} 點將於 ${formatDate(soon.expiresAt)} 到期` : `1 點折 NT$1・每消費 NT$100 得 ${tier.multiplierPct / 100} 點`}</p>
        </div>
      </section>

      {/* Shortcuts: one tap to each self-service page. */}
      <nav aria-label="會員功能">
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {shortcuts.map((s, i) => (
            <li key={s.href} className={shortcuts.length % 2 && i === shortcuts.length - 1 ? 'col-span-2 md:col-span-1' : undefined}>
              <Link
                href={s.href}
                aria-label={s.label}
                className="relative flex h-full flex-col items-start gap-2 rounded-3xl border border-border bg-card p-4 text-foreground hover:border-primary-line hover:bg-subtle"
              >
                <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary">
                  <s.icon size={22} />
                </span>
                <span className="font-bold">{s.label}</span>
                <span className="text-[13px] text-muted">{s.hint}</span>
                {s.badge ? (
                  <span className="absolute top-3 right-3 grid min-w-6 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-white">{s.badge}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Open orders first, each with its next step. */}
      {active.length ? (
        <section aria-labelledby="todo" className="flex flex-col gap-2">
          <h2 id="todo" className="text-[17px] font-bold">
            待辦事項
          </h2>
          <ul className="flex flex-col gap-2">
            {active.map((o) => {
              const step = nextStep(o)!;
              return (
                <li key={o.id} className="flex flex-col gap-3 rounded-3xl border border-primary-line bg-primary-soft/40 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <strong>{o.number}</strong>
                      <Badge tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                    </span>
                    <span className="text-sm text-muted">{step.text}</span>
                  </div>
                  <Link href={step.href} className={buttonClass('primary', 'md')}>
                    {step.cta}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {notes.length ? (
        <section aria-labelledby="notes" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 id="notes" className="text-[17px] font-bold">
              最新通知
            </h2>
            <Link href="/account/notifications" className="text-sm font-bold">
              全部通知
            </Link>
          </div>
          <ul className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card px-4">
            {notes.slice(0, 3).map((n) => {
              const o = orders.find((x) => x.id === n.orderId);
              return (
                <li key={n.id} className="py-3 text-[15px]">
                  {o ? <Link href={`/account/orders/${o.id}`}>{`${o.number}：${NOTE[n.kind]}`}</Link> : NOTE[n.kind]}
                  <span className="block text-xs text-muted">{formatDateTime(n.createdAt)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="orders" className="flex flex-col gap-3">
        <h2 id="orders" className="text-[17px] font-bold">
          我的訂單
        </h2>
        {visible.length ? (
          <nav aria-label="訂單狀態" className="flex gap-2 overflow-x-auto">
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={`/account?tab=${t.key}`}
                aria-current={t.key === tab ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-bold',
                  t.key === tab ? 'border-primary bg-primary text-white' : 'border-border bg-card text-foreground hover:border-primary-line',
                )}
              >
                {t.label}（{counts[t.key]}）
              </Link>
            ))}
          </nav>
        ) : null}
        {visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-border bg-card px-4 py-8 text-center">
            <p className="text-muted">還沒有訂單。</p>
            <Link href="/products" className={buttonClass('primary', 'md')}>
              去看菜單
            </Link>
          </div>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted">這個分類沒有訂單。</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/account/orders/${o.id}`}
                  className="flex items-center gap-3 rounded-3xl border border-border bg-card p-4 text-foreground hover:border-primary-line"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center justify-between gap-2">
                      <strong>{o.number}</strong>
                      <Badge tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                    </span>
                    <span className="truncate text-sm text-muted">{o.items.map((i) => i.name).join('、')}</span>
                    <span className="flex justify-between text-sm">
                      <span className="text-muted">{formatDate(o.createdAt)}</span>
                      <span className="font-bold">{formatTWD(o.total)}</span>
                    </span>
                  </span>
                  <IconChevron size={18} className="shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form action={signOut} className="flex justify-center">
        <SubmitButton variant="danger" className="w-full md:w-auto md:px-12">
          登出
        </SubmitButton>
      </form>

      {/* US-04.5: birthday month gift. */}
      <section id="birthday" aria-labelledby="birthday-title" className="scroll-mt-20">
        <Card className="gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 id="birthday-title" className="text-[17px] font-bold">
              生日禮
            </h2>
            <p className="text-sm text-muted">
              生日當月送 {BIRTHDAY_GIFT_POINTS} 點，每年一次，會在會員中心通知你。生日填好後只能再修改 {BIRTHDAY_CHANGES_ALLOWED} 次。
            </p>
          </div>
          {birthdayMsg === 'gift' ? <Notice tone="success">生日快樂！今年的生日禮 {BIRTHDAY_GIFT_POINTS} 點已經送到你的帳戶。</Notice> : null}
          {birthdayMsg === 'saved' ? <Notice tone="success">已儲存生日。</Notice> : null}
          {birthdayMsg && birthdayMsg !== 'gift' && birthdayMsg !== 'saved' ? <Notice tone="danger">{birthdayMsg}</Notice> : null}
          {birthday.month ? (
            <p className="text-[15px]">
              你的生日：<strong>{birthday.month} 月 {birthday.day} 日</strong>
              {birthday.giftedThisYear ? '・今年的生日禮已送出' : ''}
            </p>
          ) : null}
          {!birthday.month || birthday.changesLeft > 0 ? (
            <form action={saveBirthday} className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="birthday-month">月</Label>
                <Select id="birthday-month" name="month" defaultValue={birthday.month ?? ''} required className="w-24">
                  <option value="" disabled>
                    選擇
                  </option>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1} 月
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="birthday-day">日</Label>
                <Select id="birthday-day" name="day" defaultValue={birthday.day ?? ''} required className="w-24">
                  <option value="" disabled>
                    選擇
                  </option>
                  {Array.from({ length: 31 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1} 日
                    </option>
                  ))}
                </Select>
              </div>
              <SubmitButton variant="secondary" pendingText="儲存中…">
                {birthday.month ? `修改生日（剩 ${birthday.changesLeft} 次）` : '儲存生日'}
              </SubmitButton>
            </form>
          ) : (
            <p className="text-sm text-muted">生日修改次數已用完，如需更正請洽門市。</p>
          )}
        </Card>
      </section>

      {/* 21.14: referral code. */}
      <section id="referral" aria-labelledby="referral-title" className="scroll-mt-20">
        <Card className="gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 id="referral-title" className="text-[17px] font-bold">
              推薦好友
            </h2>
            <p className="text-sm text-muted">
              朋友第一次下單前輸入你的推薦碼，第一筆訂單取貨後，你們各得 {REFERRAL_POINTS} 點。訂單取消不發點，退貨會收回。
            </p>
          </div>
          {referralMsg === 'ok' ? <Notice tone="success">已登記推薦碼，第一筆訂單取貨後你和朋友各得 {REFERRAL_POINTS} 點。</Notice> : null}
          {referralMsg && referralMsg !== 'ok' ? <Notice tone="danger">{referralMsg}</Notice> : null}
          <p className="text-[15px]">
            你的推薦碼：
            <strong data-testid="referral-code" className="font-mono text-lg tracking-widest">
              {referral.code}
            </strong>
          </p>
          {referral.friendsRewarded > 0 ? <p className="text-sm text-muted">已有 {referral.friendsRewarded} 位朋友完成首購。</p> : null}
          {referral.entered ? (
            <p className="text-sm text-muted">
              {referral.entered.status === 'pending'
                ? '你已輸入朋友的推薦碼，第一筆訂單取貨後就會送點數。'
                : referral.entered.status === 'rewarded'
                  ? '推薦點數已送出。'
                  : '推薦訂單已退貨，推薦點數已收回。'}
            </p>
          ) : referral.canEnter ? (
            <form action={applyReferral} className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="referral-input">朋友的推薦碼</Label>
                <Input id="referral-input" name="code" required maxLength={20} autoComplete="off" placeholder="例如 R7KQ2MX" className="w-40 uppercase" />
              </div>
              <SubmitButton variant="secondary" pendingText="送出中…">
                送出推薦碼
              </SubmitButton>
            </form>
          ) : (
            <p className="text-sm text-muted">推薦碼要在第一次下單前輸入。</p>
          )}
        </Card>
      </section>
    </div>
  );
}
