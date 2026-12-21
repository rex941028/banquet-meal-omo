'use client';
import { useActionState, useState } from 'react';
import { submitGiftRequest, type GiftFormState } from '@/app/actions/gifts';
import { checkGiftQty } from '@/lib/gifts/rules';
import { formatTWD } from '@/lib/utils';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

/** US-07.2 / US-07.3: quantity with a live subtotal, handover date and contact, sent as a request. */
export function GiftRequestForm({
  slug,
  unitPrice,
  minOrderQty,
  supply,
  earliest,
  latest,
}: {
  slug: string;
  unitPrice: number;
  minOrderQty: number;
  supply: number;
  earliest: string;
  latest: string;
}) {
  const [state, action] = useActionState<GiftFormState, FormData>(submitGiftRequest, null);
  const [requestKey] = useState(() => crypto.randomUUID());
  const [qty, setQty] = useState(String(minOrderQty));
  const qtyProblem = checkGiftQty(qty, minOrderQty, supply);
  const subtotal = qtyProblem ? null : Number(qty) * unitPrice;

  if (state?.ok) {
    return (
      <Notice tone="success" title={`已送出需求 ${state.number}`}>
        {state.qty} 盒・小計 {formatTWD(state.subtotal)}・交貨日期 {state.wantedOn}（門市自取）。狀態：待會館確認。會館會用電話和你確認，確認後再轉帳，不需要線上付款。
      </Notice>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="productSlug" value={slug} />
      <Card>
        <CardTitle>1. 數量</CardTitle>
        <div>
          <Label htmlFor="qty">盒數（最少 {minOrderQty} 盒，目前最多可供應 {supply} 盒）</Label>
          <Input id="qty" name="qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} aria-invalid={Boolean(qtyProblem)} required />
        </div>
        {qtyProblem ? <p className="text-sm text-primary-hover">{qtyProblem.message}</p> : <p className="font-bold">小計 {formatTWD(subtotal!)}</p>}
      </Card>
      <Card>
        <CardTitle>2. 交貨日期</CardTitle>
        <div>
          <Label htmlFor="wantedOn">在會館門市取貨的日期（{earliest} 起）</Label>
          <Input id="wantedOn" name="wantedOn" type="date" min={earliest} max={latest} required />
        </div>
      </Card>
      <Card>
        <CardTitle>3. 聯絡資料</CardTitle>
        <div>
          <Label htmlFor="contactName">聯絡人</Label>
          <Input id="contactName" name="contactName" maxLength={40} required />
        </div>
        <div>
          <Label htmlFor="contactPhone">手機</Label>
          <Input id="contactPhone" name="contactPhone" inputMode="numeric" pattern="09[0-9]{8}" maxLength={10} required placeholder="0912345678" />
        </div>
        <div>
          <Label htmlFor="note">備註（婚宴日期、要不要附小卡…）</Label>
          <Textarea id="note" name="note" maxLength={300} rows={3} />
        </div>
      </Card>
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-primary-hover">
          {state.message}
        </p>
      ) : null}
      <SubmitButton disabled={Boolean(qtyProblem)} pendingText="送出中…">
        送出訂購需求
      </SubmitButton>
      <p className="text-[13px] text-muted">送出後由會館人工確認數量與日期，確認後才需要轉帳。</p>
    </form>
  );
}
