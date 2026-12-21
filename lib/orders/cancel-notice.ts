import type { NoticeTone } from '@/components/ui/notice';

/** Message shown after the member cancels from the order page (?cancel=…, set by app/actions/orders.ts). */
export function cancelNotice(code: string | undefined, pointsUsed: number): { tone: NoticeTone; title: string; body: string } | null {
  switch (code) {
    case 'ok':
      return {
        tone: 'success',
        title: '訂單已取消',
        body: pointsUsed > 0 ? `保留的商品已經釋出，折抵的 ${pointsUsed} 點已退回你的點數。` : '保留的商品已經釋出。如果已經轉帳，請聯絡客服退款。',
      };
    case 'already':
      return { tone: 'info', title: '這筆訂單之前已經取消了', body: '不會重複退回點數。' };
    case 'NOT_PENDING':
      return { tone: 'warning', title: '這筆訂單已經不能取消', body: '入帳確認後就不能在線上取消。需要退貨請到門市辦理，或聯絡 LINE 客服。' };
    case 'NOT_FOUND':
      return { tone: 'danger', title: '找不到這筆訂單', body: '請回會員中心重新開啟訂單。' };
    default:
      return null;
  }
}
