import 'server-only';
import type { AiSummary, AnalyticsReport } from '@/types/analytics';
import { promptFacts, ruleInsights } from './insights';

/**
 * 補充 US-13.7: a short business summary written by Gemini from aggregate numbers.
 * Optional: without GEMINI_API_KEY, or when the call fails or times out, the rule
 * insights are returned instead, so the page never breaks and costs nothing by default.
 */
export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL || 'gemini-flash-latest';
}

export function buildPrompt(r: AnalyticsReport): string {
  return [
    '你是喜宴調理包電商（門市自取、銀行轉帳）的營運顧問。',
    '根據下面的統計數字，用繁體中文寫 3 到 5 點經營建議，每點一句、40 字以內，先講結論再講做法。',
    '只根據數字推論，不要編造沒有給的資料；樣本少時要提醒數字僅供參考。只輸出條列，每行以「- 」開頭。',
    r.sample ? '注意：這是展示模式的示範資料。' : '',
    JSON.stringify(promptFacts(r)),
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseBullets(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•・]|\d+[.、)])\s*/, '').trim())
    .filter((l) => l.length > 0)
    .slice(0, 5);
}

export async function aiSummary(r: AnalyticsReport, fetchImpl: typeof fetch = fetch): Promise<AiSummary> {
  const fallback = (note?: string): AiSummary => ({ engine: 'rules', bullets: ruleInsights(r).map((i) => i.text), ...(note ? { note } : {}) });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fallback();
  try {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel())}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(r) }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
      }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (!res.ok) return fallback(`AI 服務回應 ${res.status}，先用規則產生建議。`);
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    const bullets = parseBullets(text);
    return bullets.length ? { engine: 'gemini', bullets } : fallback('AI 沒有回傳內容，先用規則產生建議。');
  } catch {
    return fallback('AI 服務逾時或無法連線，先用規則產生建議。');
  }
}
