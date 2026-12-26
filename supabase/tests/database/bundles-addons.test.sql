-- US-12.2: bundles hold their components; add-ons are priced up to a limit and need a main product.
begin;
select plan(19);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated;

-- Seed: 團圓三喜組合 ec-set-001 (1,580) = ec-sp-001 + ec-mt-001 + ec-rc-002; 雙湯暖心組 ec-set-002 (1,780) = ec-sp-002 + ec-sp-003.
-- Add-ons: ec-rc-001 迷你粽 420 -> 299 (max 2), ec-rc-003 荷香糯米飯 360 -> 249 (max 1).
select is((select available from public.product_availability() where product_id = '11111111-0000-4000-8000-000000000201' and location_id = 'st-hall'),
  (select min(free)::int from (
    select public._free_at(b.product_id, 'st-hall') as free from public.bundle_items b where b.bundle_id = '11111111-0000-4000-8000-000000000201') x),
  '[補充][US-12.2][AC-1] a bundle has as many as its scarcest component allows');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('set', public.place_order('[{"slug":"ec-set-001","qty":2}]', false));
reset role;
create temp view o as select t.k, x.* from t join public.orders x on x.id = (t.v ->> 'order_id')::uuid;
grant select on o to authenticated;

select is((select array[subtotal, total] from o where k = 'set'), array[3160, 3160], '[補充][US-12.2][AC-1] the bundle is charged at the bundle price');
select is((select (select string_agg(c ->> 'name' || '×' || (c ->> 'qty'), '、') from jsonb_array_elements(i.components) c)
  from public.order_items i join o on o.id = i.order_id where o.k = 'set'),
  '步步高升・筍乾中封肉×1、珠圓玉潤・招牌油飯×1、雪中送炭・溫補花膠雞湯×1', '[補充][US-12.2][AC-1] the order line lists what the bundle contained')
  ;
select is((select array_agg(p.slug || ':' || s.qty order by p.slug) from (
    select l.product_id, sum(r.qty)::int as qty from public.stock_reservations r join public.inventory_lots l on l.id = r.lot_id
    join o on o.id = r.order_id where o.k = 'set' group by l.product_id) s join public.products p on p.id = s.product_id),
  array['ec-mt-001:2', 'ec-rc-002:2', 'ec-sp-001:2'], '[補充][US-12.2][AC-1] ordering a bundle holds each component');

-- AC-2: one component sold out -> the bundle is sold out, and nothing is held.
update public.inventory_lots set qty = 0 where product_id = (select id from public.products where slug = 'ec-sp-002') and location_id = 'st-hall';
select is((select available from public.product_availability() where product_id = '11111111-0000-4000-8000-000000000202' and location_id = 'st-hall'), 0,
  '[補充][US-12.2][AC-2] the bundle shows sold out when a component is');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('out', public.place_order('[{"slug":"ec-set-002","qty":1},{"slug":"ec-mt-002","qty":1}]', false));
reset role;
select is((select v ->> 'code' from t where k = 'out'), 'OUT_OF_STOCK', '[補充][US-12.2][AC-2] the server refuses a sold-out bundle');
select is((select v ->> 'slug' from t where k = 'out'), 'ec-set-002', '[補充][US-12.2][AC-2] it names the bundle');
select is((select count(*)::int from public.orders), 1, '[補充][US-12.2][AC-2] the refused order holds no component');

-- AC-2: a bundle and its component together cannot take more than the store has.
update public.inventory_lots set qty = 3 where id = 'lot-ec-sp-001-s';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('mix', public.place_order('[{"slug":"ec-set-001","qty":1},{"slug":"ec-sp-001","qty":1}]', false));
reset role;
select is((select array[v ->> 'code', v ->> 'slug'] from t where k = 'mix'), array['OUT_OF_STOCK', 'ec-sp-001'],
  '[補充][US-12.2][AC-2] a bundle and the same dish bought alone are counted together');

-- Add-ons: 3 迷你粽 with a limit of 2 -> 2 at 299, 1 at 420.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('addon', public.place_order('[{"slug":"ec-mt-002","qty":1}]', false,
  '{"addons":[{"slug":"ec-rc-001","qty":3},{"slug":"ec-rc-003","qty":1}]}'));
insert into t values ('nomain', public.place_order('[{"slug":"ec-rc-003","qty":1}]', false, '{"addons":[{"slug":"ec-rc-001","qty":1}]}'));
insert into t values ('notoffer', public.place_order('[{"slug":"ec-mt-002","qty":1}]', false, '{"addons":[{"slug":"ec-mt-003","qty":1}]}'));
reset role;
select is((select array[subtotal, addon_discount, total] from o where k = 'addon'),
  array[480 + 3 * 420 + 360, 2 * (420 - 299) + (360 - 249), 480 + 3 * 420 + 360 - 2 * (420 - 299) - (360 - 249)],
  '[補充][US-12.2][AC-3] add-ons get the add-on price only up to the limit per order');
select is((select addon_qty from public.order_items i join o on o.id = i.order_id
  where o.k = 'addon' and i.product_id = (select id from public.products where slug = 'ec-rc-001')), 2,
  '[補充][US-12.2][AC-3] the order keeps how many units had the add-on price');
select is((select v ->> 'code' from t where k = 'nomain'), 'ADDON_NEEDS_MAIN', '[補充][US-12.2][AC-3] an add-on needs a main product in the cart');
select is((select v ->> 'code' from t where k = 'notoffer'), 'ADDON_INVALID', '[補充][US-12.2][AC-3] a product without an offer cannot be added on');

-- The limit is per order: 4 迷你粽 on two lines still get the add-on price twice only, and a line below 0 takes nothing off.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('split', public.place_order('[{"slug":"ec-mt-002","qty":1}]', false,
  '{"addons":[{"slug":"ec-rc-001","qty":3},{"slug":"ec-rc-003","qty":1},{"slug":"ec-rc-001","qty":-1},{"slug":"ec-rc-001","qty":1}]}'));
reset role;
select is((select array[subtotal, addon_discount, total] from o where k = 'split'),
  array[480 + 4 * 420 + 360, 2 * (420 - 299) + (360 - 249), 480 + 4 * 420 + 360 - 2 * (420 - 299) - (360 - 249)],
  '[補充][US-12.2][AC-3] the same add-on on several lines shares one limit');
select is((select array[i.qty, i.addon_qty] from public.order_items i join o on o.id = i.order_id
  where o.k = 'split' and i.product_id = (select id from public.products where slug = 'ec-rc-001')), array[4, 2],
  '[補充][US-12.2][AC-3] and the order records the units at the add-on price');

-- Admins set offers; the add-on price must be below the normal price.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.save_addon_offer('ec-mt-003', 400, 1, true) ->> 'ok', 'true', '[補充][US-12.2][AC-3] an admin offers a product as an add-on');
select is(public.save_addon_offer('ec-mt-003', 9999, 1, true) ->> 'ok', 'false', '[補充][US-12.2][AC-3] an add-on price not below the normal price is refused');
select is(public.save_addon_offer('ec-set-001', 100, 1, true) ->> 'message', '組合套餐不能設為加購品', '[補充][US-12.2][AC-3] a bundle cannot be an add-on');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.save_addon_offer('ec-mt-003', 400, 1, true) $$, '42501', null, '[補充][US-12.2][AC-3] store staff cannot set add-on offers');
reset role;

select * from finish();
rollback;
