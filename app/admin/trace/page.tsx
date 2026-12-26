import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { siteUrl } from '@/lib/env';
import { formatDate, formatDateTime } from '@/lib/utils';
import { tracePath, TRACE_DOC_TYPES } from '@/lib/trace/rules';
import { saveTraceRecord } from '@/app/actions/trace';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { QrCode } from '@/components/common/qr-code';
import { SubmitButton } from '@/components/common/submit-button';

/**
 * 12.10 (#45): upload the traceability record of a product lot. Customers see a
 * record only after it is published, through the package QR (31.3).
 */
export default async function AdminTracePage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/trace');
  const { saved, error } = await searchParams;
  const repo = getRepo();
  const [records, products, lots] = await Promise.all([repo.listTraceRecords(), repo.listProducts({ includeInactive: true }), repo.listLots()]);
  const lotNos = [...new Set(lots.map((l) => l.lotNo))].sort();

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">產銷履歷</h1>
        <p className="text-sm text-muted">每個商品批號一份：產地、供應商、驗收日期、過敏原和檢驗證明。勾「發布」後，顧客掃包裝 QR 才看得到。</p>
      </div>
      {saved ? <Notice tone="success">已儲存。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Card>
        <CardTitle>上傳履歷</CardTitle>
        <form action={saveTraceRecord} className="grid gap-3 md:grid-cols-2">
          <div>
            <Label htmlFor="productSlug">商品</Label>
            <Select id="productSlug" name="productSlug" required defaultValue="">
              <option value="" disabled>
                選擇商品
              </option>
              {products.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="lotNo">批號（要和庫存的批號相同）</Label>
            <Input id="lotNo" name="lotNo" list="lot-nos" required maxLength={40} />
            <datalist id="lot-nos">
              {lotNos.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>
          <div>
            <Label htmlFor="origin">產地</Label>
            <Input id="origin" name="origin" required maxLength={80} placeholder="例：屏東東港" />
          </div>
          <div>
            <Label htmlFor="supplier">供應商</Label>
            <Input id="supplier" name="supplier" required maxLength={80} />
          </div>
          <div>
            <Label htmlFor="receivedOn">驗收日期</Label>
            <Input id="receivedOn" name="receivedOn" type="date" required />
          </div>
          <div>
            <Label htmlFor="allergens">過敏原（用頓號分隔）</Label>
            <Input id="allergens" name="allergens" maxLength={200} placeholder="例：甲殼類、大豆" />
          </div>
          <div>
            <Label htmlFor="document">檢驗證明或履歷檔（PDF、JPG、PNG，5 MB 以內；更新時可不換檔）</Label>
            <Input id="document" name="document" type="file" accept={TRACE_DOC_TYPES.join(',')} />
          </div>
          <label className="flex min-h-11 items-center gap-3 self-end">
            <input type="checkbox" name="published" className="size-5 accent-[var(--primary)]" />
            <span>發布（顧客掃 QR 看得到）</span>
          </label>
          <div>
            <SubmitButton pendingText="上傳中…">儲存</SubmitButton>
          </div>
        </form>
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">已上傳（{records.length}）</h2>
        {records.length === 0 ? <p className="text-sm text-muted">還沒有履歷。</p> : null}
        <ul className="flex flex-col gap-3">
          {records.map((r) => {
            const path = tracePath(r.productSlug, r.lotNo);
            return (
              <li key={r.id} className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.published ? 'success' : 'neutral'}>{r.published ? '已發布' : '草稿'}</Badge>
                    <strong>{r.productName}</strong>
                    <span className="font-mono text-sm">{r.lotNo}</span>
                  </p>
                  <p className="text-sm">
                    產地 {r.origin}・供應商 {r.supplier}・驗收 {formatDate(r.receivedOn)}
                  </p>
                  <p className="text-sm">過敏原：{r.allergens.length ? r.allergens.join('、') : '無'}</p>
                  <p className="text-[13px] text-muted">
                    證明：{r.documentName}・更新 {formatDateTime(r.updatedAt)}
                  </p>
                  {r.published ? (
                    <Link href={path} className="text-sm">
                      查看顧客看到的頁面
                    </Link>
                  ) : null}
                </div>
                {r.published ? <QrCode value={`${siteUrl()}${path}`} size={112} label={`${r.productName} ${r.lotNo} 包裝履歷 QR`} /> : null}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
