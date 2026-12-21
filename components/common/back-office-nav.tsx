'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export function BackOfficeNav({ title, items }: { title: string; items: { href: string; label: string; exact?: boolean; desktopOnly?: boolean }[] }) {
  const path = usePathname();
  return (
    <nav aria-label={`${title}選單`} className="no-print flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <p className="px-3 pb-1 font-serif md:pb-3 text-xl font-bold text-primary">{title}</p>
        {/* Phones: the one-row menu scrolls sideways, so the way back stays pinned beside the title. */}
        <Link href="/" className="flex min-h-11 shrink-0 items-center rounded-lg border border-border px-3 text-[15px] text-muted hover:bg-subtle md:hidden">
          回到前台
        </Link>
      </div>
      <ul className="-mx-3 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:flex-col md:overflow-visible md:px-0">
        {items.map((i) => {
          const active = i.exact ? path === i.href : path.startsWith(i.href);
          return (
            <li key={i.href} className={i.desktopOnly ? 'hidden md:block' : undefined}>
              <Link
                href={i.href}
                aria-current={active ? 'page' : undefined}
                className={cn('flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-[15px]', active ? 'bg-primary-soft font-bold text-primary-hover' : 'text-foreground hover:bg-subtle')}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
        <li className="hidden md:block">
          <Link href="/" className="flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-[15px] text-muted hover:bg-subtle">
            回到前台
          </Link>
        </li>
      </ul>
    </nav>
  );
}
