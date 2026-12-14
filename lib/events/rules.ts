import type { BanquetEvent } from '@/types/domain';

export const EVENT_COOKIE = 'event_id';
/** The landing cookie lives as long as the longest coupon window. */
export const EVENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;
export const EVENT_VALID_DAYS = 7;

export function isEventActive(event: BanquetEvent, now: Date = new Date()): boolean {
  return now.getTime() <= new Date(event.validUntil).getTime();
}

/** Discount to apply at checkout: zero for a missing or expired event. */
export function eventDiscount(event: BanquetEvent | null, now: Date = new Date()): number {
  return event && isEventActive(event, now) ? event.discountAmount : 0;
}

/** Coupon runs from the banquet day until 23:59:59 Taipei time, EVENT_VALID_DAYS later. */
export function defaultValidUntil(eventDate: string): string {
  const [y, m, d] = eventDate.split('-').map(Number) as [number, number, number];
  // 23:59:59 in UTC+8 is 15:59:59Z.
  return new Date(Date.UTC(y, m - 1, d + EVENT_VALID_DAYS, 15, 59, 59)).toISOString();
}

const EVENT_PATH_RE = /^\/e\/([a-z0-9-]{1,64})\/?$/;
const PREFETCH_HEADER_NAMES = ['next-router-prefetch', 'next-router-segment-prefetch', 'x-middleware-prefetch'] as const;

/** Detects Next.js 15 / browser prefetch requests that must not mutate session cookies. */
export function isPrefetchHeaders(headers: Pick<Headers, 'get'>): boolean {
  for (const name of PREFETCH_HEADER_NAMES) {
    if ((headers.get(name) ?? '').trim() !== '') return true;
  }
  const purpose = (headers.get('purpose') ?? '').toLowerCase();
  const secPurpose = (headers.get('sec-purpose') ?? '').toLowerCase();
  return purpose.includes('prefetch') || secPurpose.includes('prefetch');
}

/** Extracts the banquet event id only for real page navigations to `/e/[eventId]`. */
export function resolveIncomingEventCookie(pathname: string, headers: Pick<Headers, 'get'>): string | null {
  if (isPrefetchHeaders(headers)) return null;
  const match = pathname.match(EVENT_PATH_RE);
  return match?.[1] ?? null;
}
