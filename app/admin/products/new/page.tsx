import Link from 'next/link';
import { ProductForm } from '@/components/features/admin/product-form';

export default function AdminNewProductPage() {
  return (
    <>
      <p className="text-sm text-muted">
        <Link href="/admin/products">商品</Link> › 新增
      </p>
      <ProductForm mode="create" />
    </>
  );
}
