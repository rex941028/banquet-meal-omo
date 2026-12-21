import type { TableStat } from '@/types/analytics';

/**
 * Tables shown on the system status board, with the information-system layer each feeds
 * (adapted from the Innovation-Design 揪居家「資料流與系統狀態」). `at` is the timestamp
 * column used for "last updated"; null when the table has none.
 */
export const STATUS_TABLES: { table: string; label: string; layer: TableStat['layer']; at: string | null }[] = [
  { table: 'orders', label: '訂單', layer: 'TPS', at: 'created_at' },
  { table: 'payments', label: '轉帳確認', layer: 'TPS', at: 'received_at' },
  { table: 'inventory_lots', label: '批號庫存', layer: 'TPS', at: null },
  { table: 'order_returns', label: '退貨', layer: 'TPS', at: 'created_at' },
  { table: 'order_refunds', label: '退款', layer: 'TPS', at: 'created_at' },
  { table: 'point_ledger', label: '點數異動', layer: 'TPS', at: 'created_at' },
  { table: 'notifications', label: '通知', layer: 'MIS', at: 'created_at' },
  { table: 'stock_adjustments', label: '庫存調整', layer: 'MIS', at: 'created_at' },
  { table: 'products', label: '商品', layer: 'MIS', at: 'created_at' },
  { table: 'members', label: '會員', layer: 'MIS', at: 'created_at' },
  { table: 'chat_turns', label: 'AI 客服紀錄', layer: 'BI', at: 'created_at' },
];

export const LAYER_LABEL: Record<TableStat['layer'], string> = {
  TPS: '交易處理系統：下單、確認入帳、取貨、退貨',
  MIS: '管理資訊系統：商品、會員、庫存調整與定期報表',
  DSS: '決策支援系統：營運模擬、三情境試算',
  BI: '商業智慧：熱銷、回購、AI 客服問題與 AI 摘要',
};
