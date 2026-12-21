import { describeHint, type PromotionHint, type PromotionPick } from '@/lib/promotions/rules';
import { formatTWD } from '@/lib/utils';
import type { Promotion } from '@/types/domain';

/** 6.3: what the cart gets now, what it is close to, and a gift that ran out. */
export function PromotionNotice({ applied, hint, giftShort }: { applied: PromotionPick | null; hint: PromotionHint | null; giftShort: Promotion | null }) {
  if (!applied && !hint && !giftShort) return null;
  return (
    <div className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-3 text-[15px]" aria-label="滿額活動">
      {applied ? (
        <p className="font-bold text-primary-hover">
          已套用「{applied.promotion.title}」
          {applied.discount ? `・折 ${formatTWD(applied.discount)}` : ''}
          {applied.gift ? `・送${applied.gift.name} ${applied.gift.qty} 份` : ''}
        </p>
      ) : null}
      {giftShort ? <p className="text-sm text-muted">「{giftShort.title}」的贈品已送完，這筆不附贈。</p> : null}
      {hint ? <p className="text-sm">{describeHint(hint)}</p> : null}
      <p className="text-[13px] text-muted">結帳時自動套用最划算的一個活動，不用輸入代碼。</p>
    </div>
  );
}
