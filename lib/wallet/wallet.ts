// Ticket wallet (32.1, #19): one place for every ticket a member holds. It reads
// the existing records (orders for pickup passes, member coupons for coupons)
// and keeps no copy of its own, so other pages only link here (AC-3).
import type { MemberCoupon, Order, RedemptionTicket } from '@/types/domain';
import { couponTimeBlock, COUPON_BLOCK_LABEL } from '@/lib/coupons/rules';

export type WalletTab = 'pass' | 'redeem' | 'coupon';
export const WALLET_TABS: { id: WalletTab; label: string }[] = [
  { id: 'pass', label: '憑證' },
  { id: 'redeem', label: '兌換券' },
  { id: 'coupon', label: '優惠券' },
];

export function walletTab(raw: string | undefined): WalletTab {
  return raw === 'redeem' || raw === 'coupon' ? raw : 'pass';
}

/** A ticket is "about to expire" in its last 48 hours. */
export const EXPIRING_HOURS = 48;

/** Sort groups (AC-1): about to expire, then usable, then not usable yet, then used, then no longer valid. */
export type TicketState = 'expiring' | 'valid' | 'upcoming' | 'used' | 'invalid';
const STATE_ORDER: Record<TicketState, number> = { expiring: 0, valid: 1, upcoming: 2, used: 3, invalid: 4 };
export const STATE_LABEL: Record<TicketState, string> = { expiring: '即將到期', valid: '可使用', upcoming: '尚未開始', used: '已使用', invalid: '已失效' };

/** Only these states may show a QR or a code; a used or lapsed ticket never looks valid (AC-2). */
export function canPresent(state: TicketState): boolean {
  return state === 'expiring' || state === 'valid';
}

export interface PickupPass {
  orderId: string;
  orderNumber: string;
  state: TicketState;
  /** Set only while the pass can be shown. */
  token: string | null;
  /** End of the pickup window (exclusive), when known. */
  dueAt: string | null;
  usedAt: string | null;
  /** Why it is no longer valid, or what happened to it. */
  note: string | null;
  items: string;
  /** US-12.1: a preorder can be picked up from this day (YYYY-MM-DD, Taipei). */
  pickupFrom: string | null;
}

function expiring(endsAt: string, now: Date): boolean {
  return new Date(endsAt).getTime() - now.getTime() <= EXPIRING_HOURS * 60 * 60_000;
}

/**
 * Pickup passes come from orders that were given a pickup code when the
 * transfer was confirmed. Orders still waiting for payment have no pass.
 */
export function pickupPasses(orders: Order[], now: Date): PickupPass[] {
  return sortTickets(
    orders.flatMap((o): PickupPass[] => {
      const base = {
        orderId: o.id,
        orderNumber: o.number,
        token: null,
        dueAt: o.pickupDueAt,
        usedAt: null,
        note: null,
        items: o.items.map((i) => `${i.name} × ${i.qty}`).join('、'),
        pickupFrom: o.preorder?.pickupOn ?? null,
      };
      switch (o.status) {
        case 'ready_for_pickup': {
          if (!o.pickupToken) return [];
          if (o.pickupDueAt && new Date(o.pickupDueAt) <= now) return [{ ...base, state: 'invalid', note: '已超過取貨期限' }];
          const state: TicketState = o.pickupDueAt && expiring(o.pickupDueAt, now) ? 'expiring' : 'valid';
          return [{ ...base, state, token: o.pickupToken }];
        }
        case 'picked_up':
          return [{ ...base, state: 'used', usedAt: o.pickedUpAt, note: '已取貨' }];
        case 'returned':
          return [{ ...base, state: 'used', usedAt: o.pickedUpAt, note: '已取貨，之後辦理退貨' }];
        case 'overdue':
          return [{ ...base, state: 'invalid', note: '超過取貨期限未取' }];
        case 'refunded':
          return o.pickupToken || o.pickedUpAt ? [{ ...base, state: 'invalid', usedAt: o.pickedUpAt, note: '訂單已退款' }] : [];
        default:
          // pending_payment has no pass yet; a cancelled order never had one.
          return [];
      }
    }),
    (p) => p.dueAt,
  );
}

export interface WalletCoupon {
  coupon: MemberCoupon;
  state: TicketState;
  note: string | null;
}

export function walletCoupons(coupons: MemberCoupon[], now: Date): WalletCoupon[] {
  return sortTickets(
    coupons.map((mc): WalletCoupon => {
      const block = couponTimeBlock(mc, now);
      if (block === 'used') return { coupon: mc, state: 'used', note: null };
      if (block === 'not_started') return { coupon: mc, state: 'upcoming', note: COUPON_BLOCK_LABEL[block] };
      if (block) return { coupon: mc, state: 'invalid', note: COUPON_BLOCK_LABEL[block] };
      return { coupon: mc, state: expiring(mc.coupon.endsAt, now) ? 'expiring' : 'valid', note: null };
    }),
    (c) => c.coupon.coupon.endsAt,
  );
}

/** 兌換券 codes are RD + 6 digits; pickup codes are 6 digits, so one scanner field takes both. Mirrors redemption_tickets.code. */
export const TICKET_CODE = /^RD\d{6}$/;

/** Trims and upper-cases what staff typed or the scanner sent; null if it is not a ticket code. */
export function normalizeTicketCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return TICKET_CODE.test(code) ? code : null;
}

export interface WalletTicket {
  ticket: RedemptionTicket;
  state: TicketState;
  note: string | null;
}

/** Mirrors redeem_ticket's status order: used, not started, ended, then usable. */
export function ticketState(t: Pick<RedemptionTicket, 'status' | 'startsAt' | 'endsAt'>, now: Date): { state: TicketState; note: string | null } {
  if (t.status === 'used') return { state: 'used', note: null };
  if (now < new Date(t.startsAt)) return { state: 'upcoming', note: '尚未開始' };
  if (now >= new Date(t.endsAt)) return { state: 'invalid', note: '已過期' };
  return { state: expiring(t.endsAt, now) ? 'expiring' : 'valid', note: null };
}

export function walletTickets(tickets: RedemptionTicket[], now: Date): WalletTicket[] {
  return sortTickets(
    tickets.map((ticket) => ({ ticket, ...ticketState(ticket, now) })),
    (t) => t.ticket.endsAt,
  );
}

/** By state group, then the earliest deadline first; tickets without a deadline go last in their group. */
export function sortTickets<T extends { state: TicketState }>(list: T[], deadline: (t: T) => string | null): T[] {
  return [...list].sort((a, b) => {
    const byState = STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (byState) return byState;
    const da = deadline(a) ?? '9999';
    const db = deadline(b) ?? '9999';
    return da.localeCompare(db);
  });
}

/** Where other pages send the member to show a pickup pass (AC-3: they never draw the QR themselves). */
export function passHref(orderId: string): string {
  return `/account/wallet?tab=pass&show=${orderId}#pass-${orderId}`;
}

export type WalletKind = 'pass' | 'ticket' | 'coupon';

/** The second row of the wallet: usable (incl. about to expire and not started yet), used, or void (expired, refunded, switched off). */
export type WalletStatus = 'usable' | 'used' | 'void';
export const WALLET_STATUSES: WalletStatus[] = ['usable', 'used', 'void'];
const USED_LABEL: Record<WalletKind, string> = { pass: '已取貨', ticket: '已兌換', coupon: '已使用' };

export function statusLabel(kind: WalletKind, status: WalletStatus): string {
  return status === 'usable' ? '可使用' : status === 'used' ? USED_LABEL[kind] : '已失效';
}

export function statusOf(state: TicketState): WalletStatus {
  return state === 'used' ? 'used' : state === 'invalid' ? 'void' : 'usable';
}

export function walletStatus(raw: string | undefined): WalletStatus {
  return raw === 'used' || raw === 'void' ? raw : 'usable';
}

export function countByStatus(states: TicketState[]): Record<WalletStatus, number> {
  const out: Record<WalletStatus, number> = { usable: 0, used: 0, void: 0 };
  for (const s of states) out[statusOf(s)] += 1;
  return out;
}
