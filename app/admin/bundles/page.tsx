import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatTWD } from '@/lib/utils';
import { ADDON_RULES } from '@/lib/bundles/rules';
import { saveAddonOffer } from '@/app/actions/addons';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

/** US-12.2: bundles with the stock their components allow, and checkout add-on offers. */
export default async function AdminBundlesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/bundles');
  const { saved, error } = await searchParams;
  const repo = getRepo();
  const [products, offers] = await Promise.all([repo.listProducts(), repo.listAddonOffers({ all: true })]);
  const bundles = products.filter((p) => p.bundleItems);
  const singles = products.filter((p) => !p.bundleItems);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">組合套餐與加購</h1>
        <p className="text-sm text-muted">組合的庫存依組成商品計算，任一項不足就顯示售完；下單時保留的是各組成商品。</p>
      </div>
      {saved ? <Notice tone="success">已儲存。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">組合套餐（{bundles.length}）</h2>
        <ul className="flex flex-col gap-2">
          {bundles.map((b) => {
            const sum = b.bundleItems!.reduce((n, i) => n + (products.find((p) => p.id === i.productId)?.price ?? 0) * i.qty, 0);
            return (
              <li key={b.slug} className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-4">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  <Link href={`/products/${b.slug}`}>{b.name}</Link>
                  <Badge tone={b.available > 0 ? 'success' : 'danger'}>{b.available > 0 ? `可訂 ${b.available} 組` : '已售完'}</Badge>
                </p>
                <p className="text-sm">
                  組合價 {formatTWD(b.price)}・單買合計 {formatTWD(sum)}
                </p>
                <p className="text-[13px] text-muted">
                  {b.bundleItems!.map((i) => `${i.name} × ${i.qty}（門市剩 ${products.find((p) => p.id === i.productId)?.available ?? 0}）`).join('、')}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <Card>
        <CardTitle>加購品</CardTitle>
        <ul className="list-disc pl-5 text-[13px] text-muted">
          {ADDON_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <ul className="flex flex-col divide-y divide-border">
          {offers.map((o) => (
            <li key={o.slug}>
              <form action={saveAddonOffer} className="flex flex-wrap items-end gap-2 py-2">
                <input type="hidden" name="slug" value={o.slug} />
                <p className="min-w-40 flex-1 text-[15px]">
                  {o.name}
                  <span className="block text-[13px] text-muted">原價 {formatTWD(o.price)}</span>
                </p>
                <div>
                  <Label htmlFor={`price-${o.slug}`}>加購價</Label>
                  <Input id={`price-${o.slug}`} name="addonPrice" type="number" min={1} defaultValue={o.addonPrice} className="w-24" />
                </div>
                <div>
                  <Label htmlFor={`max-${o.slug}`}>每單上限</Label>
                  <Input id={`max-${o.slug}`} name="maxQty" type="number" min={1} max={10} defaultValue={o.maxQty} className="w-20" />
                </div>
                <div>
                  <Label htmlFor={`active-${o.slug}`}>狀態</Label>
                  <Select id={`active-${o.slug}`} name="active" defaultValue={String(o.isActive)}>
                    <option value="true">提供中</option>
                    <option value="false">暫停</option>
                  </Select>
                </div>
                <SubmitButton size="sm" variant="secondary" pendingText="…">
                  儲存
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        <form action={saveAddonOffer} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <div className="min-w-40 flex-1">
            <Label htmlFor="new-slug">新增加購品</Label>
            <Select id="new-slug" name="slug" defaultValue="">
              <option value="">選擇商品</option>
              {singles
                .filter((p) => !offers.some((o) => o.slug === p.slug))
                .map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}（{formatTWD(p.price)}）
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="new-price">加購價</Label>
            <Input id="new-price" name="addonPrice" type="number" min={1} required className="w-24" />
          </div>
          <div>
            <Label htmlFor="new-max">每單上限</Label>
            <Input id="new-max" name="maxQty" type="number" min={1} max={10} defaultValue={1} className="w-20" />
          </div>
          <SubmitButton size="sm" pendingText="…">
            新增
          </SubmitButton>
        </form>
      </Card>
    </>
  );
}
