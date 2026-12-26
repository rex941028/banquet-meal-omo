import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { AUDIT_ACTIONS, AUDIT_ACTION_LABEL, auditTargetHref, filterAudit, groupAuditByDay, parseAuditFilter } from '@/lib/audit/rules';
import { reviewAudit } from '@/app/actions/audit';
import { formatTWD } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

export const metadata: Metadata = { title: '操作紀錄' };
export const dynamic = 'force-dynamic';

const time = (iso: string) => new Date(iso).toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false });
const dayTitle = (day: string) => `${day.slice(5).replace('-', '/')}（${'日一二三四五六'[new Date(`${day}T12:00:00+08:00`).getUTCDay()]}）`;

/** 補充 US-14.1 (#135): who did what and when. Insert-only, so there is nothing to edit or delete here. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireRole(['admin'], '/admin/audit');
  const params = await searchParams;
  const filter = parseAuditFilter(params);
  const all = await getRepo().listAuditLog();
  const rows = filterAudit(all, filter);
  const groups = groupAuditByDay(rows);
  const actors = [...new Map(all.map((e) => [e.actorId, e.actorName])).entries()];
  const query = new URLSearchParams(Object.entries({ action: filter.action, actor: filter.actorId, from: filter.from, to: filter.to }).filter(([, v]) => v)).toString();
  const back = `/admin/audit${query ? `?${query}` : ''}`;
  const error = typeof params.error === 'string' ? params.error : undefined;

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">操作紀錄</h1>
        <p className="text-sm text-muted">確認入帳、核銷取貨、退款、改價、新增批號、調整庫存與權限變更都會自動記下來，只能新增，不能修改或刪除。</p>
      </div>
      {params.reviewed ? <Notice tone="success">已覆核完成。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <form method="get" role="search" aria-label="篩選操作紀錄" className="grid gap-3 rounded-3xl border border-border bg-card p-4 md:grid-cols-[repeat(4,minmax(0,1fr))_auto] md:items-end">
        <div>
          <Label htmlFor="a-action">動作</Label>
          <Select id="a-action" name="action" defaultValue={filter.action} className="h-11">
            <option value="">全部動作</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {AUDIT_ACTION_LABEL[a]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="a-actor">員工</Label>
          <Select id="a-actor" name="actor" defaultValue={filter.actorId} className="h-11">
            <option value="">全部員工</option>
            {actors.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="a-from">日期（起）</Label>
          <Input id="a-from" name="from" type="date" defaultValue={filter.from} className="h-11" />
        </div>
        <div>
          <Label htmlFor="a-to">日期（迄）</Label>
          <Input id="a-to" name="to" type="date" defaultValue={filter.to} className="h-11" />
        </div>
        <div className="flex gap-2">
          <button type="submit" className={buttonClass('secondary')}>
            篩選
          </button>
          {query ? (
            <Link href="/admin/audit" className={buttonClass('ghost')}>
              清除
            </Link>
          ) : null}
        </div>
      </form>

      {groups.length === 0 ? (
        <p className="rounded-3xl border border-border bg-card p-4 text-[15px]">這段期間沒有符合的操作</p>
      ) : (
        groups.map((g) => (
          <section key={g.day} aria-label={g.day} className="flex flex-col gap-2">
            <h2 className="text-[15px] font-bold text-muted">{dayTitle(g.day)}</h2>
            <ul className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card">
              {g.entries.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 p-4 md:flex-row md:items-center md:gap-4">
                  <span className="w-12 shrink-0 text-sm text-muted tabular-nums">{time(e.createdAt)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span>
                      <strong>{e.actorName}</strong>・{AUDIT_ACTION_LABEL[e.action]}・
                      <Link href={auditTargetHref(e)} className="font-bold underline underline-offset-4">
                        {e.targetLabel || e.targetId}
                      </Link>
                    </span>
                    <span className="text-sm text-muted">
                      {e.before !== null ? `${e.before} → ${e.after ?? ''}` : e.amount !== null ? formatTWD(e.amount) : (e.after ?? '')}
                    </span>
                  </span>
                  {e.needsReview ? (
                    e.reviewedAt ? (
                      <Badge tone="success" className="self-start md:self-center">
                        已覆核・{e.reviewedByName}
                      </Badge>
                    ) : (
                      <span className="flex items-center gap-2 self-start md:self-center">
                        <Badge tone="warning">需第二人覆核</Badge>
                        {me && me.id !== e.actorId ? (
                          <form action={reviewAudit}>
                            <input type="hidden" name="id" value={e.id} />
                            <input type="hidden" name="back" value={back} />
                            <SubmitButton size="sm" variant="secondary" pendingText="覆核中…">
                              覆核完成
                            </SubmitButton>
                          </form>
                        ) : null}
                      </span>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
