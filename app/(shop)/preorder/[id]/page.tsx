import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/data';
import { getSession } from '@/lib/auth/session';
import { isDemo } from '@/lib/env';
import { formatDate, formatTWD, maskPhone } from '@/lib/utils';
import { campaignState, closesIn, earlyBird, pickupDates, PREORDER_RULES, preorderPrice, remaining } from '@/lib/preorders/rules';
import { placePreorder } from '@/app/actions/preorders';
import { Card, CardTitle } from '@/components/ui/card';
import { Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { SubmitButton } from '@/components/common/submit-button';
import { OtpForm } from '@/components/features/account/otp-form';
import { InvoiceFields } from '@/components/features/checkout/invoice-fields';

export const metadata: Metadata = { title: '預購' };

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
const dateLabel = (d: string) => `${d.slice(5).replace('-', '/')}（${WEEKDAY[new Date(`${d}T12:00:00+08:00`).getUTCDay()]}）`;

/** US-12.1: choose quantities and a pickup date, then pay by transfer. */
export default async function PreorderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const [campaign, member] = await Promise.all([getRepo().getPreorderCampaign(id), getSession()]);
  if (!campaign) notFound();
  const now = new Date();
  const state = campaignState(campaign, now);
  const dates = pickupDates(campaign, now);
  const closed = state !== 'open';
  const allFull = campaign.items.every((i) => remaining(i) <= 0);

  return (
    <>
      <Breadcrumbs trail={[{ label: '年節預購', href: '/preorder' }, { label: campaign.title }]} />
      <h1 className="text-[28px] leading-tight">{campaign.title}</h1>
      <p className="text-[15px]">
        <strong className="text-primary-hover">{state === 'open' ? closesIn(campaign.closesAt, now) : state === 'closed' ? '預購已截止' : '尚未開放'}</strong>
        <span className="text-muted">・截止 {formatDate(campaign.closesAt)}</span>
        {state === 'open' && earlyBird(campaign, now) ? <span className="text-muted">・早鳥價到 {formatDate(campaign.earlyUntil!)}</span> : null}
      </p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {closed ? <Notice tone="warning">{state === 'closed' ? '這個檔期已截止，不能再預購。' : '這個檔期還沒開放。'}</Notice> : null}
      {!closed && allFull ? <Notice tone="warning">這個檔期已全部額滿。</Notice> : null}

      <Card>
        <CardTitle>1. 手機驗證</CardTitle>
        {member ? <p>已驗證 {maskPhone(member.phone)}</p> : <OtpForm demo={isDemo()} />}
      </Card>

      <form action={placePreorder} className="flex flex-col gap-4">
        <input type="hidden" name="campaignId" value={campaign.id} />
        <Card aria-label="預購商品">
          <CardTitle>2. 選擇份數</CardTitle>
          <ul className="flex flex-col gap-3">
            {campaign.items.map((i) => {
              const left = remaining(i);
              const price = preorderPrice(i, campaign, now);
              return (
                <li key={i.slug} className="flex items-center justify-between gap-2">
                  <label htmlFor={`qty_${i.slug}`} className="text-[15px]">
                    <Link href={`/products/${i.slug}`}>{i.name}</Link>
                    <span className="block text-[13px] text-muted">
                      {price < i.price ? `早鳥價 ${formatTWD(price)}（原價 ${formatTWD(i.price)}）` : formatTWD(price)}・
                      {left > 0 ? `剩 ${left} 份` : '已額滿'}
                    </span>
                  </label>
                  <Select id={`qty_${i.slug}`} name={`qty_${i.slug}`} defaultValue="0" className="w-20" disabled={closed || left <= 0}>
                    {Array.from({ length: Math.min(left, 10) + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardTitle>3. 取貨日</CardTitle>
          <div>
            <Label htmlFor="pickupOn">到門市取貨的日期</Label>
            <Select id="pickupOn" name="pickupOn" defaultValue="" disabled={closed} required>
              <option value="" disabled>
                請選擇
              </option>
              {dates.map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d)}
                </option>
              ))}
            </Select>
          </div>
          <p className="text-[13px] text-muted">取貨期限從這天起算 5 天；期限前一天會提醒你。</p>
        </Card>

        <Card>
          <CardTitle>4. 電子發票</CardTitle>
          <InvoiceFields />
        </Card>

        <Card className="gap-1">
          <CardTitle className="mb-1">5. 同意條款</CardTitle>
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" name="acceptTerms" className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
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
          <ul className="list-disc pl-5 text-[13px] text-muted">
            {PREORDER_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Card>

        <SubmitButton className="w-full" disabled={!member || closed || allFull} pendingText="建立預購中…">
          {closed ? (state === 'closed' ? '已截止' : '尚未開放') : allFull ? '已額滿' : member ? '確認預購並取得轉帳資訊' : '請先完成手機驗證'}
        </SubmitButton>
      </form>
    </>
  );
}
