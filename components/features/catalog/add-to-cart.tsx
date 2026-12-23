'use client';
import { useActionState } from 'react';
import { addToCart, type CartActionState } from '@/app/actions/cart';
import { SubmitButton } from '@/components/common/submit-button';
import { IconCheck, IconPlus } from '@/components/common/icons';
import { cn } from '@/lib/utils';
import { AddedLabel, AddedToast, useJustAdded } from './added-feedback';

/**
 * Adds one portion; the server checks stock and replies inline (US-2.4). A success briefly flips the button and shows a toast.
 * `wideLabel` (US-12.6) turns the compact round button into a worded one from the md breakpoint up;
 * `disabledReason` is what a screen reader hears on a disabled button (e.g. sold out).
 */
export function AddToCart({
  slug,
  name,
  label,
  compact,
  disabled,
  wideLabel,
  disabledReason,
}: {
  slug: string;
  name: string;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  wideLabel?: string;
  disabledReason?: string;
}) {
  const [state, action] = useActionState<CartActionState, FormData>(addToCart, null);
  const justAdded = useJustAdded(state?.ok ? state.at : undefined);
  return (
    <form action={action} className={cn(!compact && 'flex flex-col gap-2')}>
      <input type="hidden" name="slug" value={slug} />
      {compact ? (
        <SubmitButton
          size="icon"
          ariaLabel={disabled && disabledReason ? disabledReason : `把 ${name} 加入購物車`}
          disabled={disabled}
          className={cn(wideLabel && 'md:w-auto md:gap-1 md:px-4 md:text-sm', justAdded && 'bg-success hover:bg-success')}
        >
          {justAdded ? <IconCheck size={20} /> : <IconPlus size={20} className={wideLabel ? 'md:hidden' : undefined} />}
          {wideLabel && !justAdded ? <span aria-hidden className="hidden md:inline">{wideLabel}</span> : null}
        </SubmitButton>
      ) : (
        <SubmitButton className={cn('w-full', justAdded && 'bg-success hover:bg-success')} pendingText="加入中…" disabled={disabled}>
          {justAdded ? <AddedLabel /> : (label ?? '加入購物車')}
        </SubmitButton>
      )}
      <p aria-live="polite" className={cn('text-sm', compact && 'sr-only', state?.ok ? 'text-success' : 'text-primary-hover')}>
        {state?.message ?? ''}
      </p>
      {justAdded ? <AddedToast name={name} /> : null}
    </form>
  );
}
