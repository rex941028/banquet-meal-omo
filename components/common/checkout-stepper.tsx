import { CHECKOUT_STEPS, checkoutStepStates, type CheckoutStep } from '@/lib/checkout/steps';
import { cn } from '@/lib/utils';

/**
 * Checkout position: ①購物車 ②填寫資料 ③轉帳 ④完成. A position hint, not clickable tabs.
 * Adapted from verbum-wedding components/shop/CheckoutStepper.
 */
export function CheckoutStepper({ current }: { current: CheckoutStep }) {
  const states = checkoutStepStates(current);
  return (
    <nav aria-label="結帳步驟" className="no-print">
      <ol className="grid grid-cols-4 border-b border-border">
        {CHECKOUT_STEPS.map((label, i) => {
          const state = states[i];
          return (
            <li
              key={label}
              aria-current={state === 'current' ? 'step' : undefined}
              className={cn('relative flex flex-col items-center gap-1 pt-1 pb-2.5 text-center text-xs sm:text-sm', state === 'current' ? 'font-bold text-foreground' : 'text-muted')}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-7 items-center justify-center rounded-full border text-xs tabular-nums',
                  state === 'done' && 'border-success bg-success text-white',
                  state === 'current' && 'border-2 border-primary text-primary',
                  state === 'todo' && 'border-input',
                )}
              >
                {state === 'done' ? '✓' : i + 1}
              </span>
              <span>
                {label}
                {state === 'done' ? <span className="sr-only">（已完成）</span> : null}
              </span>
              {state === 'current' ? <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 bg-primary" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
