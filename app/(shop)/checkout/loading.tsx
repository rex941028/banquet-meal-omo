import { CardListSkeleton, LoadingFrame, Skeleton } from '@/components/common/skeleton';

export default function Loading() {
  return (
    <LoadingFrame label="結帳資料載入中">
      <Skeleton className="h-12" />
      <Skeleton className="h-6 w-24" />
      <CardListSkeleton rows={2} />
    </LoadingFrame>
  );
}
