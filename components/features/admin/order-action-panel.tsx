'use client';
import { useActionState, useState } from 'react';
import type { Order } from '@/types/domain';
import { NEXT_STATUS } from '@/lib/data/repo';
import { STATUS_LABEL } from '@/lib/orders/status';
import { advanceOrder, cancelOrderAdmin, refundOrderAdmin, type FormState } from '@/app/actions/admin';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

const PRE_HANDOFF_REFUNDABLE = new Set<Order['status']>(['paid', 'preparing', 'ready_for_pickup']);
const POST_HANDOFF_REFUNDABLE = new Set<Order['status']>(['shipped', 'delivered', 'picked_up']);

export function OrderActionPanel({ order }: { order: Order }) {
  const [cancelState, cancelAction] = useActionState<FormState, FormData>(cancelOrderAdmin, null);
  const [refundState, refundAction] = useActionState<FormState, FormData>(refundOrderAdmin, null);
  const [confirmingForStatus, setConfirmingForStatus] = useState<Order['status'] | null>(null);
  const confirmingRefund = confirmingForStatus === order.status;

  const next = order.fulfillment === 'delivery' ? NEXT_STATUS[order.status] : undefined;
  const canCancel = order.status === 'pending_payment';
  const willRestock = PRE_HANDOFF_REFUNDABLE.has(order.status);
  const canRefund = willRestock || POST_HANDOFF_REFUNDABLE.has(order.status);
  const feedback = refundState ?? cancelState;

  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-border bg-card p-5">
      <h2 className="font-bold">訂單操作</h2>
      {feedback ? <Notice tone={feedback.ok ? 'success' : 'danger'}>{feedback.message}</Notice> : null}

      <div className="flex flex-wrap gap-2">
        {next ? (
          <form action={advanceOrder}>
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="to" value={next} />
            <SubmitButton variant="primary" pendingText="更新中…">
              推進為「{STATUS_LABEL[next]}」
            </SubmitButton>
          </form>
        ) : null}

        {canCancel ? (
          <form action={cancelAction}>
            <input type="hidden" name="orderId" value={order.id} />
            <SubmitButton variant="danger" pendingText="取消中…">
              取消待付款訂單
            </SubmitButton>
          </form>
        ) : null}

        {canRefund && !confirmingRefund ? (
          <button
            type="button"
            onClick={() => setConfirmingForStatus(order.status)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-primary bg-card px-4 text-[15px] font-bold text-primary-hover hover:bg-primary-soft"
          >
            辦理退款
          </button>
        ) : null}
      </div>

      {canRefund && confirmingRefund ? (
        <div className="flex flex-col gap-3 rounded-xl border border-primary bg-primary-soft p-4">
          <p className="text-sm font-bold text-primary-hover">確認執行整筆退款？</p>
          <p className="text-sm text-foreground">
            {willRestock
              ? '此訂單尚未出貨／取貨：退款後會將冷凍商品數量回補至對應據點最早未過期批號，並退回折抵點數與收回本筆累點。'
              : '此訂單已出貨或已取貨：依 −18°C 冷凍食品安全原則不會回補庫存，僅退回折抵點數並收回本筆累點（餘額不足最多扣至 0）。'}
          </p>
          <div className="flex flex-wrap gap-2">
            <form action={refundAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <SubmitButton variant="danger" pendingText="退款中…">
                確認退款
              </SubmitButton>
            </form>
            <button
              type="button"
              onClick={() => setConfirmingForStatus(null)}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input bg-card px-4 text-[15px] font-bold hover:bg-subtle"
            >
              返回
            </button>
          </div>
        </div>
      ) : null}

      {!next && !canCancel && !canRefund ? <p className="text-sm text-muted">此訂單目前沒有可執行的狀態操作。</p> : null}
    </section>
  );
}
