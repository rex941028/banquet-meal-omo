'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';

/**
 * Body of every error.tsx: says what happened, offers a retry and a way home.
 * `reset` re-renders the segment; the cart cookie is untouched.
 */
export function ErrorView({ error, reset, homeHref = '/', homeLabel = '回到首頁' }: { error: Error & { digest?: string }; reset: () => void; homeHref?: string; homeLabel?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="flex flex-1 flex-col items-center gap-3 px-4 pt-12 text-center">
      <div aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-3xl font-bold text-primary">
        !
      </div>
      <h1 className="text-xl font-bold">頁面暫時打不開</h1>
      <p className="max-w-sm text-muted">可能是網路不穩或系統忙碌，請再試一次。購物車內容不會消失。</p>
      {error.digest ? <p className="text-xs text-muted">錯誤代碼 {error.digest}</p> : null}
      <div className="flex w-full max-w-xs flex-col gap-2">
        <button type="button" onClick={reset} className={buttonClass('primary', 'md', 'w-full')}>
          重新載入
        </button>
        <Link href={homeHref} className={buttonClass('secondary', 'md', 'w-full')}>
          {homeLabel}
        </Link>
      </div>
    </div>
  );
}
