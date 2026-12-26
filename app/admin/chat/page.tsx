import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDateTime } from '@/lib/utils';
import { chatStats, INTENT_LABEL, UPGRADE_MISS_RATE } from '@/lib/chat/stats';
import { markChatFollowedUp } from '@/app/actions/chat';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

const TIER_LABEL = ['規則（免費）', '模型・簡單', '模型・判斷', '轉真人'] as const;

/** 22.3 / 22.10: what 小約 was asked, what it could not answer, and who still needs a reply. */
export default async function AdminChatPage() {
  await requireRole(['admin'], '/admin/chat');
  const repo = getRepo();
  const [recent, open] = await Promise.all([repo.listChatTurns({ limit: 200 }), repo.listChatTurns({ followupOnly: true, limit: 50 })]);
  const stats = chatStats(recent);
  const percent = (n: number) => `${Math.round(n * 100)}%`;
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">AI 客服紀錄</h1>
        <p className="text-sm text-muted">小約第一版只用規則和資料庫查詢回答，不呼叫付費模型。紀錄裡的電話、Email、帳號已經遮罩。</p>
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['最近對話', `${stats.total} 則`],
          ['答不出來或轉真人', percent(stats.missRate)],
          ['平均回應時間', stats.avgLatencyMs === null ? '—' : `${stats.avgLatencyMs} 毫秒`],
          ['待跟進', `${stats.openFollowups} 則`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-3xl border border-border bg-card p-4">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="mt-1 font-serif text-2xl text-primary">{v}</dd>
          </div>
        ))}
      </dl>

      {stats.total >= 50 && stats.missRate > UPGRADE_MISS_RATE ? (
        <Notice tone="warning" title="可以考慮加模型">
          最近 {stats.total} 則對話有 {percent(stats.missRate)} 答不出來或轉真人，超過 {percent(UPGRADE_MISS_RATE)}。先把下面常被問的題目補進 FAQ；補完還是偏高，再評估第二版加入模型。
        </Notice>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">待跟進（{open.length}）</h2>
        {open.length === 0 ? <p className="text-sm text-muted">目前沒有需要回覆的對話。</p> : null}
        <ul className="flex flex-col gap-3">
          {open.map((t) => (
            <li key={t.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 md:flex-row md:items-start">
              <div className="flex-1">
                <p className="text-xs text-muted">
                  {formatDateTime(t.createdAt)}・{INTENT_LABEL[t.intent] ?? t.intent}・{t.memberId ? '會員' : '訪客'}
                </p>
                <p className="mt-1 font-bold">{t.question}</p>
                <p className="mt-1 text-sm text-muted">小約：{t.answer}</p>
              </div>
              <form action={markChatFollowedUp}>
                <input type="hidden" name="turnId" value={t.id} />
                <SubmitButton>已處理</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">問題類型</h2>
        <ul className="flex flex-wrap gap-2">
          {stats.byIntent.map((i) => (
            <li key={i.intent}>
              <Badge>{`${INTENT_LABEL[i.intent] ?? i.intent} ${i.count}`}</Badge>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          處理層級：{TIER_LABEL.map((label, tier) => `${label} ${stats.byTier[tier as 0 | 1 | 2 | 3]}`).join('、')}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">最近的對話</h2>
        <div className="overflow-x-auto rounded-3xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="p-3 font-normal">時間</th>
                <th className="p-3 font-normal">問題</th>
                <th className="p-3 font-normal">類型</th>
                <th className="p-3 font-normal">層級</th>
              </tr>
            </thead>
            <tbody>
              {recent.slice(0, 50).map((t) => (
                <tr key={t.id} className="border-t border-border align-top">
                  <td className="p-3 whitespace-nowrap text-muted">{formatDateTime(t.createdAt)}</td>
                  <td className="p-3">{t.question}</td>
                  <td className="p-3">{INTENT_LABEL[t.intent] ?? t.intent}</td>
                  <td className="p-3">{TIER_LABEL[t.tier]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {recent.length === 0 ? <p className="p-4 text-sm text-muted">還沒有對話紀錄。</p> : null}
        </div>
      </section>
    </>
  );
}
