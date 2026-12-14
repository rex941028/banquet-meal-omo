'use client';
import { useActionState } from 'react';
import { createLot, type FormState } from '@/app/actions/admin';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

export function CreateLotForm({
  products,
  locations,
  defaultExpiresOn,
  defaultInspectedOn,
}: {
  products: { id: string; name: string }[];
  locations: { id: string; name: string }[];
  defaultExpiresOn: string;
  defaultInspectedOn: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(createLot, null);
  return (
    <form action={action} className="flex flex-col gap-3 rounded-[14px] border border-border bg-card p-5">
      <h2 className="text-lg font-bold">新增進貨批號</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <Label htmlFor="lot-product">商品</Label>
          <Select id="lot-product" name="productId" required defaultValue={products[0]?.id ?? ''}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="lot-location">據點</Label>
          <Select id="lot-location" name="locationId" required defaultValue={locations[0]?.id ?? ''}>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="lot-no">批號</Label>
          <Input id="lot-no" name="lotNo" placeholder="例如 FTQ-B01" required />
        </div>
        <div>
          <Label htmlFor="lot-expires">有效期限</Label>
          <Input id="lot-expires" name="expiresOn" type="date" defaultValue={defaultExpiresOn} required />
        </div>
        <div>
          <Label htmlFor="lot-qty">進貨數量</Label>
          <Input id="lot-qty" name="qty" inputMode="numeric" pattern="[1-9]\d*" placeholder="例如 10" required />
        </div>
        <div>
          <Label htmlFor="lot-origin">產地（溯源）</Label>
          <Input id="lot-origin" name="origin" placeholder="例如 台灣嘉義・布袋" />
        </div>
        <div>
          <Label htmlFor="lot-supplier">供應商</Label>
          <Input id="lot-supplier" name="supplier" placeholder="例如 良心水產冷鏈" />
        </div>
        <div>
          <Label htmlFor="lot-inspected">驗收日期</Label>
          <Input id="lot-inspected" name="inspectedOn" type="date" defaultValue={defaultInspectedOn} />
        </div>
      </div>
      <p className="text-[13px] text-muted">新批次入庫會自動記一筆異動紀錄；已過期批號會標示紅牌且不列入前台可售庫存。</p>
      {state ? <Notice tone={state.ok ? 'success' : 'danger'}>{state.message}</Notice> : null}
      <SubmitButton className="self-start" pendingText="新增中…">
        新增進貨批號
      </SubmitButton>
    </form>
  );
}
