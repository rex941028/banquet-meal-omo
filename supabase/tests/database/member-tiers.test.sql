-- 21.1 (#90): tiers follow net spend over 12 months; points are earned at the tier, clawed back as earned.
begin;
select plan(16);

-- 陳小美 picks up a NT$3,200 order (4 × NT$800 紅蟳米糕 price stand-in).
insert into public.orders (id, number, member_id, status, payment_method, subtotal, total, pickup_location_id) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'T-TIER-1', '22222222-0000-4000-8000-000000000001', 'ready_for_pickup', 'transfer', 3200, 3200, 'st-hall');
insert into public.order_items (order_id, product_id, name, qty, unit_price) values
  ('bbbbbbbb-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002', '紅蟳米糕', 4, 800);
select is(public._member_current_tier('22222222-0000-4000-8000-000000000001'), 'regular', '[21.1][AC-1] a new member starts as 一般會員');
update public.orders set status = 'picked_up', picked_up_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select is((select tier || ':' || spend from public.member_tiers where member_id = '22222222-0000-4000-8000-000000000001'), 'silver:3200',
  '[21.1][AC-1] reaching NT$3,000 on pickup raises the member to 銀卡');
select is((select count(*)::int from public.member_tier_changes where member_id = '22222222-0000-4000-8000-000000000001'), 1, '[21.1][AC-1] the change is logged once');

-- The next order is paid at the silver rate, and the ledger keeps the multiplier.
insert into public.orders (id, number, member_id, status, payment_method, subtotal, total, pickup_location_id) values
  ('bbbbbbbb-0000-4000-8000-000000000002', 'T-TIER-2', '22222222-0000-4000-8000-000000000001', 'pending_payment', 'transfer', 1000, 1000, 'st-hall');
select public._fulfill_paid_order('bbbbbbbb-0000-4000-8000-000000000002');
select is((select delta || ':' || multiplier_pct from public.point_ledger where order_id = 'bbbbbbbb-0000-4000-8000-000000000002' and kind = 'earn'), '15:150',
  '[21.1][AC-1] the next order earns 1.5 times and the ledger records the rate');
select ok((select reason like '%銀卡會員 1.5 倍%' from public.point_ledger where order_id = 'bbbbbbbb-0000-4000-8000-000000000002' and kind = 'earn'),
  '[21.1][AC-1] the ledger line names the tier and rate');
select is(public._order_points_earned('bbbbbbbb-0000-4000-8000-000000000002'), 15, '[21.1][AC-2] clawbacks use what the order actually earned');

-- Members read only their own tier, and cannot change it.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select tier from public.member_tiers), 'silver', '[21.1][AC-1] the member sees their own tier');
update public.member_tiers set tier = 'gold', spend = 99999;
select throws_ok($$ insert into public.member_tier_changes (member_id, from_tier, to_tier, spend, reason) values ('22222222-0000-4000-8000-000000000001', 'silver', 'gold', 1, 'x') $$,
  '42501', null, '[21.1][AC-3] members cannot write tier changes');
select throws_ok($$ select public.refresh_member_tiers() $$, '42501', null, '[21.1][AC-3] members cannot run the tier job');
reset role;
select is((select tier from public.member_tiers where member_id = '22222222-0000-4000-8000-000000000001'), 'silver', '[21.1][AC-3] a member cannot raise their own tier');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.member_tiers where member_id = '22222222-0000-4000-8000-000000000001'), 0, '[21.1][AC-3] others cannot read the tier');
reset role;

-- A return of 1 of 4 refunds NT$800: spend 2,400 drops below the silver line.
insert into public.order_returns (id, order_id, request_key, reason, handled_by) values
  ('cccccccc-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'tier-return-01', '顧客退貨', '22222222-0000-4000-8000-000000000002');
insert into public.order_return_items (return_id, product_id, qty, condition, disposition) values
  ('cccccccc-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002', 1, 'frozen', 'quarantine');
select is((select tier || ':' || spend from public.member_tiers where member_id = '22222222-0000-4000-8000-000000000001'), 'regular:2400',
  '[21.1][AC-2] the refund leaves the spend and lowers the tier');
select is((select count(*)::int from public.member_tier_changes where member_id = '22222222-0000-4000-8000-000000000001' and to_tier = 'regular'), 1,
  '[21.1][AC-2] the downgrade is logged');

-- Re-running the job changes nothing; a year later the order leaves the window once.
set local role service_role;
select is(public.refresh_member_tiers(), 0, '[21.1][AC-3] a re-run changes nothing');
reset role;
update public.orders set picked_up_at = now() - interval '13 months' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select public._refresh_member_tier('22222222-0000-4000-8000-000000000001', '測試');
select is((select spend from public.member_tiers where member_id = '22222222-0000-4000-8000-000000000001'), 0, '[21.1][AC-3] orders older than 12 months drop out');
select is((select count(*)::int from public.member_tier_changes where member_id = '22222222-0000-4000-8000-000000000001'), 2,
  '[21.1][AC-3] no duplicate change when the tier stays the same');

select * from finish();
rollback;
