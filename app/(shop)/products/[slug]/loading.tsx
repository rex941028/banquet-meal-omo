import { LoadingFrame, Skeleton } from '@/components/common/skeleton';

export default function Loading() {
  return (
    <LoadingFrame label="商品載入中">
      <div className="flex flex-col gap-4 md:grid md:grid-cols-2 md:gap-8">
        <Skeleton className="h-52 md:h-80" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-32 rounded-[14px]" />
        </div>
      </div>
    </LoadingFrame>
  );
}
