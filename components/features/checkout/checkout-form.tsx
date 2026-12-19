'use client';
import { useActionState, useMemo, useState } from 'react';
import Link from 'next/link';
import { createOrder, type CheckoutState } from '@/app/actions/orders';
import { computeQuote, PAYMENT_HOLD_MINUTES, PRICING_RULES } from '@/lib/orders/pricing';
import { formatTWD } from '@/lib/utils';
import { SITE } from '@/lib/content/site';
import { Card, CardTitle } from '@/components/ui/card';
import { Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';
import { StickyActionBar } from '@/components/common/sticky-action-bar';
import { InvoiceFields } from './invoice-fields';
import { SlotPicker, type SlotOption } from './slot-picker';
import type { MemberCoupon, Promotion } from '@/types/domain';
import type { PromotionPick } from '@/lib/promotions/rules';
import { COUPON_BLOCK_LABEL, couponBlock, couponDiscountFor, describeCouponTerms, describeCouponValue } from '@/lib/coupons/rules';

export interface CheckoutLine {
  slug: string;
  name: string;
  qty: number;
  unitPrice: number;
  /** Sellable quantity at the pickup store. */
  available: number;
  /** For coupons limited to a category (21.15). */
  category: string;
}

/**
 * Checkout (spec 31.1, 31.2, 31.5). Every order is picked up at the venue store
 * and paid by bank transfer. The totals here are a preview using the same rules
 * as the server; the server recomputes everything when the order is placed.
 */
export function CheckoutForm({
  lines,
  signedIn,
  points,
  slots,
  coupons,
  promotion = null,
  giftShort = null,
}: {
  lines: CheckoutLine[];
  signedIn: boolean;
  points: number;
  slots: SlotOption[];
  coupons: MemberCoupon[];
  /** Spec 6.3: the automatic promotion, worked out on the server with the same rules as place_order. */
  promotion?: PromotionPick | null;
  giftShort?: Promotion | null;
}) {
  const [state, action] = useActionState<CheckoutState, FormData>(createOrder, null);
  const [usePoints, setUsePoints] = useState(true);
  // The preview uses page-load time; the server checks the period again when the order is placed.
  const [now] = useState(() => new Date());
  const couponLines = useMemo(() => lines.map((l) => ({ unitPrice: l.unitPrice, qty: l.qty, category: l.category })), [lines]);
  const couponChoices = useMemo(
    () => coupons.map((mc) => ({ mc, block: couponBlock(mc, couponLines, now), discount: couponDiscountFor(mc, couponLines, now) })),
    [coupons, couponLines, now],
  );
  // The member picks a coupon on purpose (21.15 AC-1); none is applied by default.
  const [couponId, setCouponId] = useState('');
  const chosen = couponChoices.find((c) => c.mc.id === couponId && !c.block);

  const quote = useMemo(
    () =>
      computeQuote({
        lines: lines.map((l) => ({ unitPrice: l.unitPrice, qty: l.qty })),
        pointsBalance: signedIn ? points : 0,
        usePoints: signedIn && usePoints,
        promotionDiscount: promotion?.discount ?? 0,
        discount: chosen?.discount ?? 0,
      }),
    [lines, signedIn, points, usePoints, chosen, promotion],
  );
  const shortages = lines.filter((l) => l.qty > l.available);

  return (
    <form action={action} className="flex flex-1 flex-col gap-4">
      <Card>
        <CardTitle>2. 取貨門市</CardTitle>
        <div>
          <Label htmlFor="store">自取門市</Label>
          <Select id="store" name="store" defaultValue="st-hall">
            <option value="st-hall">{SITE.storeName}</option>
          </Select>
        </div>
        <SlotPicker slots={slots} />
        <p className="text-[13px] text-muted">自取免運費。確認入帳後會發出取貨 QR，調理包會在門市冷凍櫃為你保留；期限內可在訂單頁改時段。</p>
        {shortages.length > 0 ? (
          <Notice tone="danger" title="庫存不足">
            {shortages.map((l) => `${l.name}門市目前剩 ${l.available} 份`).join('；')}。<Link href="/cart">回購物車調整數量</Link>。
          </Notice>
        ) : null}
      </Card>

      <Card>
        <CardTitle>3. 優惠券與點數</CardTitle>
        {signedIn ? (
          couponChoices.length > 0 ? (
            <div>
              <Label htmlFor="memberCouponId">優惠券</Label>
              <Select id="memberCouponId" name="memberCouponId" value={couponId} onChange={(e) => setCouponId(e.target.value)}>
                <option value="">不使用優惠券</option>
                {couponChoices.map(({ mc, block, discount }) => (
                  <option key={mc.id} value={mc.id} disabled={Boolean(block)}>
                    {block
                      ? `${mc.coupon.title}（不可用：${COUPON_BLOCK_LABEL[block]}）`
                      : `${mc.coupon.title}・折 ${formatTWD(discount)}`}
                  </option>
                ))}
              </Select>
              {chosen ? (
                <p className="mt-1 text-[13px] text-muted">
                  {describeCouponValue(chosen.mc.coupon)}・{describeCouponTerms(chosen.mc.coupon)}
                </p>
              ) : null}
              {couponChoices.some((c) => c.block) ? (
                <p className="mt-1 text-[13px] text-muted">
                  {couponChoices
                    .filter((c) => c.block === 'min_subtotal')
                    .map((c) => `${c.mc.coupon.title}還差 ${formatTWD(c.mc.coupon.minSubtotal - quote.subtotal)}`)
                    .join('；')}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted">
              沒有可用的優惠券。<Link href="/account/coupons">查看我的優惠券</Link>
            </p>
          )
        ) : null}
        {signedIn ? (
          quote.pointsMax > 0 ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" name="usePoints" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="size-5 accent-[var(--primary)]" />
              <span>
                使用 {quote.pointsMax} 點折 {formatTWD(quote.pointsMax)}
                <span className="block text-[13px] text-muted">你有 {points} 點；1 點折 NT$1，單筆最多折小計的 {PRICING_RULES.pointsCapPercent}%</span>
              </span>
            </label>
          ) : (
            <p className="text-sm text-muted">目前沒有可用點數。這筆完成後可得 {quote.pointsEarned} 點。</p>
          )
        ) : (
          <p className="text-sm text-muted">完成手機驗證後可使用點數。</p>
        )}
      </Card>

      <Card className="gap-1">
        <CardTitle className="mb-1">4. 付款方式</CardTitle>
        <p>銀行轉帳</p>
        <p className="text-[13px] text-muted">
          下單後 {PAYMENT_HOLD_MINUTES / 60} 小時內轉帳，門市核對入帳後就能取貨；逾時未轉帳，訂單會取消並退回折抵的點數。
        </p>
      </Card>

      <Card>
        <CardTitle>5. 電子發票</CardTitle>
        <InvoiceFields />
      </Card>

      <Card className="gap-1.5">
        <CardTitle className="mb-1">金額明細</CardTitle>
        {lines.map((l) => (
          <div key={l.slug} className="flex justify-between text-sm">
            <span>
              {l.name} × {l.qty}
            </span>
            <span>{formatTWD(l.unitPrice * l.qty)}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-border pt-1.5 text-sm">
          <span>小計</span>
          <span>{formatTWD(quote.subtotal)}</span>
        </div>
        {promotion ? (
          <div className="flex justify-between text-sm text-primary-hover">
            <span>活動「{promotion.promotion.title}」</span>
            <span>{promotion.gift ? `送${promotion.gift.name} × ${promotion.gift.qty}` : `−${formatTWD(quote.promotionDiscount)}`}</span>
          </div>
        ) : null}
        {giftShort ? <p className="text-[13px] text-muted">「{giftShort.title}」的贈品已送完，這筆不附贈。</p> : null}
        {quote.discount ? (
          <div className="flex justify-between text-sm text-primary-hover">
            <span>優惠券折抵</span>
            <span>−{formatTWD(quote.discount)}</span>
          </div>
        ) : null}
        {quote.pointsUsed ? (
          <div className="flex justify-between text-sm text-primary-hover">
            <span>點數折抵</span>
            <span>−{formatTWD(quote.pointsUsed)}</span>
          </div>
        ) : null}
      </Card>

      <Card className="gap-1">
        <CardTitle className="mb-1">5. 同意條款</CardTitle>
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input type="checkbox" name="acceptTerms" aria-describedby="terms-hint" className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
          <span>
            我已閱讀並同意
            <Link href="/terms" target="_blank" className="mx-1 font-bold underline underline-offset-4">
              服務條款
            </Link>
            與
            <Link href="/returns" target="_blank" className="mx-1 font-bold underline underline-offset-4">
              退換貨政策
            </Link>
          </span>
        </label>
        <p id="terms-hint" className="text-[13px] text-muted">
          個人資料的使用方式請見<Link href="/privacy" target="_blank" className="mx-1 underline underline-offset-4">隱私權政策</Link>。
        </p>
      </Card>

      <StickyActionBar>
        {state?.error ? (
          <p role="alert" className="text-sm text-primary-hover">
            {state.error}
            {state.code === 'OUT_OF_STOCK' ? (
              <>
                {' '}
                <Link href="/cart">回購物車調整</Link>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="flex items-baseline justify-between">
          <span className="font-bold">應付</span>
          <strong className="text-2xl text-primary-hover">{formatTWD(quote.total)}</strong>
        </div>
        <SubmitButton className="w-full" disabled={!signedIn || shortages.length > 0 || !slots.some((s) => !s.full)} pendingText="建立訂單中…">
          {signedIn ? '確認訂單並取得轉帳資訊' : '請先完成手機驗證'}
        </SubmitButton>
      </StickyActionBar>
    </form>
  );
}
