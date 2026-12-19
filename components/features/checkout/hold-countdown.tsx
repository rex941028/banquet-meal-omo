'use client';
import { useEffect, useState } from 'react';
import { holdLeft } from '@/lib/orders/countdown';
import { cn } from '@/lib/utils';

/**
 * Live payment-hold countdown (spec 31.2 AC-1). The server renders the deadline text;
 * the ticking clock appears after hydration so server and client markup match.
 * At zero it only says the hold has ended: the store cancels the order (31.2 AC-2).
 */
export function HoldCountdown({ expiresAt, deadlineText }: { expiresAt: string; deadlineText: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? null : holdLeft(expiresAt, now);
  const expired = left?.expired ?? false;
  return (
    <div className={cn('w-full max-w-sm rounded-xl px-4 py-3 text-center', expired ? 'bg-subtle text-muted' : left?.urgent ? 'bg-primary-soft text-primary-hover' : 'bg-warning-soft text-warning')}>
      {expired ? (
        <p className="font-bold">保留時間已到</p>
      ) : (
        <p className="font-bold">
          保留時間剩{' '}
          <span className="text-2xl tabular-nums" aria-hidden="true">
            {left?.clock ?? '—'}
          </span>
          {/* Announce minutes, not every second. */}
          {left ? <span className="sr-only">{`${Math.floor(left.seconds / 3600)} 小時 ${Math.floor((left.seconds % 3600) / 60)} 分`}</span> : null}
        </p>
      )}
      <p className="text-sm">{expired ? '若已轉帳請聯絡門市，門市確認後會處理這筆訂單。' : `請在 ${deadlineText} 前完成轉帳`}</p>
    </div>
  );
}
