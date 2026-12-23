import { toggleRestockRequest } from '@/app/actions/restock';
import { SubmitButton } from '@/components/common/submit-button';
import { IconBell } from '@/components/common/icons';

/** US-12.3 (#85): on a sold-out dish, ask to be told when it is back (or stop asking). */
export function RestockButton({ productId, slug, name, requested }: { productId: string; slug: string; name: string; requested: boolean }) {
  return (
    <form action={toggleRestockRequest} className="flex flex-col gap-1.5">
      <input type="hidden" name="product" value={productId} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="on" value={requested ? '0' : '1'} />
      {requested ? (
        <>
          <p className="text-sm text-success" role="status">
            已登記貨到通知，補貨時會在會員中心通知你一次。
          </p>
          <SubmitButton variant="secondary" className="w-full" ariaLabel={`取消 ${name} 的貨到通知`} pendingText="處理中…">
            取消貨到通知
          </SubmitButton>
        </>
      ) : (
        <SubmitButton className="w-full" ariaLabel={`${name} 貨到通知我`} pendingText="登記中…">
          <IconBell size={20} />
          貨到通知我
        </SubmitButton>
      )}
    </form>
  );
}
