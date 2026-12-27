import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate } from '@/lib/utils';
import { describeCouponTerms, describeCouponValue } from '@/lib/coupons/rules';
import { issueCoupon } from '@/app/actions/coupons';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

/** 21.2: coupons handed out to members, and a form to issue a new one. */
export default async function AdminCouponsPage({ searchParams }: { searchParams: Promise<{ issued?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/coupons');
  const { issued, error } = await searchParams;
  const coupons = await getRepo().listCoupons();
  const now = Date.now();

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">優惠券</h1>
        <p className="text-sm text-muted">發給全部會員或指定手機；每位會員同一張券只會拿到一次。一個代碼只能用在一張券；要補發，請填和原本相同的內容。和點數可以併用（暫定，待會館確認）。</p>
      </div>
      {issued !== undefined ? <Notice tone="success">已發出 {issued} 張。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Card>
        <CardTitle>發放優惠券</CardTitle>
        <form action={issueCoupon} className="grid gap-3 md:grid-cols-2">
          <div>
            <Label htmlFor="code">代碼</Label>
            <Input id="code" name="code" required placeholder="例：NEWYEAR200" />
          </div>
          <div>
            <Label htmlFor="title">名稱（會員看到的）</Label>
            <Input id="title" name="title" required maxLength={60} placeholder="例：新春回饋 NT$200" />
          </div>
          <div>
            <Label htmlFor="kind">折扣方式</Label>
            <Select id="kind" name="kind" defaultValue="amount">
              <option value="amount">折固定金額（NT$）</option>
              <option value="percent">打折（填折掉的百分比，10 = 9 折）</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="value">折扣</Label>
            <Input id="value" name="value" type="number" min={1} required />
          </div>
          <div>
            <Label htmlFor="maxDiscount">最多折（打折才需要，可空白）</Label>
            <Input id="maxDiscount" name="maxDiscount" type="number" min={1} />
          </div>
          <div>
            <Label htmlFor="minSubtotal">消費門檻（NT$）</Label>
            <Input id="minSubtotal" name="minSubtotal" type="number" min={0} defaultValue={0} />
          </div>
          <div>
            <Label htmlFor="category">限定分類（空白＝全館）</Label>
            <Input id="category" name="category" maxLength={10} placeholder="例：主菜" />
          </div>
          <div>
            <Label htmlFor="endsOn">到期日</Label>
            <Input id="endsOn" name="endsOn" type="date" required />
          </div>
          <div>
            <Label htmlFor="phone">只發給這支手機（空白＝全部會員）</Label>
            <Input id="phone" name="phone" inputMode="numeric" placeholder="0912345678" />
          </div>
          <div className="flex items-end">
            <SubmitButton pendingText="發放中…">發放</SubmitButton>
          </div>
        </form>
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">已建立的優惠券（{coupons.length}）</h2>
        <ul className="flex flex-col gap-2">
          {coupons.map(({ coupon, issued: n, used }) => (
            <li key={coupon.id} className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-bold">
                  {coupon.title} <span className="text-sm font-normal text-muted">{coupon.code}</span>
                </p>
                <p className="text-sm">
                  {describeCouponValue(coupon)}・{describeCouponTerms(coupon)}
                </p>
                <p className="text-[13px] text-muted">
                  {formatDate(coupon.startsAt)} – {formatDate(coupon.endsAt)}
                  {new Date(coupon.endsAt).getTime() <= now ? '・已過期' : ''}
                </p>
              </div>
              <p className="text-sm">
                已發 {n} 張・已用 {used} 張
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
