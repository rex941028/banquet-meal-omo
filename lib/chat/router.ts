// Stage 1–2: the Tier 0 router. Every rule is a plain function over the question and read-only
// lookups; nothing here calls a model, writes data or reveals another member's orders.
import type { Member, Order, PointEntry, ProductWithStock } from '@/types/domain';
import { STATUS_LABEL } from '@/lib/orders/status';
import { formatDateTime, formatTWD } from '@/lib/utils';
import { bestFaq } from './faq-match';
import { hasAny, normalize } from './normalize';
import { describeProduct, detectAspect, matchProducts, productHref, shortName } from './products';
import { describePlan, isRecommendQuestion, parsePartyQuestion, planMenu } from './recommend';
import { matchTransfer, parseTransferText } from './receipt';
import { looksLikeInjection } from './security';
import {
  DEFAULT_QUICK_REPLIES,
  LINE_OA_ID,
  LINE_OA_URL,
  type ChatIntent,
  type ChatLink,
  type ChatReply,
  type ChatTier,
} from './types';

/** Read-only data the router may use. Order and point lookups are always scoped to `member`. */
export interface ChatDeps {
  member: Member | null;
  listProducts(): Promise<ProductWithStock[]>;
  listMemberOrders(memberId: string): Promise<Order[]>;
  listPointEntries(memberId: string): Promise<PointEntry[]>;
}

export interface ChatInput {
  text: string;
  /** Text read from a transfer screenshot in the browser (stage 5). */
  ocrText?: string;
  /** How many of the bot's previous answers in a row were "unknown"; the second one hands off. */
  unknownStreak?: number;
}

const LINE_LINK: ChatLink = { label: `LINE ${LINE_OA_ID}`, href: LINE_OA_URL };
const LOGIN_LINK: ChatLink = { label: '登入會員', href: '/login?next=/account' };

function reply(
  intent: ChatIntent,
  tier: ChatTier,
  text: string,
  extra: Partial<Pick<ChatReply, 'links' | 'quickReplies' | 'needsFollowup'>> = {},
): ChatReply {
  return { intent, tier, text, links: extra.links ?? [], quickReplies: extra.quickReplies ?? [], needsFollowup: extra.needsFollowup ?? false };
}

const GREETING = /^(你好|您好|哈囉|嗨|hi|hello|hey|在嗎|有人嗎|早安|午安|晚安|安安)[!！?？~。.\s]*$/;
const COMPLAINT_WORDS = ['客訴', '投訴', '不新鮮', '壞掉', '異味', '吃壞', '拉肚子', '發霉', '有蟲', '少寄', '少給', '漏給', '態度'];
const MONEY_WORDS = ['退款', '退錢', '退費'];
const HANDOFF_WORDS = ['真人', '專人', '客服', '人工', '轉接', '大量訂購', '團購', '議價', '打折', '公司訂', '企業訂'];
const ORDER_NUMBER = /BM\d{12}/i;
const ORDER_WORDS = ['我的訂單', '訂單狀態', '訂單到', '查訂單', '訂單查詢', '到哪', '轉了沒', '入帳了沒', '確認了沒', '可以取貨了', '取貨碼', '我的qr'];
const MY_POINTS = /(我|我的).{0,4}點數|點數.{0,3}(剩|多少|幾點|餘額|到期|過期)|多少點/;

function handoff(text: string): ChatReply {
  return reply('handoff', 3, `${text}請加 LINE 官方帳號 ${LINE_OA_ID}，由門市同仁為您處理，訊息會在營業時間內回覆。`, {
    links: [LINE_LINK],
    needsFollowup: true,
  });
}

function orderLine(o: Order): string {
  const status = STATUS_LABEL[o.status];
  const due =
    o.status === 'pending_payment' && o.expiresAt
      ? `，請在 ${formatDateTime(o.expiresAt)} 前完成轉帳`
      : o.status === 'ready_for_pickup' && o.pickupDueAt
        ? `，請在 ${formatDateTime(o.pickupDueAt)} 前到門市取貨`
        : '';
  return `· ${o.number}：${status}，${formatTWD(o.total)}${due}`;
}

async function answerOrders(text: string, deps: ChatDeps): Promise<ChatReply> {
  if (!deps.member) {
    return reply('order_status', 0, '查訂單要先登入會員，登入後我只會查您自己的訂單。', { links: [LOGIN_LINK] });
  }
  const orders = await deps.listMemberOrders(deps.member.id);
  const wanted = text.match(ORDER_NUMBER)?.[0]?.toUpperCase();
  if (wanted) {
    const found = orders.find((o) => o.number.toUpperCase() === wanted);
    // Same answer whether the order is someone else's or does not exist: never confirm other members' orders.
    if (!found) return reply('order_status', 0, `在您的帳號裡找不到 ${wanted}，請確認編號，或到會員中心查看全部訂單。`, { links: [{ label: '會員中心', href: '/account' }] });
    return reply('order_status', 0, orderLine(found).slice(2), { links: [{ label: '查看訂單', href: `/account/orders/${found.id}` }] });
  }
  if (orders.length === 0) return reply('order_status', 0, '您目前還沒有訂單。', { links: [{ label: '看菜單', href: '/products' }] });
  const recent = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  return reply('order_status', 0, `您最近的訂單：\n${recent.map(orderLine).join('\n')}`, {
    links: recent.map((o) => ({ label: o.number, href: `/account/orders/${o.id}` })),
  });
}

async function answerPoints(deps: ChatDeps): Promise<ChatReply> {
  if (!deps.member) return reply('points', 0, '查點數要先登入會員。', { links: [LOGIN_LINK] });
  const entries = await deps.listPointEntries(deps.member.id);
  const next = entries
    .filter((e) => (e.remaining ?? 0) > 0 && e.expiresAt)
    .sort((a, b) => (a.expiresAt ?? '').localeCompare(b.expiresAt ?? ''))[0];
  const expiry = next?.expiresAt ? `其中 ${next.remaining} 點會在 ${formatDateTime(next.expiresAt)} 到期。` : '';
  return reply('points', 0, `您目前有 ${deps.member.points} 點，結帳時可以折抵。${expiry}`, { links: [{ label: '點數明細', href: '/account/points' }] });
}

async function answerReceipt(ocrText: string, deps: ChatDeps): Promise<ChatReply> {
  if (!deps.member) return reply('transfer_receipt', 0, '要對轉帳截圖，請先登入會員，我才找得到您的訂單。', { links: [LOGIN_LINK] });
  const fields = parseTransferText(ocrText);
  if (fields.amount === null) {
    return reply('transfer_receipt', 0, '我從截圖裡讀不到轉帳金額。可以換一張清楚一點的截圖，或直接告訴我金額。', { quickReplies: ['我的訂單到哪了'] });
  }
  const orders = await deps.listMemberOrders(deps.member.id);
  const matches = matchTransfer(fields, orders);
  const tail = fields.accountTail ? `（轉出帳號末五碼 ${fields.accountTail}）` : '';
  if (matches.length === 1) {
    const o = matches[0]!;
    return reply('transfer_receipt', 0, `截圖上的金額 ${formatTWD(fields.amount)}${tail}對得上訂單 ${o.number}。門市核對入帳後，會員中心就會出現取貨 QR Code，請不要重複轉帳。`, {
      links: [{ label: '查看訂單', href: `/account/orders/${o.id}` }],
    });
  }
  if (matches.length > 1) {
    return reply('transfer_receipt', 0, `截圖上的金額 ${formatTWD(fields.amount)}，您有 ${matches.length} 筆待轉帳訂單是這個金額：${matches.map((o) => o.number).join('、')}。門市會依入帳時間核對。`, {
      links: matches.map((o) => ({ label: o.number, href: `/account/orders/${o.id}` })),
    });
  }
  return reply('transfer_receipt', 3, `截圖上的金額 ${formatTWD(fields.amount)} 對不到您待轉帳的訂單。如果確定已經轉帳，請把截圖傳到 LINE ${LINE_OA_ID}，由門市幫您核對。`, {
    links: [LINE_LINK],
    needsFollowup: true,
  });
}

/** Answers one message. Rules run from most specific to most general; the first match wins. */
export async function answerChat(input: ChatInput, deps: ChatDeps): Promise<ChatReply> {
  if (input.ocrText && input.ocrText.trim()) return answerReceipt(input.ocrText, deps);

  const text = normalize(input.text);
  if (!text) {
    return reply('greeting', 0, '您好，我是小約。可以問我菜色、加熱方式、取貨或訂單的問題。', { quickReplies: DEFAULT_QUICK_REPLIES });
  }
  if (looksLikeInjection(input.text)) {
    return reply('blocked', 0, '這個我沒辦法幫忙。我可以回答菜色、取貨、付款和訂單的問題。', { quickReplies: DEFAULT_QUICK_REPLIES });
  }
  if (hasAny(text, COMPLAINT_WORDS)) return handoff('很抱歉讓您遇到這個狀況。');
  if (hasAny(text, MONEY_WORDS)) return handoff('退款要由門市同仁核對訂單與付款紀錄，小約不能代為承諾。');
  if (hasAny(text, HANDOFF_WORDS)) return handoff('好的，幫您轉給真人。');
  if (GREETING.test(text)) {
    return reply('greeting', 0, `您好，我是小約${deps.member ? `，${deps.member.displayName}` : ''}！想問什麼呢？`, { quickReplies: DEFAULT_QUICK_REPLIES });
  }
  if (ORDER_NUMBER.test(input.text) || hasAny(text, ORDER_WORDS)) return answerOrders(input.text, deps);
  if (MY_POINTS.test(text)) return answerPoints(deps);

  const products = await deps.listProducts();
  if (isRecommendQuestion(text)) {
    const { people, budget } = parsePartyQuestion(text);
    if (/送禮|謝禮|回禮|伴手禮|小物/.test(text)) {
      const faq = bestFaq('可以當婚禮小物或謝禮嗎');
      if (faq) return reply('recommend', 0, faq.item.a, { links: [{ label: '看菜單', href: '/products' }] });
    }
    const plan = planMenu(products, people ?? 4, budget);
    if (plan.lines.length === 0) return reply('recommend', 0, '目前可以配成一桌的菜暫時缺貨，請先看看菜單。', { links: [{ label: '看菜單', href: '/products' }] });
    return reply('recommend', 0, `${people ? '' : '先用 4 個人幫您配，'}${describePlan(plan, budget)}`, {
      links: plan.lines.map((l) => ({ label: shortName(l.product.name), href: productHref(l.product) })),
      quickReplies: ['8 個人預算 4000 元', '怎麼加熱？'],
    });
  }

  const dishes = matchProducts(text, products);
  if (dishes.length > 0) {
    const aspect = detectAspect(text);
    const shown = dishes.slice(0, 3);
    return reply(aspect === 'stock' ? 'stock' : 'product_info', 0, shown.map((p) => describeProduct(p, aspect)).join('\n'), {
      links: shown.map((p) => ({ label: shortName(p.name), href: productHref(p) })),
    });
  }

  const faq = bestFaq(text);
  if (faq) {
    const contact = ['退貨', '聯絡', '逾期未取', '送禮'].includes(faq.item.category);
    return reply('faq', 0, faq.item.a, { links: contact ? [LINE_LINK] : [] });
  }

  if ((input.unknownStreak ?? 0) >= 1) return handoff('這題我還不太會回答。');
  return reply('unknown', 0, '這題我還不太確定。可以換個說法，或點下面的常見問題；也可以直接找真人。', {
    quickReplies: [...DEFAULT_QUICK_REPLIES, '找真人'],
    needsFollowup: true,
  });
}
