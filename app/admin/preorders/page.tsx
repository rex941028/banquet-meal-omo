import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate } from '@/lib/utils';
import { campaignState, PREORDER_RULES, remaining } from '@/lib/preorders/rules';
import { savePreorderCampaign, togglePreorder } from '@/app/actions/preorders';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

/** US-12.1: preorder campaigns with their quotas, and a form for a new one. */
export default async function AdminPreordersPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/preorders');
  const { saved, error } = await searchParams;
  const repo = getRepo();
  const [campaigns, products] = await Promise.all([repo.listPreorderCampaigns({ all: true }), repo.listProducts()]);
  const now = new Date();
  const singles = products.filter((p) => !p.bundleItems);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">年節預購</h1>
        <ul className="list-disc pl-5 text-sm text-muted">
          {PREORDER_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li>
            商品到貨後，請先到
            <Link href="/admin/inventory" className="font-bold underline">
              庫存與批號
            </Link>
            登記數量，門市才能核銷預購訂單；核銷時會扣庫存並記錄批號，召回時才找得到顧客。
          </li>
        </ul>
      </div>
      {saved ? <Notice tone="success">已儲存。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">檔期（{campaigns.length}）</h2>
        <ul className="flex flex-col gap-2">
          {campaigns.map((c) => {
            const state = campaignState(c, now);
            return (
              <li key={c.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {c.title}
                    <Badge tone={state === 'open' ? 'success' : 'neutral'}>
                      {!c.isActive ? '已暫停' : state === 'open' ? '開放中' : state === 'closed' ? '已截止' : '尚未開放'}
                    </Badge>
                  </p>
                  {state === 'closed' ? null : (
                    <form action={togglePreorder}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="active" value={String(!c.isActive)} />
                      <SubmitButton size="sm" variant="secondary" pendingText="…">
                        {c.isActive ? '暫停' : '恢復'}
                      </SubmitButton>
                    </form>
                  )}
                </div>
                <p className="text-[13px] text-muted">
                  {formatDate(c.opensAt)} – {formatDate(c.closesAt)}
                  {c.earlyUntil ? `・早鳥到 ${formatDate(c.earlyUntil)}` : ''}・取貨 {c.pickupFrom} – {c.pickupTo}
                </p>
                <ul className="text-sm">
                  {c.items.map((i) => (
                    <li key={i.slug}>
                      {i.name}・已訂 {i.sold} / {i.quota}
                      {remaining(i) === 0 ? '（額滿）' : ''}
                      {i.earlyPrice !== null ? `・早鳥 NT$${i.earlyPrice}` : ''}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>

      <Card>
        <CardTitle>新增檔期</CardTitle>
        <form action={savePreorderCampaign} className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label htmlFor="title">檔期名稱</Label>
            <Input id="title" name="title" required maxLength={60} placeholder="例：2027 春節年菜預購" />
          </div>
          <div>
            <Label htmlFor="opensOn">開放日</Label>
            <Input id="opensOn" name="opensOn" type="date" required />
          </div>
          <div>
            <Label htmlFor="closesOn">截止日（當天 23:59）</Label>
            <Input id="closesOn" name="closesOn" type="date" required />
          </div>
          <div>
            <Label htmlFor="earlyUntilOn">早鳥價到（可空白）</Label>
            <Input id="earlyUntilOn" name="earlyUntilOn" type="date" />
          </div>
          <div />
          <div>
            <Label htmlFor="pickupFrom">可取貨日起</Label>
            <Input id="pickupFrom" name="pickupFrom" type="date" required />
          </div>
          <div>
            <Label htmlFor="pickupTo">可取貨日迄</Label>
            <Input id="pickupTo" name="pickupTo" type="date" required />
          </div>
          {[0, 1, 2].map((n) => (
            <fieldset key={n} className="grid gap-2 rounded-2xl border border-border p-3 md:col-span-2 md:grid-cols-3">
              <legend className="px-1 text-sm font-bold">商品 {n + 1}{n > 0 ? '（可空白）' : ''}</legend>
              <div>
                <Label htmlFor={`slug${n}`}>商品</Label>
                <Select id={`slug${n}`} name={`slug${n}`} defaultValue="">
                  <option value="">不選</option>
                  {singles.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}（NT${p.price}）
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`early${n}`}>早鳥價（可空白，要低於原價）</Label>
                <Input id={`early${n}`} name={`early${n}`} type="number" min={1} />
              </div>
              <div>
                <Label htmlFor={`quota${n}`}>限量份數</Label>
                <Input id={`quota${n}`} name={`quota${n}`} type="number" min={1} max={9999} defaultValue={50} />
              </div>
            </fieldset>
          ))}
          <div>
            <SubmitButton pendingText="儲存中…">新增檔期</SubmitButton>
          </div>
        </form>
      </Card>
    </>
  );
}
