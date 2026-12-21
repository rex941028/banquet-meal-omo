-- 30.3: low-stock and lot-expiry alerts, written once per item and level by the daily job.
begin;
select plan(17);

-- A store lot of ec-sp-001 that expired yesterday, one that expires in 5 days and one in 20.
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty) values
  ('t-exp', '11111111-0000-4000-8000-000000000101', 'st-hall', 'T-EXP', (now() at time zone 'Asia/Taipei')::date - 1, 10),
  ('t-d7', '11111111-0000-4000-8000-000000000101', 'st-hall', 'T-D7', (now() at time zone 'Asia/Taipei')::date + 5, 4),
  ('t-d30', '11111111-0000-4000-8000-000000000101', 'st-hall', 'T-D30', (now() at time zone 'Asia/Taipei')::date + 20, 6);
-- ec-sp-002 sold out at the store.
update public.inventory_lots set qty = 0 where id = 'lot-ec-sp-002-s';

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, anon, service_role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into t values ('set', public.set_safety_stock('ec-sp-003', 35));
insert into t values ('bad', public.set_safety_stock('ec-sp-003', -1));
insert into t values ('none', public.set_safety_stock('nope', 5));
insert into t select 'snap', jsonb_agg(to_jsonb(a)) from public.stock_alert_snapshot() a;
reset role;

select is((select v ->> 'ok' from t where k = 'set'), 'true', '[30.3][AC-1] an admin sets the safety stock of a product');
select is((select v ->> 'ok' from t where k = 'bad'), 'false', '[30.3][AC-1] a negative safety stock is refused');
select is((select v ->> 'message' from t where k = 'none'), '找不到這個商品', '[30.3][AC-1] an unknown product is refused');

create temp view snap as
  select x.* from t, jsonb_to_recordset(t.v) as x(kind text, level text, product_name text, lot_no text, qty int, safety_stock int, expires_on date, days_left int)
  where t.k = 'snap';
grant select on snap to authenticated, anon, service_role;

select is((select array[level, qty::text, safety_stock::text] from snap where kind = 'low_stock' and safety_stock = 35), array['low', '30', '35'], '[30.3][AC-1] sellable stock below the safety stock is listed with what is left');
select is((select count(*)::int from snap where kind = 'low_stock' and level = 'out' and qty = 0
  and product_name = (select name from public.products where slug = 'ec-sp-002')), 1, '[30.3][AC-1] a product sold out at the store is listed as out');
select is((select array[level, qty::text, days_left::text] from snap where lot_no = 'T-D7'), array['d7', '4', '5'],
  '[30.3][AC-1] a lot expiring within 7 days is listed with its lot, units and days left');
select is((select array[level, expires_on::text] from snap where lot_no = 'T-D30'),
  array['d30', ((now() at time zone 'Asia/Taipei')::date + 20)::text], '[30.3][AC-1] a lot expiring within 30 days is listed with its date');
select is((select count(*)::int from snap where lot_no like 'EC-SP-001-%'), 0, '[30.3][AC-1] lots far from expiry are not listed');

-- AC-2: an expired lot is not sellable and is flagged for disposal.
select is((select array[kind, level, days_left::text] from snap where lot_no = 'T-EXP'), array['expired', 'expired', '-1'],
  '[30.3][AC-2] an expired lot is flagged as expired');
select is((select sum(free)::int from public._inventory_lot_availability('11111111-0000-4000-8000-000000000101', 'st-hall')), 60,
  '[30.3][AC-2] an expired lot does not count as sellable');

-- AC-3: the daily job logs each item and level once.
set local role service_role;
insert into t values ('run1', to_jsonb(public.raise_stock_alerts()));
insert into t values ('run2', to_jsonb(public.raise_stock_alerts()));
reset role;
select is((select (v #>> '{}')::int from t where k = 'run1'), (select count(*)::int from snap), '[30.3][AC-3] the first run logs every alert');
select is((select (v #>> '{}')::int from t where k = 'run2'), 0, '[30.3][AC-3] a rerun notifies nothing again');
update public.inventory_lots set qty = 0 where id = 'lot-ec-sp-003-s';
select is(public.raise_stock_alerts(), 1, '[30.3][AC-3] a new level for the same product is logged once more');

-- With nothing low or expiring, the list is empty (the page then shows a normal state).
delete from public.stock_reservations;
update public.inventory_lots set expires_on = current_date + 100;
update public.inventory_lots set qty = 100 where location_id = 'st-hall';
select is((select count(*)::int from public._stock_alerts(now()) a
  where a.product_id in (select product_id from public.inventory_lots where location_id = 'st-hall')), 0,
  '[30.3][AC-3] no alerts when every product is stocked and no lot is near expiry');

-- Permissions.
set local request.jwt.claim.sub = '';
set local role anon;
select throws_ok($$ select * from public.stock_alert_snapshot() $$, '42501', null, '[30.3][AC-1] guests cannot see stock alerts');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.set_safety_stock('ec-sp-003', 5) $$, '42501', null, '[30.3][AC-1] store staff cannot change the safety stock');
select throws_ok($$ select public.raise_stock_alerts() $$, '42501', null, '[30.3][AC-3] only the daily job can log alerts');
reset role;

select * from finish();
rollback;
