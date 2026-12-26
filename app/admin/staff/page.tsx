import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { addStaff, changeStaffRole, setStaffDisabled } from '@/app/actions/staff';
import { ROLE_LABEL, ROLE_SCOPE, STAFF_ROLES } from '@/lib/staff/rules';
import { maskPhone } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

export const metadata: Metadata = { title: '員工與權限' };
export const dynamic = 'force-dynamic';

const DONE: Record<string, string> = {
  added: '已新增員工，對方用這支手機收驗證碼登入即可。',
  role: '已更新角色。',
  disabled: '已停用，對方下一次操作就會被登出。',
  enabled: '已重新啟用。',
};

/** 補充 US-14.4 (#138): staff accounts and roles; every change goes to the audit log. */
export default async function StaffPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const me = await requireRole(['admin'], '/admin/staff');
  const { done, error } = await searchParams;
  const staff = await getRepo().listStaff();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">員工與權限</h1>
        <p className="text-sm text-muted">員工用自己的手機號碼收驗證碼登入。換班或離職時停用即可，不用改程式；每次變更都會記在操作紀錄。</p>
      </div>
      {done && DONE[done] ? <Notice tone="success">{DONE[done]}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <form action={addStaff} aria-label="新增員工" className="grid gap-3 rounded-3xl border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
        <div>
          <Label htmlFor="s-phone">手機號碼</Label>
          <Input id="s-phone" name="phone" type="tel" inputMode="tel" placeholder="0912 345 678" required className="h-11" />
        </div>
        <div>
          <Label htmlFor="s-role">角色</Label>
          <Select id="s-role" name="role" defaultValue="staff" className="h-11">
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}（{ROLE_SCOPE[r]}）
              </option>
            ))}
          </Select>
        </div>
        <SubmitButton pendingText="新增中…">新增員工</SubmitButton>
      </form>

      <ul aria-label="員工名單" className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card">
        {staff.map((m) => (
          <li key={m.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-bold">
                {m.displayName || '（未填姓名）'}
                {m.id === me.id ? <span className="ml-2 text-sm font-normal text-muted">你自己</span> : null}
              </span>
              <span className="text-sm text-muted tabular-nums">{maskPhone(m.phone)}</span>
            </span>
            {m.disabledAt ? (
              <Badge tone="neutral" className="self-start md:self-center">
                已停用
              </Badge>
            ) : (
              <form action={changeStaffRole} className="flex items-center gap-2">
                <input type="hidden" name="id" value={m.id} />
                <Label htmlFor={`role-${m.id}`} className="sr-only">
                  {m.phone} 的角色
                </Label>
                <Select id={`role-${m.id}`} name="role" defaultValue={m.role} className="h-10 w-36">
                  {STAFF_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </Select>
                <SubmitButton size="sm" variant="secondary" pendingText="更新中…">
                  更新角色
                </SubmitButton>
              </form>
            )}
            <form action={setStaffDisabled}>
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="disabled" value={m.disabledAt ? '0' : '1'} />
              <SubmitButton size="sm" variant={m.disabledAt ? 'secondary' : 'danger'} pendingText="處理中…" ariaLabel={`${m.disabledAt ? '重新啟用' : '停用'} ${m.phone}`}>
                {m.disabledAt ? '重新啟用' : '停用'}
              </SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
