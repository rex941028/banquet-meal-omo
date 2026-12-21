-- 6.3: automatic promotions, one per order, applied before coupons and points.
begin;
select plan(20);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, anon;

-- Seed: 滿 6,000 折 300; 火鍋任選 2 件折 150; 滿 8,000 送綠豆椪禮盒 (NT$520); an ended 滿 1,000 折 100.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('spend', public.place_order('[{"slug":"ec-sp-004","qty":2},{"slug":"ec-sp-002","qty":1}]', false));
insert into t values ('qty', public.place_order('[{"slug":"ec-hotpot-001","qty":1},{"slug":"ec-hotpot-002","qty":1}]', false));
insert into t values ('both', public.place_order('[{"slug":"ec-sp-004","qty":3}]', false));
insert into t values ('ended', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false));
reset role;

create temp view o as
  select t.k, x.* from t join public.orders x on x.id = (t.v ->> 'order_id')::uuid;

select is((select array[subtotal, promotion_discount, total] from o where k = 'spend'), array[6040, 300, 5740],
  '[6.3][AC-1] spending over the threshold takes the discount off automatically');
select is((select promotion_title from o where k = 'spend'), '滿 NT$6,000 折 NT$300', '[6.3][AC-1] the order keeps the promotion it got');
select is((select array[subtotal, promotion_discount, total] from o where k = 'qty'), array[1860, 150, 1710],
  '[6.3][AC-1] buying enough items of the category takes the discount off');
select is((select promotion_title from o where k = 'both'), '滿 NT$8,000 送綠豆椪禮盒',
  '[6.3][AC-2] of several promotions only the one worth most applies (a NT$520 gift over NT$300 off)');
select is((select array[promotion_discount, total] from o where k = 'both'), array[0, 8040], '[6.3][AC-2] a gift does not change the amount');
select is((select g.name || ' × ' || g.qty from public.order_gifts g join o on o.id = g.order_id where o.k = 'both'),
  '豆沙團圓・綠豆椪禮盒（8入） × 1', '[6.3][AC-1] the gift is listed with the order');
select is((select sum(r.qty)::int from public.stock_reservations r join o on o.id = r.order_id
  join public.inventory_lots l on l.id = r.lot_id join public.products p on p.id = l.product_id
  where o.k = 'both' and p.slug = 'ec-bakery-003'), 1, '[6.3][AC-1] the gift is held from stock with the order');
select is((select array[promotion_id::text, promotion_discount::text] from o where k = 'ended'), array[null, '0'],
  '[6.3][AC-2] an ended promotion is not applied');

-- AC-3: the gift runs out -> no gift, the next best promotion applies.
update public.inventory_lots set qty = 0 where product_id = (select id from public.products where slug = 'ec-bakery-003');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('short', public.place_order('[{"slug":"ec-sp-004","qty":3}]', false));
reset role;
select is((select array[promotion_title, promotion_discount::text, total::text] from o where k = 'short'),
  array['滿 NT$6,000 折 NT$300', '300', '7740'], '[6.3][AC-3] without the gift in stock the order falls back to the discount');
select is((select count(*)::int from public.order_gifts g join o on o.id = g.order_id where o.k = 'short'), 0,
  '[6.3][AC-3] no gift is promised when it is out of stock');

-- AC-3: a discount larger than the cart: the total stops at 0 and points are worked out on what is left.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into t values ('save', public.save_promotion(jsonb_build_object('title', '湯品滿 100 折 5000', 'kind', 'spend_off', 'threshold', 100,
  'value', 5000, 'category', '湯品', 'ends_at', (now() + interval '1 day')::text)));
insert into t values ('bad', public.save_promotion(jsonb_build_object('title', 'x', 'kind', 'spend_off', 'threshold', 0, 'value', 10,
  'ends_at', (now() + interval '1 day')::text)));
insert into t values ('nogift', public.save_promotion(jsonb_build_object('title', 'x', 'kind', 'spend_gift', 'threshold', 100,
  'gift_slug', 'nope', 'ends_at', (now() + interval '1 day')::text)));
reset role;
select is((select v ->> 'ok' from t where k = 'save'), 'true', '[6.3][AC-1] an admin creates a promotion');
select is((select v ->> 'ok' from t where k = 'bad'), 'false', '[6.3][AC-1] a threshold of 0 is refused');
select is((select v ->> 'message' from t where k = 'nogift'), '請選擇上架中的贈品', '[6.3][AC-1] a gift promotion needs a product on sale');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('zero', public.place_order('[{"slug":"ec-sp-002","qty":1}]', true));
reset role;
select is((select array[subtotal, promotion_discount, points_used, total] from o where k = 'zero'), array[680, 680, 0, 0],
  '[6.3][AC-3] the total never goes below 0 and no points are spent on a free order');

-- Pausing it takes it out of the next order.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.save_promotion(jsonb_build_object('id', (select v ->> 'id' from t where k = 'save'), 'is_active', false)) ->> 'ok', 'true',
  '[6.3][AC-2] an admin pauses a promotion');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('paused', public.place_order('[{"slug":"ec-sp-002","qty":1}]', false));
reset role;
select is((select total from o where k = 'paused'), 680, '[6.3][AC-2] a paused promotion is not applied');

-- Cancelling gives the gift back to stock.
update public.inventory_lots set qty = 6 where product_id = (select id from public.products where slug = 'ec-bakery-003');
insert into t select 'both_id', to_jsonb(id) from o where k = 'both';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select public.cancel_order((select (v #>> '{}')::uuid from t where k = 'both_id'));
reset role;
select is((select count(*)::int from public.stock_reservations r join o on o.id = r.order_id where o.k = 'both'), 0,
  '[6.3][AC-3] cancelling the order releases the gift too');

-- Who sees and changes promotions.
set local request.jwt.claim.sub = '';
set local role anon;
select is((select count(*)::int from public.promotions), 3, '[6.3][AC-1] shoppers see only running promotions');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.save_promotion('{"title":"x","kind":"spend_off","threshold":1,"value":1,"ends_at":"2099-01-01"}') $$,
  '42501', null, '[6.3][AC-1] store staff cannot create promotions');
reset role;
select ok(not exists (select 1 from public.orders where total <> subtotal - promotion_discount - discount - points_used),
  '[6.3][AC-1] every total is the subtotal less promotion, coupon and points');

select * from finish();
rollback;
