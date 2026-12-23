-- US-04.5 (#91): birthday gifts, once per member per year; the birthday may change once.
begin;
select plan(14);

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.set_my_birthday(2, 30) ->> 'code', 'INVALID', '[補充][US-04.5][AC-3] a date that does not exist is refused');
-- A month other than this one: saved, no gift yet.
select is(public.set_my_birthday(extract(month from now() at time zone 'Asia/Taipei')::integer % 12 + 1, 14) ->> 'gifted', 'false',
  '[補充][US-04.5][AC-1] a birthday in another month is saved without a gift');
select throws_ok($$ insert into public.birthday_gifts (member_id, gift_year, points) values ('22222222-0000-4000-8000-000000000001', 2099, 100) $$,
  '42501', null, '[補充][US-04.5][AC-2] members cannot write gifts themselves');
select throws_ok($$ select public.grant_birthday_gifts() $$, '42501', null, '[補充][US-04.5][AC-2] members cannot run the gift job');
update public.member_birthdays set changes_used = 0, birth_month = 1;
reset role;
select is((select birth_day from public.member_birthdays where member_id = '22222222-0000-4000-8000-000000000001'), 14::smallint,
  '[補充][US-04.5][AC-3] members cannot edit the row directly');

-- The job on the 1st of the birthday month gives the gift and a notice.
set local role service_role;
select is(public.grant_birthday_gifts(make_timestamptz(2027, (select birth_month from public.member_birthdays where member_id = '22222222-0000-4000-8000-000000000001'), 1, 9, 0, 0, 'Asia/Taipei')), 1,
  '[補充][US-04.5][AC-1] the job gives this month''s gift');
select is(public.grant_birthday_gifts(make_timestamptz(2027, (select birth_month from public.member_birthdays where member_id = '22222222-0000-4000-8000-000000000001'), 1, 9, 0, 0, 'Asia/Taipei')), 0,
  '[補充][US-04.5][AC-2] a re-run gives nothing more');
select is(public.grant_birthday_gifts(make_timestamptz(2027, (select birth_month from public.member_birthdays where member_id = '22222222-0000-4000-8000-000000000001'), 20, 9, 0, 0, 'Asia/Taipei')), 0,
  '[補充][US-04.5][AC-2] later in the month nothing more');
reset role;
select is((select delta || ':' || kind || ':' || reason from public.point_ledger where member_id = '22222222-0000-4000-8000-000000000001' and kind = 'birthday'),
  '100:birthday:2027 年生日禮', '[補充][US-04.5][AC-1] 100 points land in the ledger as a birthday gift');
select is((select count(*)::int from public.notifications where member_id = '22222222-0000-4000-8000-000000000001' and kind = 'birthday_gift'), 1,
  '[補充][US-04.5][AC-1] one notice is created');

-- 王姐 enters a birthday in the current month: the gift comes at once. One change, then refused.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.set_my_birthday(extract(month from now() at time zone 'Asia/Taipei')::integer, 1) ->> 'gifted', 'true',
  '[補充][US-04.5][AC-3] entering a birthday in its month gives this year''s gift at once');
select is(public.set_my_birthday(extract(month from now() at time zone 'Asia/Taipei')::integer % 12 + 1, 1) ->> 'gifted', 'false',
  '[補充][US-04.5][AC-3] one change is allowed and gives no second gift');
select is(public.set_my_birthday(5, 5) ->> 'code', 'LOCKED', '[補充][US-04.5][AC-3] a second change is refused');
select is((select count(*)::int from public.birthday_gifts), 1, '[補充][US-04.5][AC-2] others'' gifts are not visible');
reset role;

select * from finish();
rollback;
