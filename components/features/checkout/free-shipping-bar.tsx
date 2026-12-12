import { PRICING_RULES } from '@/lib/orders/pricing';
import { formatTWD } from '@/lib/utils';

export function FreeShippingBar({ subtotal }: { subtotal: number }) {
  const threshold = PRICING_RULES.freeShippingThreshold;
  const remaining = Math.max(0, threshold - subtotal);
  const percent = Math.min(100, Math.round((subtotal * 100) / threshold));
  const unlocked = remaining === 0 && subtotal > 0;

  return (
    <div
      className={
        unlocked
          ? 'flex flex-col gap-2 rounded-[14px] border border-success/30 bg-success-soft/70 p-3.5 text-sm'
          : 'flex flex-col gap-2 rounded-[14px] border border-primary-line/70 bg-primary-soft/55 p-3.5 text-sm'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {unlocked ? (
          <p className="font-bold text-success">
            已達冷凍宅配免運門檻，現省 {formatTWD(PRICING_RULES.deliveryFee)} 運費！
          </p>
        ) : (
          <p className="font-medium text-foreground">
            再買 <strong className="text-primary-hover">{formatTWD(remaining)}</strong> 即享 −18°C 冷凍宅配免運（省{' '}
            {formatTWD(PRICING_RULES.deliveryFee)}）
          </p>
        )}
        <span className="text-xs font-bold text-muted">{percent}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-card/80">
        <div
          className={unlocked ? 'h-full rounded-full bg-success transition-all' : 'h-full rounded-full bg-primary transition-all'}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
