-- 31.6 (#37): pickup reminder and overdue handling by the daily job.
begin;
select plan(22);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

-- 黑蒜雞湯 plays a small item (released back to stock when overdue).
update public.products set storage_type = 'goods' where slug = 'ec-sp-002';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o', public.place_order('[{"slug":"ec-sp-003","qty":1},{"slug":"ec-sp-002","qty":1}]', false));
insert into t values ('p', public.place_order('[{"slug":"dong-po-rou","qty":1}]', false));
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment((select (v ->> 'order_id')::uuid from t where k = 'o'), 1960);
select public.confirm_payment((select (v ->> 'order_id')::uuid from t where k = 'p'), 520);
reset role;
insert into t select 'oid', v -> 'order_id' from t where k = 'o';
insert into t select 'pid', v -> 'order_id' from t where k = 'p';

select is((select pickup_due_at from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')),
  (((now() at time zone 'Asia/Taipei')::date + 6)::timestamp) at time zone 'Asia/Taipei',
  '[31.6][AC-1] the deadline is the end of the 5th day after confirmation (Taipei time)');

-- Two days before the deadline nothing happens.
set local role service_role;
select is(public.process_pickup_deadlines(now()) ->> 'reminded', '0', '[31.6][AC-3] no reminder before the day before the deadline');
-- The day before the deadline: one reminder per order, even if the job runs twice.
select is(public.process_pickup_deadlines((select pickup_due_at - interval '12 hours' from public.orders
  where id = (select (v #>> '{}')::uuid from t where k = 'oid'))) ->> 'reminded', '2', '[31.6][AC-1] the day before the deadline, a reminder goes out');
select is(public.process_pickup_deadlines((select pickup_due_at - interval '6 hours' from public.orders
  where id = (select (v #>> '{}')::uuid from t where k = 'oid'))) ->> 'reminded', '0', '[31.6][AC-3] a rerun does not remind again');
reset role;
select is((select count(*)::int from public.notifications where kind = 'pickup_reminder'
  and order_id = (select (v #>> '{}')::uuid from t where k = 'oid')), 1, '[31.6][AC-1] the reminder is recorded once');

-- 小美 picks up the second order in time; the first one is left.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.redeem_pickup((select pickup_token from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'pid')), 'st-hall');
reset role;

set local role service_role;
insert into t values ('run', public.process_pickup_deadlines((select pickup_due_at + interval '1 hour' from public.orders
  where id = (select (v #>> '{}')::uuid from t where k = 'oid'))));
reset role;
select is((select v ->> 'overdue' from t where k = 'run'), '1', '[31.6][AC-2] the unclaimed order is processed, the picked-up one is not');
select is((select status from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), 'overdue',
  '[31.6][AC-2] the order becomes overdue');
select is((select status from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'pid')), 'picked_up',
  '[31.6][AC-3] a picked-up order is left alone');
select is((select qty from public.inventory_lots where id = 'lot-ec-sp-003-s'), 29, '[31.6][AC-2] the frozen item is deducted, not restocked');
select is((select qty from public.stock_disposals where source = 'overdue' and lot_id = 'lot-ec-sp-003-s'), 1,
  '[31.6][AC-2] the frozen item lands in the disposal pool');
select is((select qty from public.inventory_lots where id = 'lot-ec-sp-002-s'), 40, '[31.6][AC-2] the small item stays in stock');
select is((select available from public.product_availability()
  where product_id = '11111111-0000-4000-8000-000000000102' and location_id = 'st-hall'), 40,
  '[31.6][AC-2] the small item is sellable again');
-- Frozen food is not refunded; the small item that went back on sale is.
select is((select amount from public.order_refunds where source = 'overdue'
  and order_id = (select (v #>> '{}')::uuid from t where k = 'oid')), 680,
  '[31.6][AC-4] only the item that goes back on sale is refunded, not the frozen one');
select ok((select due_at = (select pickup_due_at + interval '1 hour 15 days' from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid'))
  from public.order_refunds where source = 'overdue' and order_id = (select (v #>> '{}')::uuid from t where k = 'oid')),
  '[31.6][AC-4] the refund is due 15 days after the order became overdue');
select is((select delta from public.point_ledger where kind = 'clawback'
  and order_id = (select (v #>> '{}')::uuid from t where k = 'oid')), -6,
  '[31.6][AC-4] the points earned on the refunded item are taken back (19 × 680 / 1,960)');
select is((select count(*)::int from public.notifications where kind = 'pickup_overdue'
  and order_id = (select (v #>> '{}')::uuid from t where k = 'oid')), 1, '[31.6][AC-2] the customer is told');

-- The token no longer works.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.redeem_pickup((select pickup_token from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), 'st-hall') ->> 'status',
  'overdue', '[31.6][AC-2] an overdue order cannot be redeemed');
reset role;

-- Running again changes nothing.
set local role service_role;
select is(public.process_pickup_deadlines(now() + interval '10 days') ->> 'overdue', '0', '[31.6][AC-3] a rerun processes nothing twice');
reset role;
select is((select count(*)::int from public.stock_disposals where source = 'overdue'), 1, '[31.6][AC-3] a rerun adds no disposal');
select is((select count(*)::int from public.order_refunds where source = 'overdue'), 1, '[31.6][AC-3] a rerun adds no refund');
select is((select qty from public.inventory_lots where id = 'lot-ec-sp-003-s'), 29, '[31.6][AC-3] a rerun does not deduct again');
set local role authenticated;
select throws_ok($$ select public.process_pickup_deadlines() $$, '42501', null,
  '[31.6][AC-1] only the scheduled job can run the deadline check');
reset role;

select * from finish();
rollback;
