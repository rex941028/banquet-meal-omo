'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { IconCheck } from '@/components/common/icons';

/** How long the「✓ 已加入」button label and the toast stay up. */
export const ADDED_SHOW_MS = 2400;

/**
 * Turns on for ADDED_SHOW_MS each time `stamp` changes to a new value (the server action's `at`).
 * Adapted from verbum-wedding components/shop/added-feedback.
 */
export function useJustAdded(stamp: number | undefined): boolean {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!stamp) return;
    setOn(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(false), ADDED_SHOW_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [stamp]);
  return on;
}

export function AddedLabel() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <IconCheck size={18} />
      已加入
    </span>
  );
}

/** Toast with a cart link. Visual only: the form's aria-live line already announces the result. */
export function AddedToast({ name }: { name: string }) {
  return (
    <div aria-hidden="true" className="fixed inset-x-4 top-[68px] z-30 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl bg-foreground px-4 py-3 text-sm text-white shadow-lg motion-safe:animate-[fadeUp_200ms_ease-out]">
      <span>已把{name}加入購物車</span>
      <Link href="/cart" tabIndex={-1} className="inline-flex min-h-11 items-center font-bold text-white underline underline-offset-4">
        查看購物車
      </Link>
    </div>
  );
}
