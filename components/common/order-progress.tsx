import type { Order } from '@/types/domain';
import { orderProgress } from '@/lib/orders/progress';
import { cn } from '@/lib/utils';

const TAIPEI_MD = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit' });
const STATE_TEXT = { done: '已完成', current: '目前', todo: '尚未' } as const;

/**
 * 4-node horizontal progress: 訂單成立 → 確認入帳 → 可取貨 → 已取貨, dates under the nodes.
 * Cancelled or refunded orders render nothing. Adapted from verbum-wedding OrderProgress.
 */
export function OrderProgress({ order }: { order: Pick<Order, 'status' | 'createdAt' | 'pickedUpAt'> }) {
  const nodes = orderProgress(order);
  if (!nodes) return null;
  return (
    <ol className="grid grid-cols-4" aria-label="訂單進度">
      {nodes.map((n, i) => {
        const reached = n.state !== 'todo';
        const nextReached = i < nodes.length - 1 && nodes[i + 1]?.state !== 'todo';
        return (
          <li key={n.key} className="relative flex flex-col items-center px-1 text-center">
            {i > 0 ? <span aria-hidden="true" className={cn('absolute top-3 right-1/2 left-0 h-0.5 -translate-y-1/2', reached ? 'bg-success' : 'bg-border')} /> : null}
            {i < nodes.length - 1 ? <span aria-hidden="true" className={cn('absolute top-3 right-0 left-1/2 h-0.5 -translate-y-1/2', nextReached ? 'bg-success' : 'bg-border')} /> : null}
            <span
              aria-hidden="true"
              className={cn(
                'relative z-10 flex size-6 items-center justify-center rounded-full text-xs',
                n.state === 'done' && 'bg-success text-white',
                n.state === 'current' && 'border-[5px] border-primary bg-card',
                n.state === 'todo' && 'border-2 border-input bg-card',
              )}
            >
              {n.state === 'done' ? '✓' : ''}
            </span>
            <span className={cn('mt-2 text-xs sm:text-sm', n.state === 'current' ? 'font-bold text-foreground' : 'text-muted')}>
              {n.label}
              <span className="sr-only">（{STATE_TEXT[n.state]}）</span>
            </span>
            <span className="mt-0.5 text-xs text-muted tabular-nums">
              {n.state === 'current' ? <span className="font-bold text-primary">目前</span> : n.at ? TAIPEI_MD.format(new Date(n.at)) : '\u00a0'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
