-- 補充 US-14.4 (#138): staff accounts. 林經理 (…0003) is the only admin; 王姐 (…0002) is staff; 陳小美 (…0001) a customer.
begin;
select plan(15);

-- Only admins may manage staff.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.admin_add_staff('0912345678', 'staff') $$, '42501', null, '[US-14.4][AC-1] store staff cannot add staff');
select throws_ok($$ update public.members set role = 'admin' where id = '22222222-0000-4000-8000-000000000002' $$, '42501', null,
  '[US-14.4][AC-1] nobody can raise their own role directly');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.admin_add_staff('0912345678', 'viewer') ->> 'ok', 'true', '[US-14.4][AC-1] an admin makes a member 報表檢視');
select is(public.admin_add_staff('12345', 'staff') ->> 'code', 'INVALID_PHONE', '[US-14.4][AC-4] a malformed phone is refused');
select is(public.admin_add_staff('0922000111', 'viewer') ->> 'code', 'ALREADY_STAFF', '[US-14.4][AC-4] an existing staff member is refused');
select is(public.admin_set_staff_disabled('22222222-0000-4000-8000-000000000003', true) ->> 'ok', 'false', '[US-14.4][AC-3] an admin cannot disable themselves');
select is(public.admin_set_staff_role('22222222-0000-4000-8000-000000000003', 'staff') ->> 'message', '至少要保留一位管理者，不能把最後一位管理者降級',
  '[US-14.4][AC-3] the last admin cannot be demoted');
select is(public.admin_set_staff_disabled('22222222-0000-4000-8000-000000000002', true) ->> 'ok', 'true', '[US-14.4][AC-2] an admin disables 王姐');
reset role;

select is((select role || ':' || (disabled_at is not null) from public.members where id = '22222222-0000-4000-8000-000000000002'), 'staff:true',
  '[US-14.4][AC-2] the list shows her as 已停用');
select is((select after_value from public.admin_audit_log where action = 'role_changed' and target_id = '22222222-0000-4000-8000-000000000002'), '已停用',
  '[US-14.4][AC-2] the change is in the audit log');
select is((select count(*)::int from public.admin_audit_log where action = 'role_changed' and after_value = 'viewer'), 1,
  '[US-14.4][AC-1] the new role is in the audit log');

-- On her next request 王姐 is no longer staff, so every staff check fails.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.current_role_name(), null, '[US-14.4][AC-2] a disabled account has no role');
select is(public.is_staff(), false, '[US-14.4][AC-2] a disabled account fails every staff check');
reset role;

-- The viewer reads reports only: no staff or admin rights in the database.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.is_staff() or public.is_admin(), false, '[US-14.4][AC-1] 報表檢視 has no staff or admin rights');
reset role;

-- With a second admin, the first may be demoted.
update public.members set role = 'admin' where id = '22222222-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.admin_set_staff_role('22222222-0000-4000-8000-000000000003', 'staff') ->> 'ok', 'true', '[US-14.4][AC-3] another admin left, so demoting is allowed');
reset role;

select * from finish();
rollback;
