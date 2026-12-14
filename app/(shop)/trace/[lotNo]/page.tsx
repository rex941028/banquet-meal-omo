import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { siteUrl } from '@/lib/env';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { EmptyState } from '@/components/common/empty-state';
import { QrCode } from '@/components/common/qr-code';

type Props = { params: Promise<{ lotNo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lotNo } = await params;
  let safeLot = lotNo;
  try {
    safeLot = decodeURIComponent(lotNo);
  } catch {
    // keep raw segment if malformed
  }
  return { title: `包裝產銷履歷・${safeLot}` };
}

/** 12.10 #45: Public packaging QR traceability lookup (never exposes internal stock qty). */
export default async function LotTracePage({ params }: Props) {
  const { lotNo } = await params;
  let decodedLotNo = lotNo.trim();
  try {
    decodedLotNo = decodeURIComponent(lotNo).trim();
  } catch {
    // keep raw trimmed segment
  }
  const trace = await getRepo().getLotTrace(decodedLotNo);

  if (!trace) {
    return (
      <EmptyState
        title={`查無批號「${decodedLotNo}」`}
        body="請確認包裝上的生產批號是否輸入正確，或聯絡會館門市人員協助查詢。"
        actionHref="/products"
        actionLabel="瀏覽商品"
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-muted">冷凍調理包產銷履歷</p>
          <h1 className="font-serif text-2xl font-bold">{trace.product.name}</h1>
        </div>
        <Badge tone={trace.isExpired ? 'danger' : 'success'}>{trace.isExpired ? '已過有效期限' : '有效期限內'}</Badge>
      </div>

      {trace.isExpired ? (
        <Notice tone="danger" title="批號已逾有效期限">
          本批號有效期限為 {formatDate(`${trace.expiresOn}T12:00:00+08:00`)}，請勿食用並洽詢門市人員。
        </Notice>
      ) : null}

      <Card className="gap-3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <CardTitle>批號與溯源資訊</CardTitle>
            <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[15px]">
              <dt className="text-muted">生產批號</dt>
              <dd className="font-mono font-bold">{trace.lotNo}</dd>
              <dt className="text-muted">主要產地</dt>
              <dd>{trace.origin}</dd>
              <dt className="text-muted">供應廠商</dt>
              <dd>{trace.supplier}</dd>
              <dt className="text-muted">驗收日期</dt>
              <dd>{trace.inspectedOn ? formatDate(`${trace.inspectedOn}T12:00:00+08:00`) : '隨批隨驗'}</dd>
              <dt className="text-muted">有效期限</dt>
              <dd>{formatDate(`${trace.expiresOn}T12:00:00+08:00`)}</dd>
            </dl>
          </div>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-border bg-white p-3">
            <QrCode value={`${siteUrl()}/trace/${encodeURIComponent(trace.lotNo)}`} size={132} label={`包裝產銷履歷 QR ${trace.lotNo}`} />
            <span className="font-mono text-xs text-muted">{trace.lotNo}</span>
          </div>
        </div>
      </Card>

      <Card className="gap-2">
        <CardTitle>過敏原與食品標示</CardTitle>
        <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[15px]">
          <dt className="text-muted">過敏原</dt>
          <dd className="flex flex-wrap gap-1.5">
            {trace.product.allergens.map((a) => (
              <span key={a} className="rounded-md border border-primary-line px-2 text-sm text-primary-hover">
                {a}
              </span>
            ))}
          </dd>
          <dt className="text-muted">內容物</dt>
          <dd>{trace.product.ingredients.join('、')}</dd>
          <dt className="text-muted">淨重</dt>
          <dd>{trace.product.netWeightG ? `${trace.product.netWeightG.toLocaleString('en-US')} 公克` : '依包裝標示'}</dd>
          <dt className="text-muted">保存方式</dt>
          <dd>{trace.product.storage}</dd>
        </dl>
      </Card>

      {trace.product.heating.length > 0 ? (
        <Card className="gap-2">
          <CardTitle>加熱建議</CardTitle>
          <ol className="flex flex-col gap-2">
            {trace.product.heating.map((step, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[15px]">
                <span className="inline-flex size-[24px] shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Link href={`/products/${trace.product.slug}`} className={buttonClass('primary', 'md')}>
          查看商品詳情
        </Link>
        <Link href="/products" className={buttonClass('secondary', 'md')}>
          瀏覽全部菜色
        </Link>
      </div>
    </div>
  );
}
