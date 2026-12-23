-- 補充 US-14.3 (#137): each staff member's read marks are their own.
begin;
select plan(5);

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into public.admin_inbox_reads (staff_id, item_key) values ('22222222-0000-4000-8000-000000000003', 'transfer:x');
select is((select count(*)::int from public.admin_inbox_reads), 1, '[US-14.3][AC-4] an admin marks an item read');
select throws_ok($$ insert into public.admin_inbox_reads (staff_id, item_key) values ('22222222-0000-4000-8000-000000000002', 'transfer:x') $$,
  '42501', null, '[US-14.3][AC-4] nobody can mark items read for someone else');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.admin_inbox_reads), 0, '[US-14.3][AC-4] another staff member does not see those marks');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok($$ insert into public.admin_inbox_reads (staff_id, item_key) values ('22222222-0000-4000-8000-000000000001', 'transfer:x') $$,
  '42501', null, '[US-14.3][AC-4] members who are not staff have no read marks');
select throws_ok($$ delete from public.admin_inbox_reads $$, '42501', null, '[US-14.3][AC-4] read marks cannot be removed by members');
reset role;

select * from finish();
rollback;
