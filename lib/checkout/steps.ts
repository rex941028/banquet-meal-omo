/** Checkout position shown by CheckoutStepper: ① cart ② details ③ transfer ④ done. Pure, shared by pages and tests. */
export const CHECKOUT_STEPS = ['購物車', '填寫資料', '轉帳', '完成'] as const;
export type CheckoutStep = 1 | 2 | 3 | 4;
export type StepState = 'done' | 'current' | 'todo';

/** Steps before `current` are done; on the last step the step itself is also done. */
export function checkoutStepStates(current: CheckoutStep): StepState[] {
  return CHECKOUT_STEPS.map((_, i) => {
    const n = i + 1;
    if (n < current || (current === CHECKOUT_STEPS.length && n === current)) return 'done';
    return n === current ? 'current' : 'todo';
  });
}
