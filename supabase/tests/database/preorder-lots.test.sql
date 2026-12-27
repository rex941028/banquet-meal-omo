-- US-12.1 / US-13.2: a preorder takes its lots from the store at pickup, so a recall finds its buyer.
begin;
select plan(24);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated;
create temp table d as select pickup_from + 1 as day from public.preorder_campaigns where id = '55555555-0000-4000-8000-000000000001';
grant select on d to authenticated;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Taipei')::date $$;
create function pg_temp.qty(p_lot text) returns integer language sql as $$ select qty from public.inventory_lots where id = p_lot $$;
create function pg_temp.sellable(p_slug text) returns integer language sql as $$
  select a.available from public.product_availability() a join public.products p on p.id = a.product_id where p.slug = p_slug and a.location_id = 'st-hall' $$;
create view pg_temp.o as select t.k, x.* from t join public.orders x on x.id = (t.v ->> 'order_id')::uuid;
grant select on pg_temp.o to authenticated;

-- ec-hotpot-001 has 5 in the store (150 days left); one more lot expires earlier.
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
  values ('lot-test-hp', '11111111-0000-4000-8000-000000000111', 'st-hall', 'HP-EARLY', current_date + 60, 1);
-- The set is not offered on the admin form, but a campaign can hold one.
insert into public.preorder_items (campaign_id, product_id, quota)
  select '55555555-0000-4000-8000-000000000001', id, 5 from public.products where slug = 'ec-set-002';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t select k, public.place_preorder('55555555-0000-4000-8000-000000000001', lines::jsonb, (select day from d)) from (values
  ('two', '[{"slug":"ec-hotpot-001","qty":2}]'), ('ten', '[{"slug":"ec-hotpot-001","qty":10}]'), ('held', '[{"slug":"ec-hotpot-002","qty":3}]'),
  ('unpaid', '[{"slug":"ec-hotpot-002","qty":1}]'), ('late', '[{"slug":"ec-hotpot-001","qty":1},{"slug":"ec-bakery-002","qty":1}]'),
  ('set', '[{"slug":"ec-set-002","qty":2}]')) x(k, lines);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment(id, total) from pg_temp.o where k <> 'unpaid';

-- Enough stock: the pickup deducts it, earliest expiry first, and records the lots.
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'two'), 'st-hall', false) ->> 'status', 'ok',
  '[補充][US-12.1][AC-1] a paid preorder can be picked up when the store has the stock');
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'two'), 'st-hall') ->> 'status', 'ok', '[補充][US-12.1][AC-1] and is redeemed');
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'two'), 'st-hall') ->> 'status', 'already', '[補充][US-12.1][AC-1] once');
reset role;
select is(array[pg_temp.qty('lot-test-hp'), pg_temp.qty('lot-ec-hotpot-001-s')], array[0, 4], '[31.3][AC-1] the pickup of a preorder deducts stock, earliest expiry first');
select is((select string_agg(lot_id || ':' || qty, ',' order by lot_id) from public.order_lot_allocations where order_id = (select id from pg_temp.o where k = 'two')),
  'lot-ec-hotpot-001-s:1,lot-test-hp:1', '[31.3][AC-1] and records which lots left the store');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.lot_recall_preview('HP-EARLY') -> 'orders' -> 0 ->> 'order_number', (select number from pg_temp.o where k = 'two'),
  '[US-13.2][AC-1] a recall lookup finds the preorder that took the lot');
select is(public.recall_lot('HP-EARLY', '供應商通知原料可能受污染') -> 'recall' ->> 'members_notified', '1', '[US-13.2][AC-1] and its buyer is notified');
reset role;

-- Not enough on record: nothing is handed over or changed until the goods are registered.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'ten'), 'st-hall', false) - 'order_id',
  jsonb_build_object('status', 'no_stock', 'missing', (select name from public.products where slug = 'ec-hotpot-001') || ' 6 份'),
  '[補充][US-12.1][AC-2] the scan says what is not on record before anything is handed over');
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'ten'), 'st-hall') ->> 'status', 'no_stock', '[補充][US-12.1][AC-2] redeeming is refused');
reset role;
select is((select status || ':' || pg_temp.qty('lot-ec-hotpot-001-s') || ':' || (select count(*) from public.stock_reservations r where r.order_id = o.id) || ':'
  || (select count(*) from public.order_lot_allocations a where a.order_id = o.id) from pg_temp.o where k = 'ten'), 'ready_for_pickup:4:0:0',
  '[補充][US-12.1][AC-2] a refused pickup changes no order, stock or lot record');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select public.adjust_stock('lot-ec-hotpot-001-s', 6, '新批次入庫');
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'ten'), 'st-hall') ->> 'status', 'ok', '[補充][US-12.1][AC-1] registering the goods lets the pickup go on');
reset role;
select is(pg_temp.qty('lot-ec-hotpot-001-s'), 0, '[31.3][AC-1] every portion is deducted');

-- From 3 days before the pickup date, stock is kept for paid preorders first (ec-hotpot-002: 5 in the store, 3 preordered).
select is(pg_temp.sellable('ec-hotpot-002'), 5, '[補充][US-12.1][AC-1] a preorder for a later date does not take stock on hand');
update public.orders set preorder_pickup_on = pg_temp.today() + 4 where id in (select id from pg_temp.o where k in ('held', 'unpaid'));
select is(pg_temp.sellable('ec-hotpot-002'), 5, '[補充][US-12.1][AC-1] nor 4 days before its date');
update public.orders set preorder_pickup_on = pg_temp.today() + 3 where id in (select id from pg_temp.o where k in ('held', 'unpaid'));
select is(pg_temp.sellable('ec-hotpot-002'), 2, '[補充][US-12.1][AC-1] 3 days before, paid portions are no longer for sale; unpaid ones are');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('greedy', public.place_order('[{"slug":"ec-hotpot-002","qty":3}]', false));
insert into t values ('rest', public.place_order('[{"slug":"ec-hotpot-002","qty":2}]', false));
reset role;
select is((select array[v ->> 'code', v ->> 'remaining'] from t where k = 'greedy'), array['OUT_OF_STOCK', '2'], '[補充][US-12.1][AC-1] an order cannot buy what a preorder is about to collect');
select is((select v ->> 'ok' from t where k = 'rest'), 'true', '[補充][US-12.1][AC-1] the rest can still be sold');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'held'), 'st-hall') ->> 'status', 'ok', '[補充][US-12.1][AC-1] and the preorder is still collected');
-- A set is taken from the lots of its dishes.
select is(public.redeem_pickup((select pickup_token from pg_temp.o where k = 'set'), 'st-hall') ->> 'status', 'ok', '[補充][US-12.1][AC-1] a preordered set is collected');
select throws_ok($$ select public._hold_preorder_stock((select id from pg_temp.o where k = 'late')) $$, '42501', null, '[31.3][AC-1] staff cannot call the stock helpers directly');
reset role;
select is((select string_agg(lot_id || ':' || qty, ',' order by lot_id) from public.order_lot_allocations where order_id = (select id from pg_temp.o where k = 'set')),
  'lot-ec-sp-002-s:2,lot-ec-sp-003-s:2', '[31.3][AC-1] and records the lots of its dishes');

-- An unclaimed preorder follows the overdue rules: frozen goods are written off with their lot, the rest goes back on sale.
update public.inventory_lots set qty = 1 where id = 'lot-ec-hotpot-001-s';
update public.orders set preorder_pickup_on = pg_temp.today() - 6, pickup_due_at = now() - interval '1 hour' where id = (select id from pg_temp.o where k = 'late');
select is(public.process_pickup_deadlines() ->> 'overdue', '1', '[31.6][AC-2] the unclaimed preorder is overdue');
select is((select string_agg(lot_id || ':' || qty, ',') from public.stock_disposals where order_id = (select id from pg_temp.o where k = 'late')), 'lot-ec-hotpot-001-s:1',
  '[31.6][AC-2] its frozen goods are written off with their lot');
select is(array[pg_temp.qty('lot-ec-hotpot-001-s'), pg_temp.sellable('ec-hotpot-001'), pg_temp.sellable('ec-bakery-002')], array[0, 0, 8],
  '[31.6][AC-2] and never sold again, while the gift box goes back on sale');

select * from finish();
rollback;
