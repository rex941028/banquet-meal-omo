-- 31.2 AC-3 (#171): one checkout, sent more than once, places one order.
begin;
select plan(15);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;
create function pg_temp.oid(p_key text) returns uuid language sql as $$ select (v ->> 'order_id')::uuid from t where k = p_key $$;

-- A dish of its own (3 portions) and 100 points for 小美, so the seed data does not matter.
insert into public.products (id, slug, name, price, status, is_active)
  values ('99999999-0000-4000-8000-000000000171', 'once-dish', 'Once dish', 100, 'ready', true);
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
  values ('once-lot', '99999999-0000-4000-8000-000000000171', 'st-hall', 'ONCE-1', current_date + 30, 3);
select public._add_points('22222222-0000-4000-8000-000000000001', 100, 'Once fixture', null);
create temp table before on commit drop as select points from public.members where id = '22222222-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('first', public.place_order_once('checkout-171-a', '[{"slug":"once-dish","qty":1}]', true));
insert into t values ('again', public.place_order_once('checkout-171-a', '[{"slug":"once-dish","qty":1}]', true));
reset role;

select is((select v ->> 'ok' from t where k = 'first'), 'true', '[31.2][AC-3] the first request places the order');
select is((select v from t where k = 'again'), jsonb_build_object('ok', true, 'order_id', pg_temp.oid('first'), 'already', true),
  '[31.2][AC-3] the same request again answers with the same order');
select is((select count(*)::int from public.order_items where product_id = '99999999-0000-4000-8000-000000000171'), 1,
  '[31.2][AC-3] there is one order');
select is((select sum(qty)::int from public.stock_reservations where lot_id = 'once-lot'), 1, '[31.2][AC-3] stock is held once');
select is((select points_used from public.orders where id = pg_temp.oid('first')), 20, '[31.2][AC-3] the order used 20 points');
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), (select points - 20 from before),
  '[31.2][AC-3] points are spent once');

-- A resend can arrive after the browser already emptied its cart.
set local role authenticated;
insert into t values ('emptied', public.place_order_once('checkout-171-a', '[]', true));
-- Not enough stock, so nothing was placed; the customer lowers the quantity on the same page and sends again.
insert into t values ('short', public.place_order_once('checkout-171-b', '[{"slug":"once-dish","qty":3}]', false));
insert into t values ('fixed', public.place_order_once('checkout-171-b', '[{"slug":"once-dish","qty":1}]', false));
reset role;
select is((select v ->> 'order_id' from t where k = 'emptied'), pg_temp.oid('first')::text, '[31.2][AC-3] a late resend still finds the order');
select is((select v ->> 'code' from t where k = 'short'), 'OUT_OF_STOCK', '[31.2][AC-3] a failed request places nothing');
select is((select v ->> 'ok' from t where k = 'fixed'), 'true', '[31.2][AC-3] and can be corrected and sent again');
select isnt(pg_temp.oid('fixed'), pg_temp.oid('first'), '[31.2][AC-3] a new checkout for the same dish is a new order');

-- The key only counts within one member, so nobody is handed someone else's order.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('other', public.place_order_once('checkout-171-a', '[{"slug":"once-dish","qty":1}]', false));
reset role;
select is((select v ->> 'ok' from t where k = 'other'), 'true', '[31.2][AC-3] another member may use the same key');
select is((select member_id from public.orders where id = pg_temp.oid('other')), '22222222-0000-4000-8000-000000000002'::uuid,
  '[31.2][AC-3] and gets an order of their own');

set local role authenticated;
select throws_ok($$ select public.place_order_once(null, '[{"slug":"once-dish","qty":1}]', false) $$, '22023', null,
  '[31.2][AC-3] a request without a key is refused');
select throws_ok($$ select public.place_order_once('short', '[{"slug":"once-dish","qty":1}]', false) $$, '22023', null,
  '[31.2][AC-3] a key that is too short is refused');
reset role;
set local role anon;
set local request.jwt.claim.sub = '';
select throws_ok($$ select public.place_order_once('checkout-171-c', '[{"slug":"once-dish","qty":1}]', false) $$, '42501', null,
  '[1.2][AC-3] anon cannot place an order');
reset role;

select * from finish();
rollback;
