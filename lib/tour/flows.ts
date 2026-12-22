// Back-office guided tours (補充 US-14.2, #136). Each step names the page and the element it points
// at; a step whose element is missing (e.g. no transfer waiting) is shown centred instead (AC-2).
export interface TourStep {
  path: string;
  /** CSS selector; the first match is highlighted. */
  target: string;
  title: string;
  body: string;
}
export interface TourFlow {
  id: string;
  label: string;
  steps: TourStep[];
}

export const TOUR_FLOWS: TourFlow[] = [
  {
    id: 'order',
    label: '顧客下單到結帳',
    steps: [
      { path: '/products', target: 'form[aria-label="搜尋菜名"]', title: '找菜', body: '顧客從菜單搜尋菜名，或用分類、價格、葷素篩選。' },
      { path: '/products', target: 'nav[aria-label="商品分類"]', title: '分類與排序', body: '分類可以左右滑動；排序可選推薦、價格高低或有現貨優先。' },
      { path: '/cart', target: '[data-tour="cart-checkout"]', title: '購物車', body: '調整數量後按「前往結帳」。下單時才保留庫存，取貨時才扣實體庫存。' },
      { path: '/checkout', target: '[data-tour="checkout-submit"]', title: '結帳', body: '只提供門市自取、轉帳付款。顧客同意須知後送出，就會拿到轉帳資訊。' },
    ],
  },
  {
    id: 'transfer',
    label: '轉帳對帳到取貨',
    steps: [
      { path: '/admin/orders', target: 'form[aria-label="篩選訂單"]', title: '找訂單', body: '用訂單編號、會員、狀態或日期找到要對帳的訂單。' },
      { path: '/admin/orders', target: '[data-tour="confirm-transfer"]', title: '確認入帳', body: '核對銀行入帳金額後按「確認入帳」，顧客才會收到取貨 QR。' },
      { path: '/admin/inbox', target: 'main h1', title: '通知', body: '新的待確認轉帳會出現在右上角「通知」，點一下就到該筆訂單。' },
    ],
  },
  {
    id: 'pickup',
    label: '門市核銷',
    steps: [
      { path: '/store', target: '[data-tour="store-scan"]', title: '掃描取貨 QR', body: '顧客出示票夾裡的取貨 QR，掃描或輸入 6 位數號碼。' },
      { path: '/store', target: 'main h1', title: '交給顧客', body: '查到訂單後核對品項，按「已交給顧客，完成核銷」才會扣實體庫存。' },
      { path: '/store/returns', target: 'main h1', title: '退貨', body: '退貨依冷凍、常溫或雜貨處理，退款由門市登記。' },
    ],
  },
  {
    id: 'label',
    label: '商品上架與食品標示',
    steps: [
      { path: '/admin/products', target: '[data-tour="products-table"]', title: '商品列表', body: '看每道菜的價格、上架狀態，以及食品標示是否填完。' },
      { path: '/admin/products/ec-sp-005', target: '[data-tour="product-form"]', title: '食品標示', body: '名稱、內容物、過敏原、淨重、保存方式與原產地都填完，才能上架。' },
    ],
  },
  {
    id: 'stock',
    label: '庫存與效期警示',
    steps: [
      { path: '/admin/inventory', target: '[data-tour="lots-table"]', title: '批號與庫存', body: '每個批號的數量與到期日；盤點有差異時在這裡調整並寫原因。' },
      { path: '/admin/alerts', target: 'ul[aria-label="警示"]', title: '效期與低庫存', body: '低於安全庫存、30 天內到期的批號會列在這裡，7 天內會變紅。' },
    ],
  },
  {
    id: 'report',
    label: '報表與模擬',
    steps: [
      { path: '/admin/analytics', target: '[data-tour="today-stats"]', title: '今日總覽', body: '今天營收、確認的訂單與待處理事項。' },
      { path: '/admin/analytics/reports', target: 'main h2', title: '銷售報表', body: '依期間看營收、熱銷商品與回購，也能匯出。' },
      { path: '/admin/analytics/simulate', target: 'section[aria-labelledby="sim-in"]', title: '模擬', body: '調整訂單數、客單價或逾期率，看保守、基準、樂觀三種情境的營收，不會改到資料。' },
    ],
  },
];

export const flowById = (id: string | null | undefined): TourFlow | undefined => TOUR_FLOWS.find((f) => f.id === id);

/** What the browser remembers (localStorage): the flow, the step, and whether it is showing. */
export interface TourState {
  flowId: string;
  step: number;
  active: boolean;
}

export function startTour(flowId: string): TourState | null {
  return flowById(flowId) ? { flowId, step: 0, active: true } : null;
}

/** null once the last step is done. */
export function nextStep(s: TourState): TourState | null {
  const flow = flowById(s.flowId);
  if (!flow || s.step + 1 >= flow.steps.length) return null;
  return { ...s, step: s.step + 1 };
}

export const prevStep = (s: TourState): TourState => ({ ...s, step: Math.max(0, s.step - 1) });

/** AC-3: skipping keeps the place so the tour can continue later. */
export const skipTour = (s: TourState): TourState => ({ ...s, active: false });

/** A saved state the launcher can offer to continue, if it still fits the flows. */
export function resumable(s: TourState | null): TourState | null {
  const flow = flowById(s?.flowId);
  if (!s || !flow || !Number.isInteger(s.step) || s.step < 0 || s.step >= flow.steps.length) return null;
  return s;
}

export function parseTourState(raw: string | null): TourState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TourState>;
    return resumable({ flowId: String(v.flowId ?? ''), step: Number(v.step), active: Boolean(v.active) });
  } catch {
    return null;
  }
}

/**
 * AC-4: where the explanation box goes. Phones get a box docked to the bottom; wider screens put it
 * under the element, or above when there is no room, always inside the viewport.
 */
export function placeCard(
  target: { top: number; bottom: number; left: number } | null,
  viewport: { width: number; height: number },
  card: { width: number; height: number },
): { top: number; left: number; width: number } {
  const margin = 12;
  const width = Math.min(card.width, viewport.width - margin * 2);
  if (!target || viewport.width < 640) {
    const top = target ? viewport.height - card.height - margin : Math.max(margin, (viewport.height - card.height) / 2);
    return { top: Math.max(margin, top), left: (viewport.width - width) / 2, width };
  }
  const below = target.bottom + margin;
  const top = below + card.height <= viewport.height - margin ? below : Math.max(margin, target.top - card.height - margin);
  const left = Math.min(Math.max(margin, target.left), viewport.width - width - margin);
  return { top, left, width };
}
