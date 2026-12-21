// Demo-only: two weeks of 小約 chat turns, so the AI 客服紀錄 page and the MCP chat_summary tool
// have something to show (sample orders already come from lib/analytics/demo-history.ts).
// Fixed seed and relative to "now"; nothing is written to Supabase.
import type { ChatTurn } from '@/types/domain';

const DAY = 24 * 60 * 60 * 1000;

/** Small deterministic PRNG (mulberry32) so every server start shows the same history. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');
const TPE = 8 * 60 * 60 * 1000;
/** The Taipei day `daysAgo` days before now, at hh:mm Taipei time (shop hours, not server UTC). */
function taipeiAt(now: Date, daysAgo: number, hh: number, mm: number, ss = 0): Date {
  const local = new Date(now.getTime() + TPE - daysAgo * DAY);
  local.setUTCHours(hh, mm, ss, 0);
  return new Date(local.getTime() - TPE);
}

type TurnSeed = [question: string, answer: string, intent: string, tier: 0 | 3, followup: boolean];

const TURNS: TurnSeed[] = [
  ['有宅配嗎', '目前只提供會館門市自取，不提供宅配。', 'faq', 0, false],
  ['可以宅配到台中嗎', '目前只提供會館門市自取，不提供宅配。', 'faq', 0, false],
  ['門市幾點開', '新莊創始店每日 10:00–21:00 營業。', 'faq', 0, false],
  ['取貨要帶什麼', '出示會員中心的取貨 QR Code 就可以取貨。', 'faq', 0, false],
  ['轉帳後多久可以取貨', '門市核對入帳後會發出取貨 QR Code，通常在一個工作天內。', 'faq', 0, false],
  ['佛跳牆怎麼加熱', '佛光普照・頂級佛跳牆隔水加熱 20 分鐘即可。', 'product_info', 0, false],
  ['紅蟳米糕要蒸多久', '外鍋加 2 杯水蒸至開關跳起，再燜 5 分鐘。', 'product_info', 0, false],
  ['花膠雞湯有過敏原嗎', '花膠雞湯含魚類。', 'product_info', 0, false],
  ['油飯可以放多久', '招牌油飯冷凍 −18°C 以下可保存 90 天。', 'product_info', 0, false],
  ['佛跳牆還有貨嗎', '佛光普照・頂級佛跳牆目前門市還有現貨。', 'stock', 0, false],
  ['獅子頭有現貨嗎', '團圓滿堂・紅燒獅子頭目前門市還有現貨。', 'stock', 0, false],
  ['火鍋湯底還有嗎', '經典火鍋湯底＋湯圓門市剩不多，建議盡早下單。', 'stock', 0, false],
  ['四個人吃推薦什麼', '四人份推薦招牌油飯配花膠雞湯，再加一道紅燒獅子頭。', 'recommend', 0, false],
  ['過年請客要買哪些', '推薦佛跳牆、紅蟳米糕和東坡肉，宴客很有面子。', 'recommend', 0, false],
  ['有沒有適合送禮的', '柚香流心酥禮盒和綠豆椪禮盒都很適合送禮。', 'recommend', 0, false],
  ['我的訂單到哪了', '您最近一筆訂單已經可以取貨，請到會員中心查看取貨 QR Code。', 'order_status', 0, false],
  ['訂單還沒確認入帳', '門市核對入帳後就會更新，請不要重複轉帳。', 'order_status', 0, false],
  ['我有多少點', '您目前有 85 點，最近一批會在 11 個月後到期。', 'points', 0, false],
  ['點數可以折多少', '點數 1 點折 1 元，最多折抵小計的 20%。', 'points', 0, false],
  ['[轉帳截圖] 轉帳金額 NT$1,560 轉出帳號 ****12345', '截圖上的金額 NT$1,560 對得上您的訂單，門市核對入帳後就會發出取貨 QR Code。', 'transfer_receipt', 0, false],
  ['[轉帳截圖] 交易成功 金額 2,980', '截圖上的金額 NT$2,980 對不到您待轉帳的訂單，請傳到 LINE @609gshdb 由門市核對。', 'transfer_receipt', 3, true],
  ['你好', '您好，我是小約！可以問我商品、取貨、訂單或點數。', 'greeting', 0, false],
  ['佛跳牆壞掉了要退', '很抱歉讓您遇到這個狀況，已幫您轉給門市，請加 LINE @609gshdb 由專人協助。', 'handoff', 3, true],
  ['我要找真人客服', '好的，請加 LINE @609gshdb，門市人員會盡快回覆您。', 'handoff', 3, true],
  ['可以開公司發票嗎', '這個問題小約還答不出來，已記錄下來，請加 LINE @609gshdb 詢問。', 'unknown', 3, true],
  ['可以客製化菜色嗎', '這個問題小約還答不出來，已記錄下來，請加 LINE @609gshdb 詢問。', 'unknown', 3, true],
  ['有素食的嗎', '這個問題小約還答不出來，已記錄下來，請加 LINE @609gshdb 詢問。', 'unknown', 3, true],
  ['可以預訂 50 份嗎', '這個問題小約還答不出來，已記錄下來，請加 LINE @609gshdb 詢問。', 'unknown', 3, true],
];

/** Common questions show up more often than the long tail. */
const TURN_WEIGHTS = [6, 3, 4, 3, 3, 4, 2, 2, 2, 4, 2, 1, 3, 2, 2, 4, 2, 2, 1, 1, 1, 3, 1, 1, 2, 1, 2, 1];

export function demoChatHistory(now = new Date()): ChatTurn[] {
  const rand = rng(1221);
  const pool = TURNS.flatMap((t, i) => Array<TurnSeed>(TURN_WEIGHTS[i] ?? 1).fill(t));
  const turns: ChatTurn[] = [];
  for (let daysAgo = 14; daysAgo >= 1; daysAgo -= 1) {
    const count = 3 + Math.floor(rand() * 4);
    for (let k = 0; k < count; k += 1) {
      const [question, answer, intent, tier, followup] = pool[Math.floor(rand() * pool.length)]!;
      const at = taipeiAt(now, daysAgo, 8 + Math.floor(rand() * 15), Math.floor(rand() * 60), Math.floor(rand() * 60));
      const signedIn = rand() < 0.6;
      turns.push({
        id: `44444444-0000-4000-8000-${pad(turns.length + 1, 12)}`,
        sessionId: `demo-${pad(Math.floor(rand() * 1e6), 6)}`,
        // Signed-in turns are tied to no real account: the demo store has no member with this id.
        memberId: signedIn ? `22222222-0000-4000-8000-9${pad(1 + Math.floor(rand() * 40), 11)}` : null,
        question,
        answer,
        intent,
        tier,
        needsFollowup: followup,
        latencyMs: 40 + Math.floor(rand() * 260),
        // Older follow-ups were handled; the last three days are still open in the back office.
        followedUpAt: followup && daysAgo > 3 ? new Date(at.getTime() + 3 * 60 * 60 * 1000).toISOString() : null,
        createdAt: at.toISOString(),
      });
    }
  }
  return turns;
}
