'use client';
import { useEffect, useState } from 'react';
import { formatDateTime } from '@/lib/utils';

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

export function TransferCountdown({ expiresAt }: { expiresAt: string }) {
  const [remainingMs, setRemainingMs] = useState<number>(() => new Date(expiresAt).getTime() - Date.now());

  useEffect(() => {
    const tick = () => setRemainingMs(new Date(expiresAt).getTime() - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const overdue = remainingMs <= 0;

  return (
    <div
      className={
        overdue
          ? 'flex flex-col gap-1 rounded-xl border border-warning/40 bg-warning-soft p-3.5 text-center'
          : 'flex flex-col gap-1 rounded-xl border border-primary-line bg-primary-soft/50 p-3.5 text-center'
      }
    >
      <span className="text-xs font-medium text-muted">付款期限：{formatDateTime(expiresAt)}</span>
      {overdue ? (
        <p className="text-sm font-bold text-warning">已超過 24 小時付款期限，等待門市人工確認（不自動取消）</p>
      ) : (
        <p className="font-mono text-2xl font-bold tracking-wider text-primary-hover" aria-live="off">
          剩餘時間 {formatRemaining(remainingMs)}
        </p>
      )}
    </div>
  );
}
