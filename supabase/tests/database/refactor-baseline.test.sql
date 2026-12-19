-- Batch allocation and payment atomicity for pickup orders paid by transfer.
begin;
select plan(11);

create temp table results (kind text primary key, outcome jsonb) on commit drop;
grant all on results to authenticated, service_role;

-- An earlier batch with 3 portions sits in front of lot-ec-sp-004-s (20 portions).
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
select 'refactor-earlier', product_id, location_id, 'REFACTOR-EARLIER', expires_on - 1, 3
from public.inventory_lots where id = 'lot-ec-sp-004-s';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into results values ('first', public.place_order('[{"slug":"ec-sp-004","qty":2}]', false));
select is((select outcome ->> 'ok' from results where kind = 'first'), 'true', 'pickup reserves stock');
insert into results values ('second', public.place_order('[{"slug":"ec-sp-004","qty":2}]', false));
select is(
  (select available from public.product_availability()
   where product_id = '11111111-0000-4000-8000-000000000104' and location_id = 'st-hall'),
  19, 'availability subtracts both holds');

reset role;
select is((select sum(qty)::int from public.stock_reservations
  where order_id = (select (outcome ->> 'order_id')::uuid from results where kind = 'first') and lot_id = 'refactor-earlier'),
  2, 'the first order reserved the earliest batch');
select is((select string_agg(lot_id || ':' || qty, ',' order by lot_id) from public.stock_reservations
  where order_id = (select (outcome ->> 'order_id')::uuid from results where kind = 'second')),
  'lot-ec-sp-004-s:1,refactor-earlier:1', 'the second order took the rest of the earliest batch, then the next one');

create function pg_temp.reject_refactor_notice() returns trigger language plpgsql as $$
begin
  raise exception 'test notification failure' using errcode = 'P0001';
end;
$$;
create trigger reject_refactor_notice before insert on public.notifications
for each row execute function pg_temp.reject_refactor_notice();

insert into results
select 'payment_args', jsonb_build_object('id', id, 'total', total)
from public.orders where id = (select (outcome ->> 'order_id')::uuid from results where kind = 'first');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok(
  format('select public.confirm_payment(%L, %s)', outcome ->> 'id', outcome ->> 'total'),
  'P0001', 'test notification failure', 'a final side-effect failure aborts the confirmation')
from results where kind = 'payment_args';

reset role;
select is((select count(*)::int from public.payments
  where order_id = (select (outcome ->> 'id')::uuid from results where kind = 'payment_args')),
  0, 'failed confirmation leaves no payment row');
select is((select qty from public.inventory_lots where id = 'refactor-earlier'),
  3, 'failed confirmation rolls back the physical deduction');
select is((select qty from public.stock_reservations where lot_id = 'refactor-earlier'
  and order_id = (select (outcome ->> 'id')::uuid from results where kind = 'payment_args')),
  2, 'failed confirmation keeps the original reservation');
select is((select status from public.orders
  where id = (select (outcome ->> 'id')::uuid from results where kind = 'payment_args')),
  'pending_payment', 'failed confirmation leaves the order pending');
select is((select pickup_token from public.orders
  where id = (select (outcome ->> 'id')::uuid from results where kind = 'payment_args')),
  null::text, 'failed confirmation leaves no pickup token');
select is((select count(*)::int from public.point_ledger
  where order_id = (select (outcome ->> 'id')::uuid from results where kind = 'payment_args')),
  0, 'failed confirmation leaves no points ledger entry');

select * from finish();
rollback;
