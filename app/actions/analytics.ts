'use server';
import { requireRole } from '@/lib/auth/session';
import { loadReport } from '@/lib/analytics/load';
import { parseRange } from '@/lib/analytics/metrics';
import { aiSummary } from '@/lib/analytics/ai-summary';
import type { AiSummary } from '@/types/analytics';

/** 補充 US-13.7: written on demand (a button), not on every page view, so it costs nothing unless asked. */
export async function generateAiSummary(_prev: AiSummary | null, formData: FormData): Promise<AiSummary> {
  await requireRole(['admin'], '/admin/analytics/reports');
  const parsed = parseRange(Object.fromEntries(new URLSearchParams(String(formData.get('query') ?? ''))));
  if (!parsed.range) return { engine: 'rules', bullets: [], note: '日期區間有誤，沒有產生摘要。' };
  const { report } = await loadReport(parsed.range);
  return aiSummary(report);
}
