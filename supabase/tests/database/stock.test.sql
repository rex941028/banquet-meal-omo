-- US 31.1, 31.2, 31.3, 31.5, 32.2, 32.3: store stock, transfer confirmation, points and pickup.
begin;
select plan(20);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';

-- 東坡肉 has 1 portion in the store. The first order reserves it; the second is refused.
insert into t values ('o1', public.place_order('[{"slug":"dong-po-rou","qty":1}]', false));
select is((select v ->> 'ok' from t where k = 'o1'), 'true', '[31.5][AC-3] first order for the last portion succeeds');
insert into t values ('o2', public.place_order('[{"slug":"dong-po-rou","qty":1}]', false));
select is((select v ->> 'code' from t where k = 'o2'), 'OUT_OF_STOCK', '[31.5][AC-3] second order is refused: no overselling');
select is((select (v ->> 'remaining')::int from t where k = 'o2'), 0, '[31.5][AC-3] refusal reports the remaining quantity');

-- Pickup only, paid by transfer, with no shipping fee: total = subtotal.
select is((select payment_method from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')), 'transfer',
  '[31.2][AC-1] orders are paid by bank transfer');
select is((select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')),
  520, '[31.2][AC-1] total = subtotal when no points are used');

-- Points: cap is 20% of 5,360 = 1,072, but 小美 only has 120 points, so 120 are used.
insert into t values ('o3', public.place_order('[{"slug":"ec-sp-004","qty":2}]', true));
select is((select points_used from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')),
  120, '[US-04.4][AC-2] points used never exceed the balance or the 20% cap');

-- Customers cannot confirm their own transfer.
select throws_ok(format($$ select public.confirm_payment(%L, 1) $$, (select v ->> 'order_id' from t where k = 'o3')),
  '42501', null, '[1.2][AC-3] customers cannot confirm payments');

-- Store staff confirm the transfer.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('n3', public.confirm_payment((select (v ->> 'order_id')::uuid from t where k = 'o3'),
  (select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3'))));
select is((select v ->> 'already' from t where k = 'n3'), 'false', '[32.3][AC-1] first confirmation records the payment');
select is((select status from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), 'ready_for_pickup',
  '[32.3][AC-1] a confirmed order is ready for pickup with a token');
insert into t values ('n3b', public.confirm_payment((select (v ->> 'order_id')::uuid from t where k = 'o3'),
  (select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3'))));
select is((select v ->> 'already' from t where k = 'n3b'), 'true', '[32.3][AC-2] a repeated confirmation is processed only once');
insert into t values ('bad', public.confirm_payment((select (v ->> 'order_id')::uuid from t where k = 'o1'), 1));
select is((select v ->> 'reason' from t where k = 'bad'), 'AMOUNT_MISMATCH', '[32.3][AC-3] a confirmation with the wrong amount is rejected');
reset role;
select is((select qty from public.inventory_lots where id = 'lot-ec-sp-004-s'), 20, '[31.3][AC-1] confirming the transfer keeps stock reserved, not deducted');
select is((select sum(qty)::int from public.stock_reservations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), 2,
  '[31.3][AC-1] the confirmed order still holds its reservation until pickup');

-- Expired hold is released and stock returns.
set local role service_role;
update public.orders set expires_at = now() - interval '1 minute' where id = (select (v ->> 'order_id')::uuid from t where k = 'o1');
select is(public.release_expired(), 1, '[31.2][AC-2] cron releases the expired order');
select is((select count(*)::int from public.stock_reservations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o1')), 0,
  '[31.2][AC-2] its reservation is gone');

-- Store redemption
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('tok', to_jsonb((select pickup_token from public.orders where status = 'ready_for_pickup' limit 1)));
select is(public.redeem_pickup((select v #>> '{}' from t where k = 'tok'), 'st-hall') ->> 'status', 'ok', '[31.3][AC-1] staff redeems the pickup');
select is(public.redeem_pickup((select v #>> '{}' from t where k = 'tok'), 'st-hall') ->> 'status', 'already',
  '[32.2][AC-3] scanning the same code again is reported, not redeemed twice');
reset role;
select is((select qty from public.inventory_lots where id = 'lot-ec-sp-004-s'), 18, '[31.3][AC-3] pickup deducts the reserved stock exactly once');
select is((select count(*)::int from public.stock_reservations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), 0,
  '[31.3][AC-1] pickup releases the reservation');
select is((select sum(qty)::int from public.order_lot_allocations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), 2,
  '[31.3][AC-1] pickup records which lots left the store');

select * from finish();
rollback;
