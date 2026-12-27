// Preorder campaigns (US-12.1). The database is the source of truth
// (preorder_campaigns, preorder_items and place_preorder in
// supabase/migrations/20261219190000_preorders.sql); this module mirrors it for
// the preorder pages and the demo data driver. Change both together.
import type { PreorderCampaign, PreorderItem } from '@/types/domain';

const TAIPEI_OFFSET_MS = 8 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export type CampaignState = 'upcoming' | 'open' | 'closed';

export function campaignState(c: Pick<PreorderCampaign, 'isActive' | 'opensAt' | 'closesAt'>, now: Date): CampaignState {
  if (!c.isActive || now < new Date(c.opensAt)) return now >= new Date(c.closesAt) ? 'closed' : 'upcoming';
  return now < new Date(c.closesAt) ? 'open' : 'closed';
}

export function earlyBird(c: Pick<PreorderCampaign, 'earlyUntil'>, now: Date): boolean {
  return Boolean(c.earlyUntil) && now < new Date(c.earlyUntil!);
}

/** The price charged now: the early price until early_until, then the normal price. Never above the normal price. */
export function preorderPrice(item: Pick<PreorderItem, 'price' | 'earlyPrice'>, c: Pick<PreorderCampaign, 'earlyUntil'>, now: Date): number {
  return item.earlyPrice !== null && earlyBird(c, now) ? Math.min(item.earlyPrice, item.price) : item.price;
}

/** Mirrors save_preorder_campaign: why this early price cannot be saved; null when it can. */
export function earlyPriceError(product: { name: string; price: number }, earlyPrice: number | null): string | null {
  return earlyPrice !== null && earlyPrice >= product.price ? `早鳥價要低於原價：${product.name}的原價是 NT$${product.price}` : null;
}

export function remaining(item: Pick<PreorderItem, 'quota' | 'sold'>): number {
  return Math.max(item.quota - item.sold, 0);
}

export function taipeiToday(now: Date): string {
  return new Date(now.getTime() + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

/** Pickup dates the customer can choose: within the campaign range and after today (Taipei). */
export function pickupDates(c: Pick<PreorderCampaign, 'pickupFrom' | 'pickupTo'>, now: Date): string[] {
  const today = taipeiToday(now);
  const out: string[] = [];
  for (let t = Date.parse(`${c.pickupFrom}T00:00:00Z`); t <= Date.parse(`${c.pickupTo}T00:00:00Z`); t += DAY_MS) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (d > today) out.push(d);
  }
  return out;
}

/** 暫定，待會館確認. Mirrors _preorders_due. */
export const PREORDER_HOLD_DAYS = 3;

/** From this many days before its pickup date, stock on hand goes to a paid preorder first. */
export function holdsStock(pickupOn: string, now: Date): boolean {
  return pickupOn <= taipeiToday(new Date(now.getTime() + PREORDER_HOLD_DAYS * DAY_MS));
}

export function validPickupDate(c: Pick<PreorderCampaign, 'pickupFrom' | 'pickupTo'>, date: string, now: Date): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && pickupDates(c, now).includes(date);
}

/** "還有 3 天 4 小時截止" / "還有 5 小時截止". */
export function closesIn(closesAt: string, now: Date): string {
  const ms = new Date(closesAt).getTime() - now.getTime();
  if (ms <= 0) return '已截止';
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `還有 ${days} 天 ${hours % 24} 小時截止`;
  return hours > 0 ? `還有 ${hours} 小時截止` : `還有 ${Math.max(Math.ceil(ms / 60_000), 1)} 分鐘截止`;
}

export const PREORDER_RULES = [
  '預購份數另外計算，不占用門市現貨；額滿或截止後就不能再訂。取貨日前 3 天起，門市庫存會先留給已付款的預購（暫定，待會館確認）。',
  '早鳥期間以早鳥價計價，之後恢復原價。',
  '下單後 24 小時內轉帳；取貨期限從你選的取貨日起算 5 天。',
  '預購訂單不能使用優惠券、滿額活動與點數折抵（暫定，待會館確認）。',
] as const;
