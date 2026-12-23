-- 1.5 (#93): a LINE user is bound to one member, once, only by the server after the phone check.
-- Seed: 陳小美 (…0001) has no LINE user in the database seed; 王姐 (…0002) and 林經理 (…0003) neither.
begin;
select plan(9);

-- Members cannot bind or change a LINE user themselves.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok($$ select public.bind_member_line('22222222-0000-4000-8000-000000000001', 'U-test-1') $$, '42501', null,
  '[1.5][AC-2] members cannot call the binding function');
select throws_ok($$ update public.members set line_user_id = 'U-test-1' where id = '22222222-0000-4000-8000-000000000001' $$, '42501', null,
  '[1.5][AC-2] members cannot set their LINE user directly');
reset role;

set local role service_role;
select is(public.bind_member_line('22222222-0000-4000-8000-000000000001', 'U-test-1') ->> 'ok', 'true',
  '[1.5][AC-2] after the phone check the server binds the LINE user to the existing member');
select is(public.bind_member_line('22222222-0000-4000-8000-000000000001', 'U-test-1') ->> 'ok', 'true', '[1.5][AC-2] binding the same pair again is harmless');
select is(public.bind_member_line('22222222-0000-4000-8000-000000000002', 'U-test-1') ->> 'code', 'LINE_TAKEN',
  '[1.5][AC-3] a LINE user bound to another member is not moved');
select is(public.bind_member_line('22222222-0000-4000-8000-000000000001', 'U-test-2') ->> 'code', 'HAS_OTHER_LINE',
  '[1.5][AC-3] a member already bound to another LINE user is not rebound');
select throws_ok($$ select public.bind_member_line('22222222-0000-4000-8000-000000000003', '  ') $$, '22023', null,
  '[1.5][AC-3] an empty LINE user is refused');
reset role;

select is((select id::text from public.members where line_user_id = 'U-test-1'), '22222222-0000-4000-8000-000000000001',
  '[1.5][AC-1] the LINE user finds the same member as the phone login');
select is((select count(*)::int from public.members where phone = (select phone from public.members where id = '22222222-0000-4000-8000-000000000001')), 1,
  '[1.5][AC-2] binding does not create another member');

select * from finish();
rollback;
