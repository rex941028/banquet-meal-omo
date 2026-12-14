import Link from 'next/link';
import { getRepo } from '@/lib/data';
import { formatTWD } from '@/lib/utils';
import { evaluatePublishReadiness, missingLabelFields } from '@/lib/products/label';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { ProductVisual } from '@/components/common/product-visual';

export default async function AdminProductsPage() {
  const products = await getRepo().listProducts({ includeInactive: true });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">商品</h1>
          <p className="text-sm text-muted">食品標示填完才能上架（《食品安全衛生管理法》）；可在此新增菜色與上傳實拍照片。</p>
        </div>
        <Link href="/admin/products/new" className={buttonClass('primary', 'md')}>
          新增商品
        </Link>
      </div>
      <div className="overflow-x-auto rounded-[14px] border border-border bg-card">
        <table className="w-full min-w-[640px] text-[15px]">
          <thead className="bg-[#fcfaf7] text-left text-[13px] text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">商品</th>
              <th className="px-4 py-3 font-medium">售價</th>
              <th className="px-4 py-3 font-medium">可售庫存</th>
              <th className="px-4 py-3 font-medium">食品標示</th>
              <th className="px-4 py-3 font-medium">狀態</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const missing = missingLabelFields(p).length;
              const canPublish = evaluatePublishReadiness(p, p.available).canPublish;
              return (
                <tr key={p.id} className="border-t border-border">
                  <td className="px-4 py-3 font-bold">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-border">
                        <ProductVisual product={p} />
                      </div>
                      <span>{p.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">{formatTWD(p.price)}</td>
                  <td className="px-4 py-3">
                    {p.available}
                    {p.available <= 3 ? <Badge tone="danger" className="ml-2">低庫存</Badge> : null}
                  </td>
                  <td className="px-4 py-3">{missing ? <span className="text-primary-hover">缺 {missing} 項</span> : <span className="text-success">完整</span>}</td>
                  <td className="px-4 py-3">
                    <Badge tone={p.isActive ? 'success' : canPublish ? 'warning' : 'neutral'}>
                      {p.isActive ? '上架中' : canPublish ? '可上架' : missing ? '草稿' : '待補齊'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/products/${p.slug}`} className="inline-flex min-h-10 items-center font-bold">
                      編輯
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
