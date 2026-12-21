-- 21.3 (#87) / 21.8: reviews by members who picked up the order; staff hide and reply.
begin;
select plan(17);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, anon, service_role;

-- 小美 orders 魚翅羹 twice; the first is confirmed and picked up, the second stays pending.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false));
insert into t values ('pending', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false));
reset role;
insert into t select 'oid', to_jsonb((v ->> 'order_id')::uuid) from t where k = 'o';
insert into t select 'pid', to_jsonb((v ->> 'order_id')::uuid) from t where k = 'pending';
insert into t select 'soup', to_jsonb(id) from public.products where slug = 'ec-sp-003';
insert into t select 'other', to_jsonb(id) from public.products where slug = 'ec-sp-002';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment((select (v #>> '{}')::uuid from t where k = 'oid'), 1280);
select public.redeem_pickup((select pickup_token from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), 'st-hall');
reset role;

-- The member reviews, then edits.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 5, '  湯頭很濃，跟喜宴上一樣  ') ->> 'created',
  'true', '[21.3][AC-1] a member who picked up the order can review its dish');
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 4, '改成四顆星') ->> 'created',
  'false', '[21.3][AC-3] sending again edits the same review');
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'pid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 5, '') ->> 'code',
  'NOT_PICKED_UP', '[21.3][AC-2] an order not yet picked up cannot be reviewed');
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'other'), 5, '') ->> 'code',
  'NOT_IN_ORDER', '[21.3][AC-2] a product not on the order cannot be reviewed');
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 6, '') ->> 'code',
  'INVALID', '[21.3][AC-3] the rating must be 1 to 5 stars');
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 3, repeat('好', 301)) ->> 'code',
  'TOO_LONG', '[21.3][AC-3] text over 300 characters is refused');
select throws_ok($$ insert into public.product_reviews (order_id, product_id, member_id, rating) values (gen_random_uuid(), gen_random_uuid(), auth.uid(), 5) $$,
  '42501', null, '[21.3][AC-2] reviews cannot be written around submit_review');
reset role;

select is((select array[rating::text, body, author_label] from public.product_reviews where order_id = (select (v #>> '{}')::uuid from t where k = 'oid')),
  array['4', '改成四顆星', '陳**'], '[21.3][AC-3] one review per order and product, trimmed, with a masked name');
select is((select count(*)::int from public.product_reviews), 1, '[21.3][AC-3] refused attempts store nothing');

-- Another customer (no orders) cannot review 小美's order and cannot tell it exists.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-0000000000ff';
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 1, '亂寫') ->> 'code',
  'NOT_FOUND', '[21.3][AC-2] someone who did not buy cannot review');
select is((select count(*)::int from public.product_reviews), 1, '[21.3][AC-1] other members read visible reviews');
select throws_ok(format($$ select public.moderate_review(%L, true) $$, (select id from public.product_reviews limit 1)),
  '42501', null, '[21.3][AC-3] customers cannot hide reviews');
reset role;

-- Staff hide it and reply.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.moderate_review((select id from public.product_reviews limit 1), true, '含不當字詞', '謝謝你的回饋') ->> 'ok',
  'true', '[21.3][AC-3] staff hide a review and reply');
reset role;

set local role anon;
set local request.jwt.claim.sub = '';
select is((select count(*)::int from public.product_reviews), 0, '[21.3][AC-3] a hidden review is not shown to shoppers');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select is_hidden from public.product_reviews limit 1), true, '[21.3][AC-3] the author still sees their hidden review');
select is(public.submit_review((select (v #>> '{}')::uuid from t where k = 'oid'), (select (v #>> '{}')::uuid from t where k = 'soup'), 5, '再編輯') ->> 'ok',
  'true', '[21.3][AC-3] the author can still edit');
reset role;
select is((select is_hidden from public.product_reviews limit 1), true, '[21.3][AC-3] editing never un-hides a review staff hid');

select * from finish();
rollback;
