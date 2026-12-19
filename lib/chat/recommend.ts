import type { ProductWithStock } from '@/types/domain';
import { normalize } from './normalize';
import { shortName } from './products';

/** Reads "8 個人", "十人", "預算 3000", "3,000 元" out of a question. Chinese numerals up to 99. */
export function parsePartyQuestion(text: string): { people: number | null; budget: number | null } {
  const t = normalize(text).replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const people = t.match(/(\d{1,3})\s*(?:個人|個大人|人|位|口)/)?.[1] ?? chineseNumber(t.match(/([一二兩三四五六七八九十]{1,3})\s*(?:個人|個大人|人|位|口)/)?.[1]);
  const budget =
    t.match(/預算\D{0,4}(\d{3,6})/)?.[1] ??
    t.match(/(\d{3,6})\s*(?:元|塊)/)?.[1] ??
    t.match(/(\d{1,3})\s*千/)?.[1]?.concat('000') ??
    null;
  return { people: people ? Number(people) : null, budget: budget ? Number(budget) : null };
}

function chineseNumber(s: string | undefined): string | null {
  if (!s) return null;
  const d: Record<string, number> = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (s === '十') return '10';
  const [tens, ones] = s.split('十');
  if (s.includes('十')) return String((tens ? (d[tens] ?? 1) : 1) * 10 + (ones ? (d[ones] ?? 0) : 0));
  return d[s] ? String(d[s]) : null;
}

/** "約 4 人份" → 4, "4–6 人份" → 4 (the safe lower bound), "8 入" → null (not a dish for a table). */
export function servingsOf(p: ProductWithStock): number | null {
  const m = p.servings.match(/(\d+)\s*(?:[–-]\s*\d+\s*)?人份/);
  return m ? Number(m[1]) : null;
}

export interface MenuLine {
  product: ProductWithStock;
  qty: number;
}

export interface MenuPlan {
  people: number;
  lines: MenuLine[];
  total: number;
  /** Set when the cheapest plan still exceeds the budget. */
  overBudget: boolean;
}

/** One soup course, two main courses and the staples, each sized for the whole party (column article 2). */
const COURSES: { category: string; label: string }[] = [
  { category: '湯品', label: '湯品' },
  { category: '主菜', label: '主菜' },
  { category: '主食', label: '主食' },
];

function pickCourse(candidates: ProductWithStock[], people: number, minDistinct: number): MenuLine[] {
  const lines: MenuLine[] = [];
  let covered = 0;
  let i = 0;
  // Different dishes first, then repeat from the top: variety beats a second pack of the same thing.
  while ((covered < people || lines.length < minDistinct) && candidates.length > 0 && i < 30) {
    const p = candidates[i % candidates.length]!;
    const line = lines.find((l) => l.product.id === p.id);
    if (line) line.qty += 1;
    else lines.push({ product: p, qty: 1 });
    covered += servingsOf(p) ?? 0;
    i += 1;
    if (lines.length >= minDistinct && covered >= people) break;
  }
  return lines;
}

/** 0 for a soup that serves the party with the least waste, larger the worse it fits. */
function soupFit(p: ProductWithStock, people: number): number {
  const n = servingsOf(p) ?? 0;
  return n >= people ? n - people : 100 + (people - n);
}

function totalOf(lines: MenuLine[]): number {
  return lines.reduce((sum, l) => sum + l.product.price * l.qty, 0);
}

/**
 * Builds a table for `people` from in-stock dishes. Uses the catalogue order first (the shop's
 * own featured order); when that breaks the budget it retries with the cheapest dishes.
 * Pure function: money stays integer TWD, nothing is reserved or ordered.
 */
export function planMenu(products: readonly ProductWithStock[], people: number, budget: number | null): MenuPlan {
  const sellable = products.filter((p) => p.isActive && p.status === 'ready' && p.available > 0 && servingsOf(p));
  const build = (order: (a: ProductWithStock, b: ProductWithStock) => number, oneSoupPot: boolean) =>
    COURSES.flatMap(({ category }) => {
      const pool = sellable.filter((p) => p.category === category).sort(order);
      // One soup pot for the table: the smallest soup that serves everyone comes first.
      if (category === '湯品' && oneSoupPot) pool.sort((a, b) => soupFit(a, people) - soupFit(b, people));
      return pickCourse(pool, people, category === '主菜' && people > 4 ? 2 : 1);
    });
  const featured = build(() => 0, true);
  if (budget === null || totalOf(featured) <= budget) {
    return { people, lines: featured, total: totalOf(featured), overBudget: false };
  }
  const cheapest = build((a, b) => a.price / (servingsOf(a) ?? 1) - b.price / (servingsOf(b) ?? 1), false);
  return { people, lines: cheapest, total: totalOf(cheapest), overBudget: totalOf(cheapest) > budget };
}

export function describePlan(plan: MenuPlan, budget: number | null): string {
  const list = plan.lines.map((l) => `· ${shortName(l.product.name)} ${l.qty} 份（${l.product.servings}）`).join('\n');
  const head = `${plan.people} 個人可以這樣配：`;
  const sum = `合計 NT$${plan.total.toLocaleString('en-US')}`;
  const tail = plan.overBudget && budget !== null
    ? `這已經是最省的配法，比預算 NT$${budget.toLocaleString('en-US')} 多一點，可以少一道主食或改小份量的湯。`
    : budget !== null
      ? `在預算 NT$${budget.toLocaleString('en-US')} 以內。`
      : '想控制預算的話，跟我說「預算多少元」，我再幫您算一次。';
  return `${head}\n${list}\n${sum}。${tail}`;
}

export function isRecommendQuestion(text: string): boolean {
  const t = normalize(text);
  return /推薦|怎麼配|配菜|買什麼|買哪些|吃什麼|幾道|建議/.test(t) || /\d+\s*(個人|人|位)|[一二兩三四五六七八九十]+\s*(個人|人|位)/.test(t) && /買|吃|配|預算|要/.test(t);
}
