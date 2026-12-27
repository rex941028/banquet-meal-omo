import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { formatDate, formatTWD } from '@/lib/utils';
import { campaignState, closesIn, earlyBird, PREORDER_RULES, preorderPrice, remaining } from '@/lib/preorders/rules';
import { Badge } from '@/components/ui/badge';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { EmptyState } from '@/components/common/empty-state';
import { BrandPhoto } from '@/components/common/brand-photo';

export const metadata: Metadata = { title: '年節預購' };

/** US-12.1: preorder campaigns, open ones first. */
export default async function PreorderListPage() {
  const campaigns = await getRepo().listPreorderCampaigns();
  const now = new Date();
  const order = { open: 0, upcoming: 1, closed: 2 } as const;
  const sorted = [...campaigns].sort((a, b) => order[campaignState(a, now)] - order[campaignState(b, now)]);
  if (sorted.length === 0) return <EmptyState title="目前沒有預購檔期" body="年節前會開放預購，敬請期待。" actionHref="/products" actionLabel="看現貨菜單" />;

  return (
    <>
      <Breadcrumbs trail={[{ label: '年節預購' }]} />
      <h1 className="text-[32px] leading-tight">年節預購</h1>
      <BrandPhoto photo="preorderTable" fill priority className="aspect-video md:aspect-[21/9]" sizes="(min-width: 1024px) 1024px, 100vw" />
      <ul className="list-disc pl-5 text-sm text-muted">
        {PREORDER_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <ul className="flex flex-col gap-3">
        {sorted.map((c) => {
          const state = campaignState(c, now);
          return (
            <li key={c.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
              <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                {state === 'open' ? <Link href={`/preorder/${c.id}`}>{c.title}</Link> : c.title}
                <Badge tone={state === 'open' ? 'success' : 'neutral'}>{state === 'open' ? closesIn(c.closesAt, now) : state === 'closed' ? '已截止' : '尚未開放'}</Badge>
                {state === 'open' && earlyBird(c, now) ? <Badge tone="warning">早鳥價到 {formatDate(c.earlyUntil!)}</Badge> : null}
              </p>
              <p className="text-sm text-muted">
                取貨日 {formatDate(`${c.pickupFrom}T12:00:00+08:00`)} – {formatDate(`${c.pickupTo}T12:00:00+08:00`)}
              </p>
              <ul className="flex flex-col gap-1 text-[15px]">
                {c.items.map((i) => (
                  <li key={i.slug} className="flex justify-between gap-2">
                    <span>{i.name}</span>
                    <span className="text-sm">
                      {preorderPrice(i, c, now) < i.price ? `早鳥 ${formatTWD(preorderPrice(i, c, now))}（原價 ${formatTWD(i.price)}）` : formatTWD(i.price)}・
                      {remaining(i) > 0 ? `剩 ${remaining(i)} 份` : '已額滿'}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </>
  );
}
