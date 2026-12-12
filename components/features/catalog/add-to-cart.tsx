'use client';
import { useActionState, useEffect, useRef } from 'react';
import { addToCart, type CartActionState } from '@/app/actions/cart';
import { SubmitButton } from '@/components/common/submit-button';
import { IconPlus } from '@/components/common/icons';
import { useToast } from '@/components/common/toast-provider';
import { cn } from '@/lib/utils';

/** Adds one portion; the server checks stock, replies inline (US-2.4), and pops a visual Toast. */
export function AddToCart({ slug, name, label, compact, disabled }: { slug: string; name: string; label?: string; compact?: boolean; disabled?: boolean }) {
  const [state, action] = useActionState<CartActionState, FormData>(addToCart, null);
  const { showToast } = useToast();
  const lastAtRef = useRef<number>(0);

  useEffect(() => {
    if (!state || state.at === lastAtRef.current) return;
    lastAtRef.current = state.at;
    if (state.ok) {
      showToast({
        message: `「${name}」已放入購物袋`,
        tone: 'success',
        href: '/cart',
        actionLabel: '前往購物車',
      });
    } else {
      showToast({
        message: state.message,
        tone: 'danger',
      });
    }
  }, [name, showToast, state]);

  return (
    <form action={action} className={cn(!compact && 'flex flex-col gap-2')}>
      <input type="hidden" name="slug" value={slug} />
      {compact ? (
        <SubmitButton size="icon" ariaLabel={`把 ${name} 加入購物車`} disabled={disabled}>
          <IconPlus size={20} />
        </SubmitButton>
      ) : (
        <SubmitButton className="w-full" pendingText="加入中…" disabled={disabled}>
          {label ?? '加入購物車'}
        </SubmitButton>
      )}
      <p aria-live="polite" className={cn('text-sm', compact && 'sr-only', state?.ok ? 'text-success' : 'text-primary-hover')}>
        {state?.message ?? ''}
      </p>
    </form>
  );
}
