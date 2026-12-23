-- 21.14 (#92): referral codes. 陳小美 (…0001) refers 王姐 (…0002); 林經理 (…0003) checks the refusals.
begin;
select plan(18);

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select matches(public.my_referral_code(), '^R[A-HJ-NP-Z2-9]{6}$', '[21.14][AC-1] each member gets a readable code');
select is(public.my_referral_code(), (select code from public.referral_codes where member_id = '22222222-0000-4000-8000-000000000001'),
  '[21.14][AC-1] the code stays the same');
select is(public.apply_referral_code(public.my_referral_code()) ->> 'code', 'SELF', '[21.14][AC-2] a member cannot enter their own code');
select throws_ok($$ insert into public.referrals (referee_id, referrer_id) values ('22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003') $$,
  '42501', null, '[21.14][AC-2] members cannot write referrals themselves');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.apply_referral_code('RZZZZZZ') ->> 'code', 'NOT_FOUND', '[21.14][AC-2] an unknown code is refused');
select is((select count(*)::int from public.referral_codes), 0, '[21.14][AC-2] members cannot look up other members'' codes');
reset role;
-- 王姐 got the code from 陳小美 in person; spaces and lower case are accepted.
select set_config('test.code', (select ' ' || lower(code) || ' ' from public.referral_codes where member_id = '22222222-0000-4000-8000-000000000001'), true);
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.apply_referral_code(current_setting('test.code')) ->> 'ok', 'true', '[21.14][AC-1] a new member enters a friend''s code');
select is(public.apply_referral_code(current_setting('test.code')) ->> 'code', 'ALREADY_USED', '[21.14][AC-2] a second code is refused');
reset role;

-- A cancelled first order gives nothing.
insert into public.orders (id, number, member_id, status, payment_method, subtotal, total, pickup_location_id) values
  ('bbbbbbbb-0000-4000-8000-000000000021', 'T-REF-1', '22222222-0000-4000-8000-000000000002', 'pending_payment', 'transfer', 800, 800, 'st-hall'),
  ('bbbbbbbb-0000-4000-8000-000000000022', 'T-REF-2', '22222222-0000-4000-8000-000000000002', 'ready_for_pickup', 'transfer', 800, 800, 'st-hall'),
  ('bbbbbbbb-0000-4000-8000-000000000023', 'T-REF-3', '22222222-0000-4000-8000-000000000002', 'ready_for_pickup', 'transfer', 800, 800, 'st-hall'),
  ('bbbbbbbb-0000-4000-8000-000000000024', 'T-REF-4', '22222222-0000-4000-8000-000000000003', 'pending_payment', 'transfer', 800, 800, 'st-hall');
insert into public.order_items (order_id, product_id, name, qty, unit_price) values
  ('bbbbbbbb-0000-4000-8000-000000000022', '11111111-0000-4000-8000-000000000002', '紅蟳米糕', 1, 800);
update public.orders set status = 'cancelled' where id = 'bbbbbbbb-0000-4000-8000-000000000021';
select is((select count(*)::int from public.point_ledger where kind = 'referral'), 0, '[21.14][AC-3] a cancelled first order gives no referral points');

-- The first pickup rewards both sides once, with a notice each.
update public.orders set status = 'picked_up', picked_up_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000022';
select is((select string_agg(delta::text, ',') from public.point_ledger where kind = 'referral'), '50,50', '[21.14][AC-1] both sides get 50 points');
select is((select count(distinct member_id)::int from public.notifications where kind = 'referral_reward'), 2, '[21.14][AC-1] both sides get a notice');
update public.orders set status = 'picked_up', picked_up_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000023';
select is((select count(*)::int from public.point_ledger where kind = 'referral'), 2, '[21.14][AC-3] a later pickup does not reward again');

-- Both sides can see the referral; 王姐 still sees only her own code.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select status from public.referrals), 'rewarded', '[21.14][AC-1] the referrer sees the rewarded referral');
reset role;

-- 林經理 (admin) has already ordered: too late to enter a code.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is((select count(*)::int from public.referrals), 1, '[21.14][AC-1] the admin can check referrals');
select is(public.apply_referral_code(current_setting('test.code')) ->> 'code', 'ALREADY_ORDERED', '[21.14][AC-2] a member who has ordered is refused');
reset role;

-- A return on the rewarding order takes both rewards back and voids the referral for good.
insert into public.order_returns (id, order_id, request_key, reason, handled_by) values
  ('cccccccc-0000-4000-8000-000000000021', 'bbbbbbbb-0000-4000-8000-000000000022', 'referral-return-01', '顧客退貨', '22222222-0000-4000-8000-000000000002');
select is((select count(*)::int from public.point_ledger where kind = 'clawback' and delta = -50 and reason like '推薦訂單 T-REF-2 退貨%'), 2,
  '[21.14][AC-3] a return takes the referral points back from both sides');
select is((select status from public.referrals where referee_id = '22222222-0000-4000-8000-000000000002'), 'void', '[21.14][AC-3] the referral is void');
update public.orders set status = 'ready_for_pickup' where id = 'bbbbbbbb-0000-4000-8000-000000000023';
update public.orders set status = 'picked_up' where id = 'bbbbbbbb-0000-4000-8000-000000000023';
select is((select count(*)::int from public.point_ledger where kind = 'referral'), 2, '[21.14][AC-3] a void referral never rewards again');

select * from finish();
rollback;
