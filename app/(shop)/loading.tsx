import { LoadingFrame, ProductGridSkeleton, Skeleton } from '@/components/common/skeleton';

export default function Loading() {
  return (
    <LoadingFrame label="商品載入中">
      <Skeleton className="h-6 w-32" />
      <ProductGridSkeleton />
    </LoadingFrame>
  );
}
