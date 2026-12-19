import Link from 'next/link';

export interface Crumb {
  label: string;
  href?: string;
}

/** 「首頁 › 全部商品 › 品名」. The last crumb is the current page. Adapted from verbum-wedding FrontBreadcrumbs. */
export function Breadcrumbs({ trail, home = { label: '首頁', href: '/' } }: { trail: Crumb[]; home?: Crumb | null }) {
  const crumbs = home ? [home, ...trail] : trail;
  return (
    <nav aria-label="目前位置" className="no-print">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex items-center gap-x-1.5">
              {i > 0 ? (
                <span aria-hidden="true" className="text-input">
                  ›
                </span>
              ) : null}
              {last || !c.href ? (
                <span aria-current={last ? 'page' : undefined} className={last ? 'font-medium text-foreground' : 'text-muted'}>
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} className="inline-flex min-h-8 items-center text-muted underline-offset-4 hover:text-primary hover:underline">
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
