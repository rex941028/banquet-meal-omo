import { CardListSkeleton, LoadingFrame, Skeleton } from '@/components/common/skeleton';

export default function Loading() {
  return (
    <LoadingFrame>
      <Skeleton className="h-6 w-40" />
      <CardListSkeleton />
    </LoadingFrame>
  );
}
