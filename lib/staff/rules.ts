// Staff accounts (補充 US-14.4, #138). The database checks the same rules in
// supabase/migrations/20261219300000_staff_accounts.sql; memory.ts mirrors them. Change together.
import type { Role } from '@/types/domain';

export type StaffRole = Exclude<Role, 'customer'>;
export const STAFF_ROLES: StaffRole[] = ['admin', 'staff', 'viewer'];

export const ROLE_LABEL: Record<Role, string> = { customer: '會員', staff: '門市店員', admin: '管理者', viewer: '報表檢視' };

/** What each role can open, shown next to the role picker. */
export const ROLE_SCOPE: Record<StaffRole, string> = {
  admin: '全部後台與門市',
  staff: '門市核銷、退貨與入帳',
  viewer: '只看數據分析與報表',
};

export const isStaffRole = (v: string): v is StaffRole => (STAFF_ROLES as string[]).includes(v);

export const STAFF_ERRORS = {
  INVALID_PHONE: '請輸入 09 開頭的 10 碼手機號碼',
  ALREADY_STAFF: '這個手機號碼已經是員工',
  INVALID_ROLE: '請選擇角色',
  SELF_DISABLE: '不能停用自己的帳號',
  LAST_ADMIN_DEMOTE: '至少要保留一位管理者，不能把最後一位管理者降級',
  LAST_ADMIN_DISABLE: '至少要保留一位管理者，不能停用最後一位管理者',
  NOT_FOUND: '找不到這位員工',
} as const;

/** The admins still able to act once `member` is set aside. */
export const otherActiveAdmins = (staff: { id: string; role: Role; disabledAt: string | null }[], memberId: string): number =>
  staff.filter((m) => m.role === 'admin' && !m.disabledAt && m.id !== memberId).length;

/** Admins see every back-office page; viewers only the reports under this prefix. */
export const VIEWER_PREFIX = '/admin/analytics';
export const viewerMayOpen = (path: string): boolean => path === VIEWER_PREFIX || path.startsWith(`${VIEWER_PREFIX}/`);
