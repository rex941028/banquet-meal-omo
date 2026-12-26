import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/utils';
import { recallLot } from '@/app/actions/recalls';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { buttonClass } from '@/components/ui/button';
import { SubmitButton } from '@/components/common/submit-button';
import type { LotRecall } from '@/types/domain';

function RecallSummary({ recall }: { recall: LotRecall }) {
  return (
    <p className="text-sm">
      {`${formatDateTime(recall.createdAt)} 由 ${recall.recalledByName} 召回，原因：${recall.reason}。已通知 ${recall.membersNotified} 位會員（${recall.ordersCount} 筆訂單），未取貨訂單改用其他批號 ${recall.reservationsMoved} 筆${recall.ordersShort > 0 ? `，${recall.ordersShort} 筆訂單缺貨待門市聯絡` : ''}。`}
    </p>
  );
}

/** US-13.2 (#96): look up a lot number, see who picked it up, and recall it once. */
export default async function AdminRecallsPage({
  searchParams,
}: {
  searchParams: Promise<{ lot?: string; error?: string; done?: string; already?: string }>;
}) {
  await requireRole(['admin'], '/admin/recalls');
  const { lot = '', error, done, already } = await searchParams;
  const repo = getRepo();
  const query = lot.trim();
  const [preview, recalls] = await Promise.all([query ? repo.previewLotRecall(query) : Promise.resolve(null), repo.listLotRecalls()]);
  const empty = query !== '' && (!preview || preview.orders.length === 0);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">批號召回</h1>
        <p className="text-sm text-muted">
          輸入批號查詢哪些訂單已取貨。確認召回後，這個批號停止出貨，未取貨的訂單會改用同門市其他批號，已取貨的會員每人收到一則會員中心通知。同一批號只能召回一次，記錄不能修改。
        </p>
      </div>
      {done ? <Notice tone="success">已召回，並通知已取貨的會員。</Notice> : null}
      {already ? <Notice tone="warning">這個批號先前已召回，沒有重複通知。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <form method="get" className="flex items-end gap-2" role="search">
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="recall-lot">批號</Label>
          <Input id="recall-lot" name="lot" defaultValue={query} placeholder="例如 L20261201-A" autoComplete="off" required />
        </div>
        <button type="submit" className={buttonClass('secondary')}>
          查詢
        </button>
      </form>

      {empty ? (
        <Notice tone="info" title="查無資料">
          {preview ? `批號 ${preview.lotNo} 沒有已取貨的訂單，不需要召回。` : `找不到批號「${query}」。`}
        </Notice>
      ) : null}

      {preview && preview.orders.length > 0 ? (
        <Card>
          <CardTitle>
            {preview.productName}・<span className="font-mono">{preview.lotNo}</span>
          </CardTitle>
          <ul className="flex flex-col divide-y divide-border" aria-label="已取貨訂單">
            {preview.orders.map((o) => (
              <li key={`${o.orderId}-${o.productName}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[15px]">
                <span className="font-mono text-sm">{o.orderNumber}</span>
                <span>{o.memberName}</span>
                <span className="font-mono text-sm text-muted">{o.maskedPhone}</span>
                <span className="ml-auto">{o.qty} 份</span>
              </li>
            ))}
          </ul>
          {preview.recall ? (
            <div className="flex flex-col gap-1">
              <Badge tone="danger" className="self-start">已召回</Badge>
              <RecallSummary recall={preview.recall} />
            </div>
          ) : (
            <form action={recallLot} className="flex flex-col gap-2">
              <input type="hidden" name="lot" value={preview.lotNo} />
              <Label htmlFor="recall-reason">召回原因</Label>
              <Textarea id="recall-reason" name="reason" rows={2} minLength={2} maxLength={200} required placeholder="例如：供應商通知原料可能受污染" />
              <SubmitButton variant="danger" pendingText="召回中…">
                確認召回 {preview.lotNo}
              </SubmitButton>
            </form>
          )}
        </Card>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">召回紀錄</h2>
        {recalls.length === 0 ? <p className="text-sm text-muted">還沒有召回紀錄。</p> : null}
        <ul className="flex flex-col gap-2" aria-label="召回紀錄">
          {recalls.map((r) => (
            <li key={r.id} className="rounded-3xl border border-border bg-card p-4">
              <p className="font-bold">
                {r.productName}・<span className="font-mono">{r.lotNo}</span>
              </p>
              <RecallSummary recall={r} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
