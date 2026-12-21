'use client';
import { useActionState } from 'react';
import { generateAiSummary } from '@/app/actions/analytics';
import { SubmitButton } from '@/components/common/submit-button';
import type { AiSummary } from '@/types/analytics';

export function AiSummaryPanel({ query, configured }: { query: string; configured: boolean }) {
  const [state, action] = useActionState<AiSummary | null, FormData>(generateAiSummary, null);
  return (
    <section aria-labelledby="ai-h" className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ai-h" className="text-[17px] font-bold">AI 經營摘要</h2>
          <p className="text-sm text-muted">
            {configured ? '由 Gemini 根據下方的彙總數字撰寫；只送出統計數字，不送顧客姓名、電話或訂單編號。' : '尚未設定 GEMINI_API_KEY：按下後用規則產生建議，設定後自動改用 Gemini。'}
          </p>
        </div>
        <form action={action}>
          <input type="hidden" name="query" value={query} />
          <SubmitButton pendingText="產生中…">{state ? '重新產生' : '產生摘要'}</SubmitButton>
        </form>
      </div>
      {state ? (
        <div aria-live="polite" className="flex flex-col gap-2">
          <p className="text-[13px] text-muted">{state.engine === 'gemini' ? '由 Gemini 產生，僅供參考' : '由規則產生'}{state.note ? `・${state.note}` : ''}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
            {state.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
