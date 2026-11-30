begin;
select plan(14);

create temp table results (kind text primary key, outcome jsonb) on commit drop;
grant all on results to authenticated, service_role;

-- The earlier batch has 3 portions. Keep 2 reserved for pickup and make POS
-- consume the remaining 1 there before taking 1 from the later batch.
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
select 'refactor-earlier', product_id, location_id, 'REFACTOR-EARLIER', expires_on - 1, 3
from public.inventory_lots where id = 'lot-3';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into results values ('pickup', public.place_order(
  '[{"slug":"fo-tiao-qiang","qty":2}]', 'pickup', null, false, 'card', null));
select is((select outcome ->> 'ok' from results where kind = 'pickup'), 'true', 'pickup reserves stock');
select is(
  (select available from public.product_availability()
   where product_id = '11111111-0000-4000-8000-000000000001' and location_id = 'st-hall'),
  5, 'availability subtracts the pickup hold');

set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into results values ('pos', public.pos_sale('[{"slug":"fo-tiao-qiang","qty":2}]', 'st-hall', null));
select is((select outcome ->> 'ok' from results where kind = 'pos'), 'true', 'POS can sell unreserved stock');
select is(
  (select available from public.product_availability()
   where product_id = '11111111-0000-4000-8000-000000000001' and location_id = 'st-hall'),
  3, 'availability reflects both the hold and the physical sale');

reset role;
select is((select qty from public.stock_reservations where lot_id = 'refactor-earlier'),
  2, 'pickup reserved the earliest batch first');
select is((select qty from public.inventory_lots where id = 'refactor-earlier'),
  2, 'POS did not consume the earlier batch below its reserved quantity');
select is((select qty from public.inventory_lots where id = 'lot-3'),
  3, 'POS took the rest from the next batch');

create function pg_temp.reject_refactor_notice() returns trigger language plpgsql as $$
begin
  raise exception 'test notification failure' using errcode = 'P0001';
end;
$$;
create trigger reject_refactor_notice before insert on public.notifications
for each row execute function pg_temp.reject_refactor_notice();

insert into results
select 'payment_args', jsonb_build_object('number', number, 'total', total)
from public.orders where id = (select (outcome ->> 'order_id')::uuid from results where kind = 'pickup');

set local role service_role;
select throws_ok(
  format('select public.commit_payment(%L, %s, %L)',
    outcome ->> 'number', outcome ->> 'total', '{}'),
  'P0001', 'test notification failure', 'a final side-effect failure aborts payment')
from results where kind = 'payment_args';

reset role;
select is((select count(*)::int from public.payments
  where merchant_trade_no = (select outcome ->> 'number' from results where kind = 'payment_args')),
  0, 'failed payment leaves no payment row');
select is((select qty from public.inventory_lots where id = 'refactor-earlier'),
  2, 'failed payment rolls back the physical deduction');
select is((select qty from public.stock_reservations where lot_id = 'refactor-earlier'),
  2, 'failed payment keeps the original reservation');
select is((select status from public.orders
  where id = (select (outcome ->> 'order_id')::uuid from results where kind = 'pickup')),
  'pending_payment', 'failed payment leaves the order pending');
select is((select pickup_token from public.orders
  where id = (select (outcome ->> 'order_id')::uuid from results where kind = 'pickup')),
  null::text, 'failed payment leaves no pickup token');
select is((select count(*)::int from public.point_ledger
  where order_id = (select (outcome ->> 'order_id')::uuid from results where kind = 'pickup')),
  0, 'failed payment leaves no points ledger entry');

select * from finish();
rollback;
