import type { Metadata } from 'next';
import { isDemo } from '@/lib/env';
import { AnalyticsTabs } from '@/components/features/analytics/tabs';
import { Notice } from '@/components/ui/notice';

export const metadata: Metadata = { title: '數據分析' };

/** 補充 US-13: the analytics section. Admin-only through app/admin/layout.tsx. */
export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-2xl font-bold">數據分析</h1>
          <p className="text-sm text-muted">所有數字都由同一個統計模組計算，報表、CSV、統計 API 一致。金額為新台幣整數，日期以台北時間計。</p>
        </div>
        <AnalyticsTabs />
      </div>
      {isDemo() ? (
        <Notice tone="warning" title="示範資料">
          目前是展示模式：除了你在網站上實際下的單，另外附上 120 天的示範訂單，讓圖表有東西可看。接上 Supabase 後只會顯示真實資料。
        </Notice>
      ) : null}
      {children}
    </>
  );
}
