import 'server-only';

/**
 * 補充 US-13.8: every outside service the shop talks to, or will. A connector is "on" when its
 * environment variables are set; "reserved" ones already have an adapter interface in
 * lib/integrations/adapters.ts, so wiring one up is: set the variables, implement the adapter.
 * Only presence is checked: values are never read into the page.
 */
export type ConnectorState = 'on' | 'off' | 'reserved';

export interface Connector {
  key: string;
  name: string;
  purpose: string;
  env: string[];
  /** Where it plugs in. */
  hook: string;
  /** Reserved = interface ready, no provider chosen yet. */
  reserved: boolean;
}

export const CONNECTORS: Connector[] = [
  { key: 'supabase', name: 'Supabase 資料庫', purpose: '商品、訂單、點數、退貨的正式資料；沒設定時用展示模式', env: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'], hook: 'lib/data/supabase/repo.ts', reserved: false },
  { key: 'service', name: 'Supabase 服務金鑰', purpose: '每日排程與 AI 客服紀錄寫入', env: ['SUPABASE_SERVICE_ROLE_KEY'], hook: 'lib/data/supabase/server.ts', reserved: false },
  { key: 'cron', name: 'Vercel 排程', purpose: '每日點數到期、取貨提醒、逾期處理、未轉帳取消', env: ['CRON_SECRET'], hook: 'app/api/cron/*', reserved: false },
  { key: 'gemini', name: 'Google Gemini', purpose: '數據分析頁的 AI 經營摘要', env: ['GEMINI_API_KEY'], hook: 'lib/analytics/ai-summary.ts', reserved: false },
  { key: 'analytics-api', name: '唯讀統計 API', purpose: '給 Power BI、Looker Studio、Google 試算表拉報表', env: ['ANALYTICS_API_TOKEN'], hook: 'app/api/analytics/v1/route.ts', reserved: false },
  { key: 'line', name: 'LINE Messaging API', purpose: '取貨通知、到期提醒改用 LINE 推播（目前只記在站內通知）', env: ['LINE_CHANNEL_ACCESS_TOKEN'], hook: 'lib/integrations/adapters.ts → MessageChannel', reserved: true },
  { key: 'bank', name: '銀行對帳', purpose: '自動比對轉帳末五碼與金額，減少人工確認入帳', env: ['BANK_RECON_API_URL', 'BANK_RECON_API_KEY'], hook: 'lib/integrations/adapters.ts → BankStatementSource', reserved: true },
  { key: 'einvoice', name: '電子發票', purpose: '取貨後開立電子發票（#43 載具／統編）', env: ['EINVOICE_API_URL', 'EINVOICE_API_KEY'], hook: 'lib/integrations/adapters.ts → EInvoiceProvider', reserved: true },
];

export function connectorState(c: Connector, env: Record<string, string | undefined> = process.env): ConnectorState {
  const on = c.env.every((k) => Boolean(env[k]));
  if (on) return 'on';
  return c.reserved ? 'reserved' : 'off';
}
