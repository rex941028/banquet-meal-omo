import Link from 'next/link';
import { POLICIES, POLICY_REVIEW_NOTE, POLICY_UPDATED_AT, POLICY_VERSION, getPolicy, type PolicySlug } from '@/lib/content/policies';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { Notice } from '@/components/ui/notice';

/** US-11.1 AC-1: full text, last-updated date, and links to the other two policies. */
export function PolicyPage({ slug }: { slug: PolicySlug }) {
  const policy = getPolicy(slug);
  const others = POLICIES.filter((p) => p.slug !== slug);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <Breadcrumbs trail={[{ label: policy.title }]} />
      <header className="flex flex-col gap-1">
        <h1 className="text-[32px] leading-tight">{policy.title}</h1>
        <p className="text-[15px] text-muted">
          最後更新：<time dateTime={POLICY_VERSION}>{POLICY_UPDATED_AT}</time>（版本 {POLICY_VERSION}）
        </p>
      </header>
      <Notice tone="warning" title="待會館與法務確認">
        {POLICY_REVIEW_NOTE}
      </Notice>
      <p className="text-[17px] leading-8">{policy.summary}</p>
      {policy.sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-2 rounded-[28px] bg-card px-5 py-5 md:px-7">
          <h2 className="text-xl">{s.heading}</h2>
          {s.body.map((line, i) =>
            line.startsWith('· ') ? (
              <p key={i} className="flex gap-2 text-[16px] leading-7">
                <span aria-hidden="true" className="mt-3 size-1.5 shrink-0 rounded-full bg-primary" />
                <span>{line.slice(2)}</span>
              </p>
            ) : (
              <p key={i} className="text-[16px] leading-7">
                {line}
              </p>
            ),
          )}
        </section>
      ))}
      <nav aria-label="其他政策" className="flex flex-wrap gap-3">
        {others.map((p) => (
          <Link key={p.slug} href={`/${p.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-border px-4 font-bold text-primary">
            {p.title} ›
          </Link>
        ))}
      </nav>
    </div>
  );
}
