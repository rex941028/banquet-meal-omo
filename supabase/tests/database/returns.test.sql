-- 31.4 (#36): returns sorted by storage type, immutable records, no double handling.
begin;
select plan(24);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

-- 紅蟳米糕 plays an ambient gift box and 黑蒜雞湯 a small item for this test.
update public.products set storage_type = 'ambient' where slug = 'hong-xun-mi-gao';
update public.products set storage_type = 'goods' where slug = 'ec-sp-002';

-- 小美 buys 2 魚翅羹 (frozen), 1 紅蟳米糕, 2 黑蒜雞湯 = 4,800 and uses her 120 points.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o', public.place_order(
  '[{"slug":"ec-sp-003","qty":2},{"slug":"hong-xun-mi-gao","qty":1},{"slug":"ec-sp-002","qty":2}]', true));
reset role;
insert into t select 'oid', to_jsonb((v ->> 'order_id')::uuid) from t where k = 'o';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment((select (v #>> '{}')::uuid from t where k = 'oid'), 4680);
select public.redeem_pickup((select pickup_token from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), 'st-hall');
reset role;
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 46,
  'setup: 120 points spent, 46 earned on NT$4,680');

-- Customers cannot register returns.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok(format($$ select public.register_return(%L, '[]', 'x', 'customer-key-1') $$,
  (select v #>> '{}' from t where k = 'oid')), '42501', null, '[31.4][AC-1] only store staff can register a return');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"quarantine"}]', '  ', 'key-reason-0001') ->> 'code',
  'REASON_REQUIRED', '[31.4][AC-1] a return needs a reason');
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"restock"}]', '顧客退貨', 'key-frozen-0001') ->> 'code',
  'DISPOSITION_NOT_ALLOWED', '[31.4][AC-2] frozen items can never be restocked');
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"hong-xun-mi-gao","qty":1,"condition":"opened","disposition":"restock"}]', '顧客退貨', 'key-opened-0001') ->> 'code',
  'DISPOSITION_NOT_ALLOWED', '[31.4][AC-2] an opened gift box cannot be restocked');
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-002","qty":1,"condition":"damaged","disposition":"restock"}]', '顧客退貨', 'key-damage-0001') ->> 'code',
  'DISPOSITION_NOT_ALLOWED', '[31.4][AC-2] a damaged item cannot be restocked');
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":3,"disposition":"quarantine"}]', '顧客退貨', 'key-toomany-001') ->> 'code',
  'QTY_EXCEEDED', '[31.4][AC-2] cannot return more than was bought');
reset role;
select is((select count(*)::int from public.order_returns), 0, '[31.4][AC-2] refused requests leave no record');

-- A valid return: 1 魚翅羹 to the pool, the unopened gift box back to stock, 1 damaged 黑蒜雞湯 to the pool.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('r1', public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"quarantine"},
    {"slug":"hong-xun-mi-gao","qty":1,"condition":"unopened","disposition":"restock"},
    {"slug":"ec-sp-002","qty":1,"condition":"damaged","disposition":"quarantine"}]',
  '顧客反映口味不合', 'key-return-0001'));
reset role;
select is((select v ->> 'ok' from t where k = 'r1'), 'true', '[31.4][AC-1] staff register the return');
select is((select qty from public.inventory_lots where id = 'lot-ec-sp-003-s'), 28, '[31.4][AC-1] the frozen item does not go back to stock');
select is((select qty from public.inventory_lots where id = 'lot-5'), 3, '[31.4][AC-1] the unopened gift box goes back to its lot');
select is((select count(*)::int from public.stock_disposals where source = 'return' and actor_id = '22222222-0000-4000-8000-000000000002'
  and reason = '顧客反映口味不合'), 2, '[31.4][AC-1] quarantined items land in the disposal pool with handler and reason');
select is((select handled_by::text from public.order_returns where request_key = 'key-return-0001'),
  '22222222-0000-4000-8000-000000000002', '[31.4][AC-1] the return records who handled it');
-- Returned value 2,840 of 4,800: floor(120 × 2840 / 4800) = 71 back, floor(46 × 2840 / 4800) = 27 taken back.
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 90,
  '[31.4][AC-1] points used on the returned items come back and points earned on them are taken back');

-- The same submission again changes nothing.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"hong-xun-mi-gao","qty":1,"condition":"unopened","disposition":"restock"}]',
  '顧客反映口味不合', 'key-return-0001') ->> 'already', 'true', '[31.4][AC-3] a repeated submission is reported, not processed');
reset role;
select is((select qty from public.inventory_lots where id = 'lot-5'), 3, '[31.4][AC-3] a repeated submission does not restock twice');
select is((select count(*)::int from public.order_returns), 1, '[31.4][AC-3] a repeated submission adds no record');
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 90,
  '[31.4][AC-3] a repeated submission does not move points again');
select throws_ok($$ update public.order_returns set reason = 'changed' $$, 'P0001', null,
  '[31.4][AC-3] a finished return cannot be edited');
select throws_ok($$ delete from public.stock_disposals $$, 'P0001', null,
  '[31.4][AC-3] disposal records cannot be deleted');

-- Returning the rest completes the order and settles points exactly.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"quarantine"},{"slug":"ec-sp-002","qty":1,"condition":"intact","disposition":"restock"}]',
  '顧客全部退貨', 'key-return-0002');
select is(public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"quarantine"}]', '再退一次', 'key-return-0003') ->> 'code',
  'NOT_RETURNABLE', '[31.4][AC-2] a fully returned order cannot be returned again');
reset role;
select is((select status from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), 'returned',
  '[31.4][AC-1] the order is marked returned once everything came back');
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 120,
  '[31.4][AC-1] after a full return the member has exactly the points they started with');

-- Customers cannot read return records.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select count(*)::int from public.order_returns), 0, '[31.4][AC-1] customers cannot read return records');
reset role;

select * from finish();
rollback;
