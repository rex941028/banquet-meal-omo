import { Notice } from '@/components/ui/notice';
import type { ReorderNotice as Notice_ } from '@/lib/orders/reorder';

/** US-12.5: shown on the cart page right after "再買一次". Lists what did not go in and why (AC-2). */
export function ReorderNotice({ notice }: { notice: Notice_ }) {
  const all = notice.skipped.length === 0;
  const none = notice.addedUnits === 0;
  return (
    <Notice
      tone={none ? 'warning' : all ? 'success' : 'warning'}
      title={none ? '這筆訂單的商品目前都買不到' : all ? `已把上次的 ${notice.addedUnits} 份商品放進購物車` : `已放進 ${notice.addedUnits} 份，有些商品沒辦法照原數量加入`}
    >
      {notice.skipped.length ? (
        <ul className="mt-1 flex flex-col gap-0.5" aria-label="沒有加入或數量調整的商品">
          {notice.skipped.map((s) => (
            <li key={s.name}>
              <strong className="text-foreground">{s.name}</strong>：{s.text}
            </li>
          ))}
        </ul>
      ) : (
        '數量和上次一樣，結帳前還可以再調整。'
      )}
    </Notice>
  );
}
