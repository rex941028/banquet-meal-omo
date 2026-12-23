import { SITE } from '@/lib/content/site';
// Chatbot types (spec Epic 22). Version 1 answers everything at Tier 0: rules, lookups and
// database queries, no model calls. Tier 1–2 are reserved for a model once logs prove the need.

/** 0 = rules / FAQ / DB lookup, 1 = simple model call, 2 = model with judgement, 3 = human handoff. */
export type ChatTier = 0 | 1 | 2 | 3;

export type ChatIntent =
  | 'greeting'
  | 'faq'
  | 'product_info'
  | 'product_list'
  | 'stock'
  | 'recommend'
  | 'order_status'
  | 'points'
  | 'transfer_receipt'
  | 'handoff'
  | 'unknown'
  | 'blocked';

export interface ChatLink {
  label: string;
  href: string;
}

export interface ChatReply {
  text: string;
  tier: ChatTier;
  intent: ChatIntent;
  links: ChatLink[];
  /** Suggested follow-up questions shown as buttons. */
  quickReplies: string[];
  /** True when staff should read this conversation (handoff, unknown twice, complaints). */
  needsFollowup: boolean;
}

/** Same placeholder as SITE.lineId / SITE.lineUrl: a mock screen until the shop has its own account. */
export const LINE_OA_ID = SITE.lineId;
export const LINE_OA_URL = SITE.lineUrl;

export const DEFAULT_QUICK_REPLIES = ['可以宅配嗎？', '怎麼付款？', '我的訂單到哪了', '推薦送禮'];
