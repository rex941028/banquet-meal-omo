import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { CONNECTORS, connectorState } from '@/lib/integrations/registry';
import { LAYER_LABEL } from '@/lib/analytics/tables';
import { siteUrl } from '@/lib/env';
import { formatDateTime } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import type { TableStat } from '@/types/analytics';

export const dynamic = 'force-dynamic';

const STATE = {
  on: { tone: 'success', text: '● 已連線' },
  off: { tone: 'danger', text: '● 未設定' },
  reserved: { tone: 'neutral', text: '○ 預留' },
} as const;

/** Which pages make up each information-system layer (for the SA report). */
const LAYERS: { layer: string; pages: string }[] = [
  { layer: 'TPS 交易處理', pages: '前台下單、轉帳頁、後台確認入帳、門市核銷、退貨、退款' },
  { layer: 'MIS 管理資訊', pages: '商品、庫存與批號、訂單篩選與匯出、銷售報表' },
  { layer: 'DSS 決策支援', pages: '營運模擬（保守／基準／樂觀）' },
  { layer: 'ESS 主管支援', pages: '今日總覽、經營指標' },
  { layer: 'BI 商業智慧', pages: '熱銷、常一起買、回購、AI 客服紀錄、AI 經營摘要' },
];

/** 補充 US-13.8: live data-source board and connection points (Innovation-Design「資料流與系統狀態」). */
export default async function AnalyticsSystem() {
  await requireRole(['admin', 'viewer'], '/admin/analytics/system');
  const repo = getRepo();
  const started = Date.now();
  let stats: TableStat[] = [];
  let failed: string | null = null;
  try {
    stats = await repo.tableStats();
  } catch (e) {
    failed = e instanceof Error ? e.message : String(e);
  }
  const ms = Date.now() - started;
  const okCount = stats.filter((s) => s.ok).length;
  return (
    <>
      <section aria-labelledby="ds-h" className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ds-h" className="text-[17px] font-bold">
            資料來源
          </h2>
          <p className="text-sm text-muted">
            {repo.mode === 'supabase' ? 'Supabase' : '展示模式（記憶體）'}・{okCount}／{stats.length} 張表正常・查詢 {ms} 毫秒
          </p>
        </div>
        {failed ? <p className="text-sm text-primary-hover">無法讀取資料庫：{failed}</p> : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[15px]">
            <thead className="text-left text-[13px] text-muted">
              <tr>
                {['狀態', '資料表', '層級', '筆數', '最後更新'].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.table} className="border-t border-border">
                  <td className="px-3 py-2">
                    {!s.ok ? <Badge tone="danger" title={s.error}>● 錯誤</Badge> : s.rows ? <Badge tone="success">● 正常</Badge> : <Badge tone="warning">● 沒有資料</Badge>}
                  </td>
                  <td className="px-3 py-2">
                    {s.label} <code className="font-mono text-[13px] text-muted">{s.table}</code>
                    {!s.ok && s.error ? <span className="block text-[13px] text-muted">{s.error}</span> : null}
                  </td>
                  <td className="px-3 py-2">{s.layer}</td>
                  <td className="px-3 py-2 tabular-nums">{s.rows ?? '—'}</td>
                  <td className="px-3 py-2 text-sm">{s.latestAt ? formatDateTime(s.latestAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-col gap-0.5 text-[13px] text-muted">
          {Object.entries(LAYER_LABEL).map(([k, v]) => (
            <li key={k}>
              <b>{k}</b>　{v}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cn-h" className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
        <div>
          <h2 id="cn-h" className="text-[17px] font-bold">
            外部串接
          </h2>
          <p className="text-sm text-muted">只檢查環境變數有沒有設定，不顯示內容。「預留」代表介面已寫好（lib/integrations/adapters.ts），選定廠商後實作即可接上。</p>
        </div>
        <ul className="grid gap-2 md:grid-cols-2">
          {CONNECTORS.map((c) => {
            const st = STATE[connectorState(c)];
            return (
              <li key={c.key} className="flex flex-col gap-1 rounded-2xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <b>{c.name}</b>
                  <Badge tone={st.tone}>{st.text}</Badge>
                </div>
                <span className="text-sm">{c.purpose}</span>
                <span className="text-[13px] text-muted">
                  環境變數 <code className="font-mono">{c.env.join('、')}</code>
                </span>
                <span className="text-[13px] text-muted">
                  接點 <code className="font-mono">{c.hook}</code>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="api-h" className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
        <h2 id="api-h" className="text-[17px] font-bold">
          唯讀統計 API
        </h2>
        <p className="text-sm">設定 <code className="font-mono">ANALYTICS_API_TOKEN</code> 後開放；只回傳彙總數字，不含會員姓名、電話或訂單編號。</p>
        <pre className="overflow-x-auto rounded-2xl bg-subtle p-3 text-[13px]">
          {`curl -H "Authorization: Bearer $ANALYTICS_API_TOKEN" \\\n  "${siteUrl()}/api/analytics/v1?days=30&section=report"\n\n# section: report（完整報表）| kpi（經營指標）| today（今日警示）| daily（每日營收）`}
        </pre>
      </section>

      <section aria-labelledby="layer-h" className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
        <h2 id="layer-h" className="text-[17px] font-bold">
          資訊系統層級對照
        </h2>
        <table className="w-full text-[15px]">
          <tbody>
            {LAYERS.map((l) => (
              <tr key={l.layer} className="border-t border-border first:border-t-0">
                <th className="py-2 pr-3 text-left align-top whitespace-nowrap">{l.layer}</th>
                <td className="py-2">{l.pages}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
