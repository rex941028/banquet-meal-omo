import type { ChatTurn } from '@/types/domain';

export interface ChatStats {
  total: number;
  byTier: Record<0 | 1 | 2 | 3, number>;
  byIntent: { intent: string; count: number }[];
  /** Share of turns the bot could not answer itself (handoff or unknown), 0–1. */
  missRate: number;
  avgLatencyMs: number | null;
  openFollowups: number;
}

/** Plan §3: a model tier is only proposed once the miss rate stays above this. */
export const UPGRADE_MISS_RATE = 0.2;

export function chatStats(turns: readonly ChatTurn[]): ChatStats {
  const byTier: ChatStats['byTier'] = { 0: 0, 1: 0, 2: 0, 3: 0 };
  const intents = new Map<string, number>();
  let misses = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let openFollowups = 0;
  for (const t of turns) {
    byTier[t.tier] += 1;
    intents.set(t.intent, (intents.get(t.intent) ?? 0) + 1);
    if (t.intent === 'unknown' || t.intent === 'handoff') misses += 1;
    if (t.latencyMs !== null) {
      latencySum += t.latencyMs;
      latencyCount += 1;
    }
    if (t.needsFollowup && !t.followedUpAt) openFollowups += 1;
  }
  return {
    total: turns.length,
    byTier,
    byIntent: [...intents].map(([intent, count]) => ({ intent, count })).sort((a, b) => b.count - a.count),
    missRate: turns.length ? misses / turns.length : 0,
    avgLatencyMs: latencyCount ? Math.round(latencySum / latencyCount) : null,
    openFollowups,
  };
}

export const INTENT_LABEL: Record<string, string> = {
  greeting: '問候',
  faq: '常見問題',
  product_info: '商品資訊',
  product_list: '商品清單',
  stock: '庫存',
  recommend: '推薦配菜',
  order_status: '訂單查詢',
  points: '點數',
  transfer_receipt: '轉帳截圖',
  handoff: '轉真人',
  unknown: '答不出來',
  blocked: '擋下的指令',
};
