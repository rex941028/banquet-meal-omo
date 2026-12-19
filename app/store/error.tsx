'use client';
import { ErrorView } from '@/components/common/error-view';

export default function SegmentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} homeHref="/store" homeLabel="回門市首頁" />;
}
