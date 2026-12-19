-- US-04.3 (#23), US-04.4 (#24), #8: point expiry, FIFO spending, cap and refunds.
begin;
select plan(21);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

-- 小美 (seed) has one 120-point credit. Give her an older credit that expires
-- in 5 days and one that expired yesterday but has not been swept yet.
insert into public.point_ledger (member_id, delta, reason, kind, expires_at, remaining, created_at) values
  ('22222222-0000-4000-8000-000000000001', 30, 'test soon', 'earn', now() + interval '5 days', 30, now() - interval '360 days'),
  ('22222222-0000-4000-8000-000000000001', 10, 'test stale', 'earn', now() - interval '1 day', 10, now() - interval '366 days');
update public.members set points = points + 40 where id = '22222222-0000-4000-8000-000000000001';

select is((select remaining from public.point_ledger where member_id = '22222222-0000-4000-8000-000000000001' and reason = '門市消費累點'),
  120, '[US-04.3][AC-1] the seed credit carries its full remaining balance');
select ok((select expires_at > now() + interval '364 days' from public.point_ledger
  where member_id = '22222222-0000-4000-8000-000000000001' and reason = '門市消費累點'),
  '[US-04.3][AC-1] a new credit expires 12 months after it was earned');

-- 2 × 魚翅羹 = 2,560; cap 512. Before quoting, the stale 10 points expire, so 150 are used.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o1', public.place_order('[{"slug":"ec-sp-003","qty":2}]', true));
reset role;
select is((select points_used from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')),
  150, '[US-04.4][AC-2] expired points cannot be used: only the 150 valid points are spent');
select is((select delta from public.point_ledger where member_id = '22222222-0000-4000-8000-000000000001' and kind = 'expire'),
  -10, '[US-04.3][AC-1] the expired credit shows as an expiry entry');
select is((select remaining from public.point_ledger where reason = 'test soon'), 0,
  '[US-04.4][AC-1] spending uses the credit that expires first');
select is((select source_expires_at::date from public.point_ledger
  where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o1') and kind = 'redeem'),
  (select expires_at::date from public.point_ledger where reason = '門市消費累點'),
  '[US-04.4][AC-1] the redeem entry remembers the latest expiry it consumed');
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 0,
  '[US-04.4][AC-2] the balance never goes below zero');

-- Cancelling the unpaid order returns the 150 points exactly once.
set local role service_role;
update public.orders set expires_at = now() - interval '1 minute' where id = (select (v ->> 'order_id')::uuid from t where k = 'o1');
select is(public.release_expired(), 1, '[US-04.4][AC-3] the unpaid order is cancelled');
select is(public.release_expired(), 0, '[US-04.4][AC-3] running the job again changes nothing');
reset role;
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 150,
  '[US-04.4][AC-3] the spent points come back once');
select ok((select expires_at >= now() + interval '29 days' from public.point_ledger
  where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o1') and kind = 'refund'),
  '[US-04.4][AC-3] returned points stay valid for at least 30 days');

-- The daily job expires what is due, once.
update public.point_ledger set expires_at = now() - interval '1 minute'
  where member_id = '22222222-0000-4000-8000-000000000001' and kind = 'refund';
set local role service_role;
select is(public.expire_points(), 150, '[US-04.3][AC-1] the daily job expires the due credit');
select is(public.expire_points(), 0, '[US-04.3][AC-1] a second run expires nothing more');
reset role;
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'),
  (select coalesce(sum(remaining), 0)::int from public.point_ledger where member_id = '22222222-0000-4000-8000-000000000001'),
  '[US-04.3][AC-1] the balance equals the open credits in the ledger');

-- Another member cannot read 小美's ledger; the cap is enforced by the database too.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.point_ledger where member_id = '22222222-0000-4000-8000-000000000001'), 0,
  '[US-04.3][AC-3] another member cannot read the ledger');
reset role;
select throws_ok($$
  insert into public.orders (number, member_id, status, payment_method, subtotal, points_used, total)
  values ('CAPTEST', '22222222-0000-4000-8000-000000000001', 'pending_payment', 'transfer', 1000, 201, 799) $$,
  '23514', null, '[US-04.4][AC-2] an order cannot use more than 20% of the subtotal in points');

-- The member cancels a pending order themselves: stock and points come back once.
select public._add_points('22222222-0000-4000-8000-000000000001', 100, 'test cancel', null);
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o2', public.place_order('[{"slug":"dong-po-rou","qty":1}]', true));
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'o2')) ->> 'reason', 'NOT_FOUND',
  '[US-04.4][AC-3] another member cannot cancel the order');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'o2')) ->> 'already', 'false',
  '[US-04.4][AC-3] the member cancels their pending order');
select is(public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'o2')) ->> 'already', 'true',
  '[US-04.4][AC-3] cancelling twice is reported, not repeated');
reset role;
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 100,
  '[US-04.4][AC-3] cancelling returns the spent points once');
select is((select available from public.product_availability()
  where product_id = '11111111-0000-4000-8000-000000000003' and location_id = 'st-hall'), 1,
  '[US-04.4][AC-3] cancelling releases the reserved stock');

select * from finish();
rollback;
