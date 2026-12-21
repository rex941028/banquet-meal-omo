'use client';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Copies `value` and says so for 1.5 s. If the browser refuses the clipboard, tells the person to copy by hand. */
export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState('done');
    } catch {
      setState('failed');
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 1500);
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`複製${label}`}
      className={cn(
        'inline-flex min-h-11 min-w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-bold text-primary-hover hover:bg-primary-soft',
        state === 'done' && 'border-success text-success',
        className,
      )}
    >
      <span aria-live="polite">{state === 'done' ? '已複製' : state === 'failed' ? '請手動複製' : '複製'}</span>
    </button>
  );
}
