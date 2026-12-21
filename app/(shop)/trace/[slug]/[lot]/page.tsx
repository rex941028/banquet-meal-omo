import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { formatDate } from '@/lib/utils';
import { normalizeLot } from '@/lib/trace/rules';
import { Card, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/common/empty-state';

export const metadata: Metadata = { title: '產銷履歷' };

/**
 * 31.3 / 12.10: the package QR leads here. Only the published record of this
 * exact product lot is shown; nothing from other products or lots.
 */
export default async function TracePage({ params }: { params: Promise<{ slug: string; lot: string }> }) {
  const { slug, lot } = await params;
  const lotNo = normalizeLot(decodeURIComponent(lot));
  const record = await getRepo().findPublishedTrace(decodeURIComponent(slug), lotNo);
  if (!record) {
    return <EmptyState title="查無這個批號的產銷履歷" body={`批號 ${lotNo} 的履歷還沒有發布，或包裝上的 QR 不正確。請洽門市。`} actionHref="/" actionLabel="回到首頁" />;
  }
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-xl font-bold">產銷履歷</h1>
      <Card className="gap-2">
        <CardTitle className="mb-0">{record.productName}</CardTitle>
        <p className="font-mono text-sm">批號 {record.lotNo}</p>
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5 text-[15px]">
          <dt className="text-muted">產地</dt>
          <dd>{record.origin}</dd>
          <dt className="text-muted">供應商</dt>
          <dd>{record.supplier}</dd>
          <dt className="text-muted">驗收日期</dt>
          <dd>{formatDate(record.receivedOn)}</dd>
          <dt className="text-muted">過敏原</dt>
          <dd>{record.allergens.length ? record.allergens.join('、') : '無'}</dd>
        </dl>
        <a href={`/api/trace/${record.id}/document`} className="text-sm font-bold" target="_blank" rel="noopener">
          查看檢驗證明（{record.documentName}）
        </a>
      </Card>
    </div>
  );
}
