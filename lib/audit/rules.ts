// Back-office audit log (補充 US-14.1, #135). The database writes the entries itself, from
// triggers in supabase/migrations/20261219290000_admin_audit_log.sql; memory.ts mirrors them.
// Change the actions and the review threshold in both places together.
import type { AuditAction, AuditEntry } from '@/types/domain';

/** Refunds above this need a second administrator to sign off (AC-5). */
export const AUDIT_REVIEW_OVER = 2000;

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  payment_confirmed: '確認入帳',
  pickup_redeemed: '核銷取貨',
  refund_paid: '退款',
  price_changed: '改價',
  lot_created: '新增批號',
  stock_adjusted: '調整庫存',
  role_changed: '權限變更',
};
export const AUDIT_ACTIONS = Object.keys(AUDIT_ACTION_LABEL) as AuditAction[];

export const needsSecondReview = (action: AuditAction, amount: number | null): boolean =>
  action === 'refund_paid' && amount !== null && amount > AUDIT_REVIEW_OVER;

/** Where each entry's target is handled in the back office. */
export function auditTargetHref(e: Pick<AuditEntry, 'targetType' | 'targetLabel'>): string {
  switch (e.targetType) {
    case 'order':
    case 'refund':
      return `/admin/orders?q=${encodeURIComponent(e.targetLabel)}`;
    case 'product':
      return `/admin/products/${encodeURIComponent(e.targetLabel)}`;
    case 'lot':
      return '/admin/inventory';
    case 'member':
      return '/admin/staff';
  }
}

export interface AuditFilter {
  action: AuditAction | '';
  actorId: string;
  /** Taipei dates, inclusive. */
  from: string;
  to: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''));

export function parseAuditFilter(raw: Record<string, string | string[] | undefined>): AuditFilter {
  const action = one(raw.action);
  const actorId = one(raw.actor);
  const from = one(raw.from);
  const to = one(raw.to);
  return {
    action: (AUDIT_ACTIONS as string[]).includes(action) ? (action as AuditAction) : '',
    actorId: UUID.test(actorId) ? actorId : '',
    from: DATE.test(from) ? from : '',
    to: DATE.test(to) ? to : '',
  };
}

/** Taipei calendar day of an ISO time. */
export const taipeiDay = (iso: string): string => new Date(new Date(iso).getTime() + 8 * 3_600_000).toISOString().slice(0, 10);

export function filterAudit(entries: AuditEntry[], f: AuditFilter): AuditEntry[] {
  return entries.filter(
    (e) =>
      (!f.action || e.action === f.action) &&
      (!f.actorId || e.actorId === f.actorId) &&
      (!f.from || taipeiDay(e.createdAt) >= f.from) &&
      (!f.to || taipeiDay(e.createdAt) <= f.to),
  );
}

/** AC-1: grouped by Taipei date, newest first. */
export function groupAuditByDay(entries: AuditEntry[]): { day: string; entries: AuditEntry[] }[] {
  const sorted = [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const groups: { day: string; entries: AuditEntry[] }[] = [];
  for (const e of sorted) {
    const day = taipeiDay(e.createdAt);
    const last = groups.at(-1);
    if (last && last.day === day) last.entries.push(e);
    else groups.push({ day, entries: [e] });
  }
  return groups;
}
