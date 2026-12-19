// Return handling by storage type (31.4, #36). The database is the source of
// truth (_return_disposition_allowed and register_return in
// supabase/migrations); this module mirrors it for the demo data driver and the
// store screen. Change both together.
import type { ReturnCondition, ReturnDisposition, StorageType } from '@/types/domain';

export const STORAGE_TYPE_LABEL: Record<StorageType, string> = {
  frozen: '冷凍品',
  ambient: '常溫禮盒',
  goods: '實體小物',
};

export const CONDITION_LABEL: Record<ReturnCondition, string> = {
  frozen: '冷凍品（不檢查）',
  unopened: '未拆封',
  opened: '已拆封',
  intact: '完好',
  damaged: '損壞',
};

export const DISPOSITION_LABEL: Record<ReturnDisposition, string> = {
  restock: '回補庫存',
  quarantine: '轉入食安檢驗／報廢池',
};

/** Inspection results a returned item of this type can have. Frozen items are never inspected for resale. */
export function conditionsFor(type: StorageType): ReturnCondition[] {
  if (type === 'ambient') return ['unopened', 'opened'];
  if (type === 'goods') return ['intact', 'damaged'];
  return ['frozen'];
}

/** Quarantine is always allowed; restocking only for an unopened gift box or an intact small item. */
export function dispositionAllowed(type: StorageType, condition: ReturnCondition, disposition: ReturnDisposition): boolean {
  if (!conditionsFor(type).includes(condition)) return false;
  if (disposition === 'quarantine') return true;
  return (type === 'ambient' && condition === 'unopened') || (type === 'goods' && condition === 'intact');
}

/**
 * Points to move for one more return, cumulative over every return of the order
 * so rounding never drifts: the share of points used comes back, the share of
 * points earned is taken back. A full return settles both exactly.
 */
export function returnPointShare(input: {
  pointsUsed: number;
  pointsEarned: number;
  subtotal: number;
  returnedValueBefore: number;
  returnedValueNow: number;
  refundedBefore: number;
  clawedBackBefore: number;
}): { refund: number; clawBack: number } {
  if (input.subtotal <= 0) return { refund: 0, clawBack: 0 };
  const value = input.returnedValueBefore + input.returnedValueNow;
  const share = (points: number) => Math.floor((points * value) / input.subtotal);
  return {
    refund: Math.max(share(input.pointsUsed) - input.refundedBefore, 0),
    clawBack: Math.max(share(input.pointsEarned) - input.clawedBackBefore, 0),
  };
}
