import { readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Member, Role } from '@/types/domain';
import { memoryRepo } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';

// Next.js renders a page alongside its layout, so a redirect in the layout does not keep the
// page's data out of the response. Every page is rendered here on its own, without its layout.
const request = vi.hoisted(() => ({ memberId: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (request.memberId ? { value: request.memberId } : undefined) }),
  headers: async () => new Headers(),
}));

type Page = (props: { params: Promise<object>; searchParams: Promise<object> }) => unknown;

// The /admin index only forwards to /admin/analytics and shows nothing itself.
const pages = ['admin', 'store'].flatMap((area) =>
  readdirSync(`app/${area}`, { recursive: true, encoding: 'utf8' })
    .map((file) => `${area}/${file.replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('/page.tsx') && file !== 'admin/page.tsx')
    .map((file) => `/${file.replace(/\/page\.tsx$/, '')}`),
);
const rolesFor = (path: string): Role[] =>
  path.startsWith('/store') ? ['staff', 'admin'] : path.startsWith('/admin/analytics') ? ['admin', 'viewer'] : ['admin'];

const memberIds: Partial<Record<Role, string>> = {};
const byRole = (role: Role): Member => DEMO_MEMBERS.find((m) => m.role === role)!;

/** Where the page sends this visitor, or 'shown' when it renders for them. */
async function open(path: string, role: Role | 'guest'): Promise<string> {
  request.memberId = role === 'guest' ? undefined : memberIds[role];
  const { default: page } = (await import(/* @vite-ignore */ `@/app${path}/page`)) as { default: Page };
  try {
    await page({ params: Promise.resolve({ slug: 'wu-liu-ju' }), searchParams: Promise.resolve({}) });
    return 'shown';
  } catch (error) {
    const digest = (error as { digest?: string }).digest;
    if (!digest?.startsWith('NEXT_REDIRECT')) throw error;
    return digest.split(';')[2]!;
  }
}

describe('back-office pages check the role themselves', () => {
  beforeAll(async () => {
    for (const role of ['customer', 'staff', 'admin'] as const) memberIds[role] = byRole(role).id;
    const added = await memoryRepo.addStaff('0911666603', 'viewer', byRole('admin').id);
    expect(added.ok).toBe(true);
    memberIds.viewer = (await memoryRepo.listStaff()).find((m) => m.phone === '0911666603')!.id;
  });

  it.each(pages)('[1.2][AC-2] %s shows nothing to a guest or to a member without the role', async (path) => {
    const allowed = rolesFor(path);
    expect(await open(path, 'guest')).toMatch(/^\/login\?next=/);
    for (const role of ['customer', 'staff', 'viewer', 'admin'] as const) {
      const seen = await open(path, role);
      if (allowed.includes(role)) expect(seen, role).toBe('shown');
      else expect(seen, role).toMatch(/^\/login\?next=.*&denied=1$/);
    }
  });
});
