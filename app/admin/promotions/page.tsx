import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate } from '@/lib/utils';
import { describePromotion, PROMOTION_KIND_LABEL, PROMOTION_RULES, promotionActive } from '@/lib/promotions/rules';
import { savePromotion, togglePromotion } from '@/app/actions/promotions';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

/** 6.3: automatic cart promotions (spend X off, N items off, spend X get a gift). */
export default async function AdminPromotionsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/promotions');
  const { saved, error } = await searchParams;
  const repo = getRepo();
  const [promotions, products] = await Promise.all([repo.listPromotions({ all: true }), repo.listProducts()]);
  const now = new Date();
  const today = new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">滿額活動</h1>
        <ul className="list-disc pl-5 text-sm text-muted">
          {PROMOTION_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      {saved ? <Notice tone="success">已儲存。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Card>
        <CardTitle>新增活動</CardTitle>
        <form action={savePromotion} className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label htmlFor="title">活動名稱（顧客看到的）</Label>
            <Input id="title" name="title" required maxLength={60} placeholder="例：年菜滿 NT$5,000 折 NT$300" />
          </div>
          <div>
            <Label htmlFor="kind">類型</Label>
            <Select id="kind" name="kind" defaultValue="spend_off">
              <option value="spend_off">滿額折（門檻是金額）</option>
              <option value="qty_off">滿件折（門檻是件數）</option>
              <option value="spend_gift">滿額贈（門檻是金額）</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="threshold">門檻（NT$ 或件數）</Label>
            <Input id="threshold" name="threshold" type="number" min={1} required />
          </div>
          <div>
            <Label htmlFor="value">折抵金額（NT$，滿額贈免填）</Label>
            <Input id="value" name="value" type="number" min={0} defaultValue={0} />
          </div>
          <div>
            <Label htmlFor="category">適用分類（空白＝全館）</Label>
            <Input id="category" name="category" maxLength={10} placeholder="例：湯品" />
          </div>
          <div>
            <Label htmlFor="giftSlug">贈品（滿額贈才需要）</Label>
            <Select id="giftSlug" name="giftSlug" defaultValue="">
              <option value="">不送贈品</option>
              {products.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}（門市剩 {p.available}）
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="giftQty">每筆送幾份</Label>
            <Input id="giftQty" name="giftQty" type="number" min={1} max={10} defaultValue={1} />
          </div>
          <div>
            <Label htmlFor="startsOn">開始日</Label>
            <Input id="startsOn" name="startsOn" type="date" required defaultValue={today} />
          </div>
          <div>
            <Label htmlFor="endsOn">結束日</Label>
            <Input id="endsOn" name="endsOn" type="date" required />
          </div>
          <div className="flex items-end">
            <SubmitButton pendingText="儲存中…">新增活動</SubmitButton>
          </div>
        </form>
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">活動列表（{promotions.length}）</h2>
        <ul className="flex flex-col gap-2">
          {promotions.map((p) => {
            const running = promotionActive(p, now);
            const ended = new Date(p.endsAt) <= now;
            return (
              <li key={p.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {p.title}
                    <Badge tone={running ? 'success' : 'neutral'}>{running ? '進行中' : ended ? '已結束' : p.isActive ? '尚未開始' : '已暫停'}</Badge>
                  </p>
                  <p className="text-sm">
                    {PROMOTION_KIND_LABEL[p.kind]}・{describePromotion(p)}
                  </p>
                  <p className="text-[13px] text-muted">
                    {formatDate(p.startsAt)} – {formatDate(p.endsAt)}
                  </p>
                </div>
                {ended ? null : (
                  <form action={togglePromotion}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="active" value={String(!p.isActive)} />
                    <SubmitButton size="sm" variant="secondary" pendingText="…">
                      {p.isActive ? '暫停' : '恢復'}
                    </SubmitButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
