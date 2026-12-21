import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate } from '@/lib/utils';
import { COUPON_BLOCK_LABEL, COUPON_RULES, couponTimeBlock, describeCouponTerms, describeCouponValue } from '@/lib/coupons/rules';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { Breadcrumbs } from '@/components/common/breadcrumbs';

export const metadata: Metadata = { title: '我的優惠券' };

/**
 * Spec 21.2: the coupons in the member's wallet with their value, threshold,
 * period, scope and rules. Only the member's own coupons are read (RLS on
 * member_coupons). The wallet page (32.1) can link here as its coupon tab.
 */
export default async function CouponsPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/coupons');
  const coupons = await getRepo().listMemberCoupons(member.id);
  const now = new Date();
  const rows = coupons
    .map((mc) => ({ mc, block: couponTimeBlock(mc, now) }))
    .sort((a, b) => Number(Boolean(a.block)) - Number(Boolean(b.block)) || a.mc.coupon.endsAt.localeCompare(b.mc.coupon.endsAt));

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Breadcrumbs home={{ label: '會員中心', href: '/account' }} trail={[{ label: '我的優惠券' }]} />
      <h1 className="text-xl font-bold">我的優惠券</h1>

      {rows.length === 0 ? (
        <Card>
          <p>目前沒有優惠券。</p>
          <p className="text-sm text-muted">會館發放優惠券時會放進這裡，結帳時就能選用。</p>
          <Link href="/" className={buttonClass('secondary', 'md')}>
            去逛逛
          </Link>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label="優惠券">
          {rows.map(({ mc, block }) => (
            <li key={mc.id}>
              <Card className={block ? 'gap-1 opacity-70' : 'gap-1'}>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="mb-0">{mc.coupon.title}</CardTitle>
                  <Badge tone={block ? 'neutral' : 'success'}>{block ? COUPON_BLOCK_LABEL[block] : '可使用'}</Badge>
                </div>
                <p className="text-lg font-bold text-primary-hover">{describeCouponValue(mc.coupon)}</p>
                <p className="text-sm">{describeCouponTerms(mc.coupon)}</p>
                <p className="text-[13px] text-muted">
                  使用期限 {formatDate(mc.coupon.startsAt)} – {formatDate(mc.coupon.endsAt)}
                  {mc.status === 'used' && mc.usedAt ? `・${formatDate(mc.usedAt)} 已使用` : ''}
                </p>
                {mc.status === 'used' && mc.orderId ? (
                  <Link href={`/account/orders/${mc.orderId}`} className="text-sm">
                    查看使用的訂單
                  </Link>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card className="gap-1.5">
        <CardTitle className="mb-1">使用規則</CardTitle>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
          {COUPON_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="text-[13px] text-muted">結帳時在「優惠券」選擇要用的券，系統會重新計算可折金額。</p>
      </Card>
    </div>
  );
}
