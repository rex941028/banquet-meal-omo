/**
 * Remaining payment-hold time for the transfer page (spec 31.2 AC-1).
 * Pure. Reaching zero only changes the wording: staff still cancel the order (31.2 AC-2).
 */
export interface HoldLeft {
  expired: boolean;
  /** Whole seconds left, never negative. */
  seconds: number;
  /** 'HH:MM:SS'; hours may exceed 24 only if the hold rule changes. */
  clock: string;
  /** Under an hour left: the page switches to a warning tone. */
  urgent: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function holdLeft(expiresAt: string, nowMs: number): HoldLeft {
  const seconds = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return { expired: seconds === 0, seconds, clock: `${pad(h)}:${pad(m)}:${pad(s)}`, urgent: seconds > 0 && seconds < 3600 };
}

/** Digits only, for pasting an account number into a banking app. */
export function digitsOnly(s: string): string {
  return s.replace(/\D/g, '');
}
