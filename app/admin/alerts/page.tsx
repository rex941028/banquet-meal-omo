import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime } from '@/lib/utils';
import { ALERT_LEVEL_LABEL, EXPIRY_WARN_DAYS, sortAlerts } from '@/lib/inventory/alerts';
import { setSafetyStock } from '@/app/actions/alerts';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

const TONE = { out: 'danger', expired: 'danger', d7: 'warning', low: 'warning', d30: 'neutral' } as const;

/** 30.3: low stock and expiring lots, most urgent first, with each product's safety stock. */
export default async function AdminAlertsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/alerts');
  const { saved, error } = await searchParams;
  const repo = getRepo();
  const [alerts, log, safety] = await Promise.all([repo.listStockAlerts(), repo.listStockAlertLog(20), repo.listSafetyStock()]);
  const sorted = sortAlerts(alerts);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">庫存與效期警示</h1>
        <p className="text-sm text-muted">門市可售量低於安全庫存，或批號 {EXPIRY_WARN_DAYS} 天內到期就會列出。過期批號不再算進可售量，請轉報廢。每天早上 9 點的排程會把新警示記下來，同一批號同一級別只記一次。</p>
      </div>
      {saved ? <Notice tone="success">已更新安全庫存。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {sorted.length === 0 ? (
        <Notice tone="success" title="一切正常">
          目前沒有低庫存或快到期的批號。
        </Notice>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="警示">
          {sorted.map((a) => (
            <li key={`${a.kind}-${a.productId}-${a.lotId ?? ''}`} className="flex flex-wrap items-center gap-2 rounded-3xl border border-border bg-card p-4">
              <Badge tone={TONE[a.level]}>{ALERT_LEVEL_LABEL[a.level]}</Badge>
              <strong>{a.productName}</strong>
              {a.lotNo ? <span className="font-mono text-sm">{a.lotNo}</span> : null}
              <span className="text-sm text-muted">
                {a.kind === 'low_stock'
                  ? `門市可售 ${a.qty} 份・安全庫存 ${a.safetyStock}`
                  : `剩 ${a.qty} 份・到期 ${formatDate(a.expiresOn!)}（${a.daysLeft! < 0 ? `已過 ${-a.daysLeft!} 天` : `還有 ${a.daysLeft} 天`}）`}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Card>
        <CardTitle>安全庫存</CardTitle>
        <p className="text-[13px] text-muted">門市可售量低於這個數字就警示；設 0 表示這項商品不提醒。</p>
        <ul className="flex flex-col divide-y divide-border">
          {safety.map((s) => (
            <li key={s.slug}>
              <form action={setSafetyStock} className="flex items-center gap-2 py-2">
                <input type="hidden" name="slug" value={s.slug} />
                <label htmlFor={`safety-${s.slug}`} className="flex-1 text-[15px]">
                  {s.name}
                </label>
                <Input id={`safety-${s.slug}`} name="qty" type="number" min={0} max={9999} defaultValue={s.safetyStock} className="w-24" />
                <SubmitButton size="sm" variant="secondary" pendingText="…">
                  儲存
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      </Card>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">排程記錄</h2>
        {log.length === 0 ? <p className="text-sm text-muted">還沒有記錄。</p> : null}
        <ul className="flex flex-col gap-1 text-sm">
          {log.map((e) => (
            <li key={e.id}>
              {formatDateTime(e.createdAt)}・{ALERT_LEVEL_LABEL[e.level]}・{e.productName}
              {e.lotNo ? ` ${e.lotNo}` : ''}・{e.qty} 份
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
