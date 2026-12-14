import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { isDemo, isPaymentMock } from '@/lib/env';
import { buildCheckoutForm } from '@/lib/payments/ecpay/payment';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { simulatePayment } from '@/app/actions/demo';
import { buttonClass } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { SubmitButton } from '@/components/common/submit-button';
import { EcpayRedirect } from '@/components/features/checkout/ecpay-redirect';
import { TransferCountdown } from '@/components/features/checkout/transfer-countdown';

export const metadata: Metadata = { title: '轉帳付款' };

export default async function PayPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order: id } = await searchParams;
  const member = await getSession();
  if (!member) redirect('/login?next=/account');
  const order = id ? await getRepo().getOrder(id) : null;
  if (!order || order.memberId !== member.id) notFound();
  if (order.status !== 'pending_payment') redirect(`/checkout/result?order=${order.id}`);

  if (order.paymentMethod === 'bank_transfer') {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <Card className="gap-4 p-6">
          <div className="flex flex-col gap-1 text-center">
            <span className="mx-auto rounded-full bg-primary-soft px-3 py-0.5 text-xs font-bold text-primary-hover">
              待轉帳確認（保留 24 小時）
            </span>
            <h1 className="font-serif text-2xl font-bold">訂單 {order.number} 已成立</h1>
            <p className="text-sm text-muted">商品已為你保留，請於 24 小時內完成銀行轉帳。</p>
            <strong className="mt-1 text-3xl text-primary-hover">{formatTWD(order.total)}</strong>
          </div>

          {order.expiresAt ? <TransferCountdown expiresAt={order.expiresAt} /> : null}

          <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-subtle/60 p-4 text-sm">
            <CardTitle className="text-base">匯款帳戶資訊</CardTitle>
            <p>銀行代碼：<strong>012 台北富邦銀行</strong></p>
            <p>轉帳帳號：<strong className="font-mono">8212-0000-1688-88</strong></p>
            <p>戶名：<strong>喜宴好味會館股份有限公司</strong></p>
            <p className="text-xs text-muted">轉帳後由門市人員核對入帳；確認後{order.fulfillment === 'pickup' ? '系統將發放取貨憑證至「我的票夾」' : '隨即安排冷凍宅配出貨'}。</p>
          </div>

          <div className="flex flex-col gap-2">
            <Link href={`/account/orders/${order.id}`} className={buttonClass('primary', 'md', 'w-full')}>
              前往訂單明細查看狀態
            </Link>
            <Link href="/account/wallet" className={buttonClass('secondary', 'md', 'w-full')}>
              前往我的票夾
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (!isPaymentMock()) {
    const form = buildCheckoutForm(order);
    return (
      <Card className="items-center py-10 text-center">
        <EcpayRedirect action={form.action} fields={form.fields} />
      </Card>
    );
  }

  return (
    <Card className="items-center gap-4 py-8 text-center">
      <span className="rounded-md bg-subtle px-2 py-0.5 text-xs text-muted">
        {isDemo() ? '展示模式：正式環境會導向綠界付款頁' : '模擬付款模式：付款結果將直接寫入資料庫（未串接綠界）'}
      </span>
      <p className="text-muted">
        訂單 {order.number} 已建立，商品保留到
        <br />
        {order.expiresAt ? formatDateTime(order.expiresAt) : ''}
      </p>
      <strong className="text-3xl">{formatTWD(order.total)}</strong>
      <div className="flex w-full max-w-sm flex-col gap-2.5">
        <form action={simulatePayment}>
          <input type="hidden" name="orderId" value={order.id} />
          <input type="hidden" name="outcome" value="success" />
          <SubmitButton className="w-full" pendingText="付款中…">
            模擬付款成功
          </SubmitButton>
        </form>
        <form action={simulatePayment}>
          <input type="hidden" name="orderId" value={order.id} />
          <input type="hidden" name="outcome" value="fail" />
          <SubmitButton variant="secondary" className="w-full">
            模擬付款失敗
          </SubmitButton>
        </form>
      </div>
    </Card>
  );
}
