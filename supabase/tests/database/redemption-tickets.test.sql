-- 32.1 (#19): redemption tickets in the wallet, redeemed once by store staff.
begin;
select plan(14);

-- 小美 sees her 3 demo tickets; another customer sees none of them.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select count(*)::int from public.redemption_tickets), 3, '[32.1][AC-1] the member sees the tickets in her wallet');
select throws_ok($$ select public.redeem_ticket('RD260001') $$, '42501', null, '[32.1][AC-3] a customer cannot redeem a ticket');
update public.redemption_tickets set status = 'used', used_at = now();
select is((select count(*)::int from public.redemption_tickets where status = 'available'), 3,
  '[32.1][AC-3] tickets cannot be changed around redeem_ticket');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-0000000000ff';
select is((select count(*)::int from public.redemption_tickets), 0, '[32.1][AC-3] another member cannot read someone else''s tickets');
reset role;

-- Store staff look up, redeem once, and refuse expired or unknown codes.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.redeem_ticket(' rd260001 ', false) ->> 'status', 'ok', '[32.1][AC-1] staff look a valid ticket up by its code');
select is((select status from public.redemption_tickets where code = 'RD260001'), 'available', '[32.1][AC-1] a lookup does not use the ticket');
select is(public.redeem_ticket('RD260001') ->> 'status', 'ok', '[32.1][AC-1] staff redeem the ticket');
select is(public.redeem_ticket('RD260001') ->> 'status', 'already', '[32.1][AC-2] a used ticket cannot be redeemed again');
select is(public.redeem_ticket('RD260003') ->> 'status', 'expired', '[32.1][AC-2] an expired ticket is refused');
select is(public.redeem_ticket('RD999999') ->> 'status', 'not_found', '[32.1][AC-2] an unknown code is refused');
select throws_ok($$ select public.issue_ticket('{"title":"x","ends_at":"2099-01-01"}') $$, '42501', null, '[32.1][AC-3] only admins hand out tickets');
reset role;

select is((select array[status, (used_at is not null)::text, (used_by = '22222222-0000-4000-8000-000000000002')::text] from public.redemption_tickets where code = 'RD260001'),
  array['used', 'true', 'true'], '[32.1][AC-2] the ticket records when and by whom it was used');

-- Admins hand a ticket to one phone number; it gets its own code.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.issue_ticket(jsonb_build_object('title', '來店禮', 'description', '小菜一份', 'ends_at', now() + interval '7 days'), '0912345678') ->> 'issued',
  '1', '[32.1][AC-1] an admin hands a ticket to one member');
select is(public.issue_ticket(jsonb_build_object('title', '來店禮', 'ends_at', now() - interval '1 day'), '0912345678') ->> 'ok',
  'false', '[32.1][AC-2] a ticket that has already ended is not handed out');
reset role;

select * from finish();
rollback;
