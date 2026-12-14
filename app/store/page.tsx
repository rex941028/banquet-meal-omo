import Link from 'next/link';
import { requireRole } from '@/lib/auth/session';
import { getRepo } from '@/lib/data';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import { isTransferOverdue } from '@/lib/vouchers/rules';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { cancelTransferAction, confirmPickup, confirmTransferAction } from '@/app/actions/store';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';
import { IconAlert, IconCheck, IconScan, IconX } from '@/components/common/icons';
import { ScanInput } from '@/components/features/store/scan-input';

type Search = { code?: string; result?: string; invalid?: string; transferMsg?: string };

/** US-6.2 / 31.2 / 31.3 / 33.2: pending transfer confirmation & atomic voucher redemption. */
export default async function StorePickupPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireRole(['staff', 'admin'], '/store');
  const { code, result, invalid, transferMsg } = await searchParams;
  const repo = getRepo();
  const storeId = resolveStoreLocationId(await repo.listLocations());
  const [queue, pendingTransfers, lookup] = await Promise.all([
    repo.listPickupQueue(storeId),
    repo.listPendingTransfers(),
    code ? repo.lookupPickup(code, storeId) : Promise.resolve(null),
  ]);
  const waiting = queue.filter((q) => q.order.status === 'ready_for_pickup');

  let panel: React.ReactNode;
  if (result === 'redeemed' && lookup && lookup.status !== 'not_found') {
    panel = (
      <section role="status" className="flex min-h-80 flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card p-8 text-center">
        <span className="flex size-[72px] items-center justify-center rounded-full bg-success-soft text-success">
          <IconCheck size={36} />
        </span>
        <p className="text-2xl font-bold">核銷完成</p>
        <p className="text-muted">
          訂單 {lookup.order?.number} 已完成溫控與批號綁定交貨，門市實體庫存已扣除、憑證已失效。
        </p>
        <Link href="/store" className={buttonClass('primary', 'lg')}>
          掃下一位
        </Link>
      </section>
    );
  } else if (lookup?.status === 'ok') {
    const lots = lookup.availableLots ?? [];
    const errorBanner =
      result === 'invalid_temp'
        ? '請勾選「確認 −18°C 溫控檢核通過」才能完成核銷。'
        : result === 'invalid_lot'
          ? '請選擇有效的門市未過期生產批號。'
          : null;

    panel = (
      <section role="status" className="flex min-h-80 flex-col gap-4 rounded-2xl bg-success p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-3 text-3xl font-bold">
            <IconCheck size={44} />
            可取貨（取貨憑證）
          </p>
          <span className="rounded-full bg-white/20 px-3 py-1 text-sm font-bold">
            {lookup.voucher?.code ?? `PK-${lookup.order.pickupToken}`}
          </span>
        </div>
        <p className="text-lg">
          訂單 {lookup.order.number}・時段：{lookup.voucher?.slotLabel ?? '門市營業時間內'}
        </p>
        {errorBanner ? (
          <p role="alert" className="rounded-xl bg-primary-soft px-4 py-2.5 text-sm font-bold text-primary-hover">
            {errorBanner}
          </p>
        ) : null}
        <ul className="flex flex-col gap-1.5 rounded-xl bg-white px-5 py-4 text-lg text-foreground">
          {lookup.order.items.map((i) => (
            <li key={i.productId} className="flex justify-between">
              <span>{i.name}</span>
              <strong>× {i.qty}</strong>
            </li>
          ))}
        </ul>

        <form action={confirmPickup} className="mt-auto flex flex-col gap-3 rounded-xl bg-white/95 p-4 text-foreground">
          <input type="hidden" name="code" value={code} />
          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-bold">
            <input type="checkbox" name="tempOk" required className="size-5 accent-[var(--success)]" />
            確認 −18°C 溫控檢核通過（冷凍保存狀態正常）
          </label>
          <div className="flex flex-col gap-1">
            <label htmlFor="lotNo" className="text-xs font-bold text-muted">
              登錄出貨生產批號（僅顯示本門市未過期有效批號）
            </label>
            {lots.length > 0 ? (
              <Select id="lotNo" name="lotNo" required defaultValue={lots[0]?.lotNo ?? ''}>
                {lots.map((l) => (
                  <option key={l.lotNo} value={l.lotNo}>
                    {l.lotNo}（效期 {l.expiresOn}・庫存 {l.qty}）
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-sm font-bold text-primary-hover">目前找不到符合商品的門市有效批號，無法核銷</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton size="lg" className="flex-1 bg-success text-white hover:bg-success/90" disabled={lots.length === 0} pendingText="核銷中…">
              已交給顧客，完成核銷
            </SubmitButton>
            <Link href="/store" className={buttonClass('secondary', 'lg')}>
              取消
            </Link>
          </div>
        </form>
      </section>
    );
  } else if (lookup?.status === 'already') {
    panel = (
      <section role="status" className="flex min-h-80 flex-col gap-4 rounded-2xl border-2 border-[#c98a00] bg-warning-soft p-7">
        <p className="flex items-center gap-4 text-4xl font-bold text-warning">
          <IconAlert size={52} />
          此訂單已取貨
        </p>
        <p className="text-xl">
          已於 {lookup.order.pickedUpAt ? formatDateTime(lookup.order.pickedUpAt) : ''} 核銷
          {lookup.order.boundLotNo ? `（批號 ${lookup.order.boundLotNo}）` : ''}，不會重複扣庫存。
        </p>
        <p className="text-muted">若顧客表示沒有拿到商品，請聯絡店長查看核銷紀錄。</p>
        <Link href="/store" className={buttonClass('primary', 'lg', 'mt-auto self-start')}>
          掃下一位
        </Link>
      </section>
    );
  } else if (code || invalid) {
    const isWrongStore = lookup?.status === 'wrong_store';
    const isExpired = lookup?.status === 'expired';
    const notReady = lookup?.status === 'not_ready';
    const isRefunded = notReady && lookup.order.status === 'refunded';

    panel = (
      <section role="alert" className="flex min-h-80 flex-col gap-4 rounded-2xl border-2 border-primary bg-primary-soft p-7">
        <p className="flex items-center gap-4 text-3xl font-bold text-primary-hover">
          <IconX size={48} />
          {isWrongStore
            ? '核銷分店不符'
            : isExpired
              ? '此憑證已逾期或作廢'
              : isRefunded
                ? '此訂單已退款'
                : notReady
                  ? '訂單尚未確認入帳'
                  : '查無此憑證或訂單'}
        </p>
        <p className="text-lg">
          {invalid
            ? '憑證碼格式為 PK-123456 或 6 位數字，請重新掃描或輸入。'
            : isWrongStore
              ? '這張憑證指定於其他分店取貨，本門市不可核銷扣庫存。'
              : isExpired
                ? '此憑證已超過有效期限或已作廢，不可核銷交貨。'
                : isRefunded
                  ? '這筆訂單已辦理退款，不可交貨。'
                  : notReady
                    ? '這筆訂單尚未完成轉帳確認入帳，請先於下方「待確認轉帳訂單」核對。'
                    : '查無對應憑證或取貨碼輸入錯誤。'}
        </p>
        <Link href="/store" className={buttonClass('primary', 'lg', 'mt-auto self-start')}>
          重新掃描
        </Link>
      </section>
    );
  } else {
    panel = (
      <section className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-input bg-card p-8 text-center">
        <IconScan size={80} className="text-muted" />
        <p className="text-xl font-bold">掃描顧客票夾 QR 或輸入憑證碼（自動辨識類型）</p>
        <ScanInput />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {transferMsg ? <Notice tone="success">{transferMsg}</Notice> : null}

      <div className="flex flex-col gap-5 lg:flex-row-reverse lg:items-start">
        <aside className="flex flex-col gap-2 lg:w-80 lg:shrink-0">
          <h2 className="flex items-baseline justify-between text-[17px] font-bold">
            今日待取貨 <span className="text-sm font-normal text-muted">還有 {waiting.length} 筆</span>
          </h2>
          {queue.length === 0 ? <p className="text-sm text-muted">目前沒有自取訂單。</p> : null}
          <ul className="flex flex-col gap-2">
            {queue.map(({ order, customerName }) => (
              <li key={order.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
                <div className="min-w-0">
                  <p className="font-bold">{customerName}</p>
                  <p className="truncate text-[13px] text-muted">
                    PK-{order.pickupToken}・{order.items.map((i) => `${i.name}${i.qty > 1 ? ` × ${i.qty}` : ''}`).join('、')}
                  </p>
                </div>
                <span className={order.status === 'picked_up' ? 'text-[13px] font-bold text-success' : 'text-[13px] font-bold text-primary-hover'}>
                  {order.status === 'picked_up' ? '已取貨' : '待取貨'}
                </span>
              </li>
            ))}
          </ul>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <h1 className="text-2xl font-bold">票券掃碼與核銷交貨</h1>
          {panel}
        </div>
      </div>

      <section aria-labelledby="pending-transfers" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pending-transfers" className="text-xl font-bold">
            待確認轉帳訂單（{pendingTransfers.length} 筆）
          </h2>
          <p className="text-xs text-muted">
            期限內確認入帳後將發放取貨憑證（自取單核銷時才扣實體庫存）；超過 24 小時不自動取消，待門市確認。
          </p>
        </div>

        {pendingTransfers.length === 0 ? (
          <Card className="py-6 text-center text-sm text-muted">目前沒有等待確認入帳的轉帳訂單。</Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pendingTransfers.map(({ order, customerName }) => {
              const overdue = isTransferOverdue(order.expiresAt);
              return (
                <Card key={order.id} className="gap-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-foreground">
                        {order.number}・{customerName}
                      </p>
                      <p className="text-xs text-muted">
                        {order.fulfillment === 'pickup' ? '會館門市自取' : '冷凍宅配'}・{formatTWD(order.total)}
                      </p>
                    </div>
                    {overdue ? <Badge tone="danger">已超過 24 小時（待確認）</Badge> : <Badge tone="warning">待轉帳確認</Badge>}
                  </div>
                  <p className="text-xs text-muted">
                    {order.items.map((i) => `${i.name} × ${i.qty}`).join('、')}
                    {order.expiresAt ? `｜期限：${formatDateTime(order.expiresAt)}` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    {!overdue ? (
                      <form action={confirmTransferAction}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <SubmitButton variant="primary" size="sm" pendingText="確認中…">
                          確認入帳並發券
                        </SubmitButton>
                      </form>
                    ) : null}
                    <form action={cancelTransferAction}>
                      <input type="hidden" name="orderId" value={order.id} />
                      <SubmitButton variant="secondary" size="sm" pendingText="取消中…">
                        確認取消（釋放保留）
                      </SubmitButton>
                    </form>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
