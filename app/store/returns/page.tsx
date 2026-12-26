import { randomUUID } from 'node:crypto';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/utils';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/orders/status';
import { CONDITION_LABEL, DISPOSITION_LABEL, STORAGE_TYPE_LABEL, conditionsFor } from '@/lib/returns/rules';
import { registerReturn } from '@/app/actions/store';
import type { RegisterReturnErrorCode } from '@/types/contracts';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

type Search = { number?: string; result?: string; slug?: string };

const RESULT_TEXT: Record<'ok' | 'already' | RegisterReturnErrorCode, { tone: 'success' | 'danger'; text: string }> = {
  ok: { tone: 'success', text: '已登錄退貨。冷凍品與不合格品已轉入食安檢驗／報廢池，合格品已回補庫存。' },
  already: { tone: 'success', text: '這筆退貨先前已登錄，沒有重複處理。' },
  NOT_FOUND: { tone: 'danger', text: '找不到這筆訂單。' },
  INVALID: { tone: 'danger', text: '表單資料不完整，請重新整理後再送出。' },
  REASON_REQUIRED: { tone: 'danger', text: '請填寫退貨原因。' },
  NOT_RETURNABLE: { tone: 'danger', text: '只有已取貨、且還有商品未退的訂單可以退貨。' },
  NOT_IN_ORDER: { tone: 'danger', text: '退貨商品不在這筆訂單裡。' },
  QTY_EXCEEDED: { tone: 'danger', text: '退貨數量超過可退數量。' },
  DISPOSITION_NOT_ALLOWED: { tone: 'danger', text: '這項商品不能回補庫存：冷凍品一律轉入食安檢驗／報廢池，常溫禮盒要未拆封、實體小物要完好。' },
  EMPTY: { tone: 'danger', text: '請至少選擇一項退貨商品。' },
};

/** Spec 31.4: store staff register a return; how each item is handled depends on its storage type. */
export default async function StoreReturnsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireRole(['staff', 'admin'], '/store/returns');
  const { number, result } = await searchParams;
  const found = number ? await getRepo().findOrderForReturn(number) : null;
  const notice = result ? RESULT_TEXT[result as keyof typeof RESULT_TEXT] : undefined;
  const open = found?.lines.filter((l) => l.bought > l.returned) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold">退貨登錄</h1>
        <p className="text-sm text-muted">冷凍品只能轉入食安檢驗／報廢池；常溫禮盒未拆封、實體小物完好才可以回補庫存。送出後紀錄不能修改。</p>
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/store/returns">
        <div className="min-w-0 flex-1">
          <Label htmlFor="number">訂單編號</Label>
          <Input id="number" name="number" defaultValue={number} placeholder="例如 BM202612190001" autoComplete="off" required />
        </div>
        <SubmitButton variant="secondary">查詢</SubmitButton>
      </form>

      {notice ? (
        <Notice tone={notice.tone} title={notice.tone === 'success' ? '完成' : '沒有登錄'}>
          {notice.text}
        </Notice>
      ) : null}

      {number && !found ? <Notice tone="danger">查無訂單 {number}，請確認編號。</Notice> : null}

      {found ? (
        <section className="flex flex-col gap-4 rounded-[14px] border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              {found.order.number}・{found.customerName}
            </p>
            <Badge tone={STATUS_TONE[found.order.status]}>{STATUS_LABEL[found.order.status]}</Badge>
          </div>

          {found.order.status === 'picked_up' && open.length > 0 ? (
            <form action={registerReturn} className="flex flex-col gap-4">
              <input type="hidden" name="orderId" value={found.order.id} />
              <input type="hidden" name="orderNumber" value={found.order.number} />
              <input type="hidden" name="requestKey" value={randomUUID()} />
              <ul className="flex flex-col gap-3">
                {open.map((l) => {
                  const left = l.bought - l.returned;
                  const conditions = conditionsFor(l.storageType);
                  return (
                    <li key={l.productId} className="flex flex-col gap-2 rounded-xl border border-border p-3">
                      <p className="flex flex-wrap items-baseline justify-between gap-2">
                        <strong>{l.name}</strong>
                        <span className="text-sm text-muted">
                          {STORAGE_TYPE_LABEL[l.storageType]}・買 {l.bought}、已退 {l.returned}
                        </span>
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <Label htmlFor={`qty_${l.slug}`}>退貨數量（最多 {left}）</Label>
                          <Input id={`qty_${l.slug}`} name={`qty_${l.slug}`} type="number" inputMode="numeric" min={0} max={left} step={1} defaultValue={0} />
                        </div>
                        <div>
                          <Label htmlFor={`condition_${l.slug}`}>檢查結果</Label>
                          <Select id={`condition_${l.slug}`} name={`condition_${l.slug}`} defaultValue={conditions[0]}>
                            {conditions.map((c) => (
                              <option key={c} value={c}>
                                {CONDITION_LABEL[c]}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div>
                          <Label htmlFor={`disposition_${l.slug}`}>處理方式</Label>
                          <Select id={`disposition_${l.slug}`} name={`disposition_${l.slug}`} defaultValue="quarantine">
                            <option value="quarantine">{DISPOSITION_LABEL.quarantine}</option>
                            {l.storageType !== 'frozen' ? <option value="restock">{DISPOSITION_LABEL.restock}</option> : null}
                          </Select>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div>
                <Label htmlFor="reason">退貨原因（必填）</Label>
                <Textarea id="reason" name="reason" maxLength={200} required placeholder="例如：顧客反映包裝破損" />
              </div>
              <SubmitButton pendingText="登錄中…">登錄退貨</SubmitButton>
            </form>
          ) : (
            <p className="text-sm text-muted">這筆訂單目前不能退貨：只有已取貨、且還有商品未退的訂單可以登錄。</p>
          )}

          {found.returns.length ? (
            <div className="flex flex-col gap-2">
              <h2 className="font-bold">退貨紀錄</h2>
              <ul className="flex flex-col gap-2">
                {found.returns.map((r) => (
                  <li key={r.id} className="rounded-xl border border-border p-3 text-sm">
                    <p>
                      {formatDateTime(r.createdAt)}・{r.handledBy}・{r.reason}
                    </p>
                    <p className="text-muted">
                      {r.items.map((i) => `${i.name} × ${i.qty}（${DISPOSITION_LABEL[i.disposition]}）`).join('、')}
                    </p>
                    {r.pointsRefunded || r.pointsClawedBack ? (
                      <p className="text-muted">
                        退回折抵 {r.pointsRefunded} 點、扣回累積 {r.pointsClawedBack} 點
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
