import 'server-only';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getRepo } from '@/lib/data';
import { isDemo } from '@/lib/env';
import { loadReport, loadSource } from '@/lib/analytics/load';
import { parseRange, RANGE_ERROR } from '@/lib/analytics/metrics';
import { kpiCards } from '@/lib/analytics/kpis';
import { todayAlerts } from '@/lib/analytics/today';
import { coPurchase, topPairs } from '@/lib/analytics/co-purchase';
import { chatSummary } from './chat-summary';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const json = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true });

const period = {
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30).describe('最近 7、30 或 90 天'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('自訂起日 YYYY-MM-DD（台北時間），要和 to 一起給'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('自訂迄日 YYYY-MM-DD'),
};

/** Same range rules as the back-office reports and /api/analytics/v1. */
function rangeFrom(args: { days: number; from?: string; to?: string }) {
  const raw: Record<string, string> = args.from && args.to ? { from: args.from, to: args.to } : { days: String(args.days) };
  return parseRange(raw);
}

/**
 * 22.13: a read-only MCP server over the same figures as 後台數據分析 (補充 US-13) and
 * /api/analytics/v1, so an AI assistant can answer the venue's questions in plain words.
 * Aggregates only: no member names, phones or order numbers; chat questions are masked.
 * Like the analytics API, it reads with the service role because an MCP client has no session.
 */
export function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: 'banquet-meal-omo', version: '1.0.0' },
    {
      instructions:
        '喜宴好味（喜宴菜冷凍料理，會館門市自取、轉帳付款）的唯讀營運數字，和後台「數據分析」同一套算法。金額為新台幣整數，比率是 0–1。' +
        '回傳 sample=true 時含展示用的示範資料。只能查詢，不能下單、改庫存或改訂單，也拿不到顧客姓名與電話。',
    },
  );

  server.registerTool(
    'sales_report',
    {
      title: '銷售報表',
      description: '指定期間的營收、訂單數、客單價、與前一期比較、每日營收、熱銷商品、分類占比、新舊客、庫存天數、快到期批號、滯銷品、取貨率／取消率／退貨率與點數。',
      inputSchema: period,
      annotations: READ_ONLY,
    },
    async (args) => {
      const parsed = rangeFrom(args);
      if (!parsed.range) return fail(RANGE_ERROR[parsed.error]);
      const { report } = await loadReport(parsed.range, { asService: true });
      return json(report);
    },
  );

  server.registerTool(
    'kpi_cards',
    {
      title: 'KPI 達成狀況',
      description: '後台 KPI 卡：每項指標的實際值、目標與是否達標（樣本太少時會標示）。',
      inputSchema: period,
      annotations: READ_ONLY,
    },
    async (args) => {
      const parsed = rangeFrom(args);
      if (!parsed.range) return fail(RANGE_ERROR[parsed.error]);
      const { report } = await loadReport(parsed.range, { asService: true });
      return json({ from: report.from, to: report.to, sample: report.sample, kpis: kpiCards(report) });
    },
  );

  server.registerTool(
    'today_alerts',
    {
      title: '今天要處理的事',
      description: '低於安全庫存、批號快到期或已過期、待退款、待跟進客服等今天需要處理的提醒，以及完整的庫存警示清單。',
      annotations: READ_ONLY,
    },
    async () => {
      const src = await loadSource({ asService: true });
      const alerts = todayAlerts(src).map((a) => ({ key: a.key, tone: a.tone, title: a.title, detail: a.detail, count: a.count }));
      return json({ sample: src.sample, alerts, stockAlerts: src.stockAlerts });
    },
  );

  server.registerTool(
    'bought_together',
    {
      title: '常一起買的商品',
      description: '期間內同一張已付款訂單裡最常一起出現的商品組合，可用來設計組合價或加價購。',
      inputSchema: { ...period, top: z.number().int().min(1).max(30).default(10) },
      annotations: READ_ONLY,
    },
    async (args) => {
      const parsed = rangeFrom(args);
      if (!parsed.range) return fail(RANGE_ERROR[parsed.error]);
      const src = await loadSource({ asService: true, from: parsed.range.from, days: parsed.range.days });
      const fromIso = new Date(`${parsed.range.from}T00:00:00+08:00`).toISOString();
      const toIso = new Date(`${parsed.range.to}T23:59:59.999+08:00`).toISOString();
      const orders = src.orders.filter((o) => o.createdAt >= fromIso && o.createdAt <= toIso);
      const name = new Map(src.products.map((p) => [p.id, p.name]));
      const pairs = topPairs(coPurchase(orders), args.top).map((p) => ({ a: name.get(p.a) ?? p.a, b: name.get(p.b) ?? p.b, orders: p.count }));
      return json({ from: parsed.range.from, to: parsed.range.to, sample: src.sample, pairs });
    },
  );

  server.registerTool(
    'list_products',
    {
      title: '商品資料',
      description: '商品的分類、售價、份量、過敏原、是否上架，以及現有批號的總數量。可依分類篩選。',
      inputSchema: { category: z.string().optional().describe('例如 湯品、主菜、主食、火鍋、禮盒') },
      annotations: READ_ONLY,
    },
    async ({ category }) => {
      const src = await loadSource({ asService: true });
      const onHand = new Map<string, number>();
      for (const l of src.lots) onHand.set(l.productId, (onHand.get(l.productId) ?? 0) + l.qty);
      return json(
        src.products
          .filter((p) => !category || p.category === category)
          .map((p) => ({
            name: p.name,
            category: p.category,
            price: p.price,
            servings: p.servings,
            allergens: p.allergens,
            onSale: p.isActive && p.status === 'ready',
            onHand: onHand.get(p.id) ?? 0,
          })),
      );
    },
  );

  server.registerTool(
    'chat_summary',
    {
      title: '小約客服紀錄摘要',
      description:
        'AI 客服「小約」最近 N 天的對話統計：各意圖與層級筆數、答不出來或轉真人的比例、是否超過 20% 升級門檻、最常答不出來的問題、還沒處理的待跟進。',
      inputSchema: { days: z.number().int().min(1).max(90).default(14) },
      annotations: READ_ONLY,
    },
    async ({ days }) => {
      if (!isDemo()) {
        // The live chat log is admin-only through RLS; only the follow-up count is in the analytics source.
        const src = await loadSource({ asService: true });
        return json({ days, openFollowups: src.openChatFollowups, note: '正式資料目前只提供待跟進筆數；完整統計請看後台 AI 客服紀錄。' });
      }
      return json(chatSummary(await getRepo().listChatTurns({ limit: 1000 }), days));
    },
  );

  return server;
}
