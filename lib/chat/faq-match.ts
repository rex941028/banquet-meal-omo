import { FAQ, type FaqItem } from '@/lib/content/faq';
import { countHits, normalize } from './normalize';

/**
 * Extra match words per FAQ question (the question text itself is matched too).
 * Keyed by the question so lib/content/faq.ts stays the single source of answers;
 * a question without an entry here still matches on its own wording.
 */
export const FAQ_KEYWORDS: Record<string, readonly string[]> = {
  '可以宅配嗎？': ['宅配', '寄送', '運費', '送到家', '外送', '寄到'],
  '要去哪裡取貨？': ['地址', '在哪', '門市在', '哪裡取', '取貨地點', '新莊'],
  '門市幾點開？': ['營業時間', '幾點', '開門', '休息', '公休'],
  '取貨要帶什麼？': ['qr', '取貨碼', '帶什麼', '取貨要'],
  '拿到之後怎麼保存？': ['保存', '放多久', '保存期限', '冷藏', '放冰箱'],
  '有賣哪些東西？': ['賣什麼', '有哪些', '有什麼', '菜單'],
  '要退冰嗎？': ['退冰', '解凍', '要不要退'],
  '怎麼加熱？': ['加熱', '怎麼煮', '微波', '電鍋', '怎麼熱'],
  '有沒有過敏原？': ['過敏', '堅果', '海鮮', '蛋奶', '素食', '吃素'],
  '幾個人要買幾份？': ['幾人份', '份量', '幾個人', '夠不夠', '買幾份'],
  '有營養標示嗎？': ['營養', '熱量', '卡路里', '鈉'],
  '怎麼付款？': ['付款', '轉帳', '匯款', '帳號', '刷卡', '信用卡', '付錢'],
  '要在多久內轉帳？': ['多久內', '轉帳期限', '保留多久', '保留'],
  '超過期限沒轉帳會怎樣？': ['逾期', '過期', '沒轉', '來不及轉'],
  '轉帳後多久確認？': ['入帳', '確認', '轉好了', '轉完'],
  '可以取消訂單嗎？': ['取消', '不要了', '不想買'],
  '可以退貨嗎？': ['退貨', '退款', '壞掉', '有問題', '退錢'],
  '付款了但沒去拿會怎樣？': ['沒去拿', '忘記拿', '逾期未取', '沒取貨'],
  '點數怎麼用？': ['點數', '折抵', '紅利'],
  '怎麼去門市？': ['交通', '捷運', '公車', '開車', '怎麼去', '怎麼到'],
  '可以停車嗎？': ['停車', '車位'],
  '可以當婚禮小物或謝禮嗎？': ['小物', '謝禮', '伴手禮', '回禮'],
  '怎麼找真人客服？': ['真人', '客服', 'line', '電話'],
};

export interface FaqMatch {
  item: FaqItem;
  score: number;
}

/** Overlapping two-character slices; Chinese has no spaces, so bigrams stand in for words. */
function bigrams(text: string): Set<string> {
  const clean = text.replace(/[\s?？!！。，、,.]/g, '');
  const out = new Set<string>();
  for (let i = 0; i < clean.length - 1; i += 1) out.add(clean.slice(i, i + 2));
  return out;
}

/** Scores every FAQ against the question: 2 per keyword hit plus question-wording overlap. */
export function rankFaq(question: string, items: readonly FaqItem[] = FAQ): FaqMatch[] {
  const text = normalize(question);
  const asked = bigrams(text);
  return items
    .map((item) => {
      const keywordScore = countHits(text, FAQ_KEYWORDS[item.q] ?? []) * 2;
      const own = bigrams(normalize(item.q));
      let overlap = 0;
      for (const b of own) if (asked.has(b)) overlap += 1;
      return { item, score: keywordScore + overlap };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** Minimum score for a confident answer: one keyword, or two shared bigrams with the question. */
export const FAQ_MIN_SCORE = 2;

export function bestFaq(question: string, items: readonly FaqItem[] = FAQ): FaqMatch | null {
  const [top] = rankFaq(question, items);
  return top && top.score >= FAQ_MIN_SCORE ? top : null;
}
