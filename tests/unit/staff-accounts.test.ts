import { beforeEach, describe, expect, it } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { STAFF_ERRORS, viewerMayOpen } from '@/lib/staff/rules';

const customer = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const log = async () => (await memoryRepo.listAuditLog()).filter((e) => e.action === 'role_changed');

beforeEach(() => resetMemoryStore());

describe('[US-14.4] staff accounts', () => {
  it('[US-14.4][AC-1] an admin adds a phone with a role; viewers may open the reports only', async () => {
    expect(await memoryRepo.addStaff('0955 500 001', 'viewer', admin.id)).toEqual({ ok: true });
    const added = (await memoryRepo.listStaff()).find((m) => m.phone === '0955500001')!;
    expect(added).toMatchObject({ role: 'viewer', disabledAt: null });
    expect(demoUpsertMember('0955500001').id).toBe(added.id);
    // A customer who already shops keeps their account and becomes staff.
    expect(await memoryRepo.addStaff(customer.phone, 'staff', admin.id)).toEqual({ ok: true });
    expect((await memoryRepo.getMember(customer.id))!.role).toBe('staff');
    expect((await log()).map((e) => `${e.targetLabel}:${e.before}>${e.after}`)).toEqual(
      expect.arrayContaining(['0955500001:customer>viewer', `${customer.phone}:customer>staff`]),
    );
    expect(viewerMayOpen('/admin/analytics')).toBe(true);
    expect(viewerMayOpen('/admin/analytics/reports')).toBe(true);
    expect(viewerMayOpen('/admin/analyticsx')).toBe(false);
    expect(viewerMayOpen('/admin/products')).toBe(false);
    await expect(memoryRepo.addStaff('0955500002', 'admin', staff.id)).rejects.toThrow('forbidden');
  });

  it('[US-14.4][AC-2] a disabled account is listed as 已停用, logged, and can be enabled again', async () => {
    expect(await memoryRepo.setStaffDisabled(staff.id, true, admin.id)).toEqual({ ok: true });
    expect((await memoryRepo.listStaff()).find((m) => m.id === staff.id)!.disabledAt).toEqual(expect.any(String));
    expect((await memoryRepo.getMember(staff.id))!.disabledAt).toEqual(expect.any(String));
    expect((await log())[0]).toMatchObject({ actorName: '林經理', targetLabel: staff.phone, after: '已停用' });
    expect(await memoryRepo.setStaffDisabled(staff.id, false, admin.id)).toEqual({ ok: true });
    expect((await memoryRepo.getMember(staff.id))!.disabledAt).toBeNull();
  });

  it('[US-14.4][AC-3] an admin cannot disable themselves, nor demote or disable the last admin', async () => {
    expect(await memoryRepo.setStaffDisabled(admin.id, true, admin.id)).toEqual({ ok: false, message: STAFF_ERRORS.SELF_DISABLE });
    expect(await memoryRepo.setStaffRole(admin.id, 'staff', admin.id)).toEqual({ ok: false, message: STAFF_ERRORS.LAST_ADMIN_DEMOTE });
    // With a second admin, the first may step down; the second then cannot disable the last one.
    expect(await memoryRepo.addStaff('0955500011', 'admin', admin.id)).toEqual({ ok: true });
    const second = (await memoryRepo.listStaff()).find((m) => m.phone === '0955500011')!;
    expect(await memoryRepo.setStaffRole(admin.id, 'staff', admin.id)).toEqual({ ok: true });
    expect(await memoryRepo.setStaffRole(second.id, 'viewer', second.id)).toEqual({ ok: false, message: STAFF_ERRORS.LAST_ADMIN_DEMOTE });
    await expect(memoryRepo.setStaffDisabled(second.id, true, admin.id)).rejects.toThrow('forbidden');
  });

  it('[US-14.4][AC-4] a malformed phone or an existing staff member is refused without a new account', async () => {
    const before = (await memoryRepo.listStaff()).length;
    expect(await memoryRepo.addStaff('12345', 'staff', admin.id)).toEqual({ ok: false, message: STAFF_ERRORS.INVALID_PHONE });
    expect(await memoryRepo.addStaff(staff.phone, 'viewer', admin.id)).toEqual({ ok: false, message: STAFF_ERRORS.ALREADY_STAFF });
    expect((await memoryRepo.listStaff()).length).toBe(before);
    expect((await memoryRepo.getMember(staff.id))!.role).toBe('staff');
  });
});
