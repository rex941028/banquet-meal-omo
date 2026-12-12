-- US-8.1 / US-8.2 / domain rule 8: who can read and write what.
begin;
select plan(20);

-- 小美 places an order so there is something to protect.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select lives_ok(
  $$ select public.place_order('[{"slug":"fo-tiao-qiang","qty":1}]', 'delivery', null, false, 'card',
     '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}') $$,
  'a member can place an order');

-- Anonymous visitors
reset role;
set local role anon;
set local request.jwt.claim.sub = '';
select is((select count(*)::int from public.products), 4, 'anon sees only the 4 active products');
select is((select count(*)::int from public.orders), 0, 'anon cannot read orders');
select is((select count(*)::int from public.members), 0, 'anon cannot read members');
select is((select count(*)::int from public.inventory_lots), 0, 'anon cannot read lot details');
select throws_ok(
  $$ select public.place_order('[{"slug":"fo-tiao-qiang","qty":1}]', 'pickup', null, false, 'card', null) $$,
  '42501', null, 'anon cannot call place_order');
select throws_ok(
  $$ select public._fulfill_paid_order('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call internal _fulfill_paid_order');
select throws_ok(
  $$ select public._deduct_order_reservations('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call internal _deduct_order_reservations');
select throws_ok(
  $$ select public.create_inventory_lot('11111111-0000-4000-8000-000000000001', 'wh-main', 'ANON-01', current_date + 30, 5) $$,
  '42501', null, 'anon cannot call create_inventory_lot');
select throws_ok(
  $$ select public.cancel_order('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call cancel_order');
select throws_ok(
  $$ select public.refund_order('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call refund_order');

-- Another member (the store clerk acting as a shopper) cannot see 小美's order or profile
reset role;
create temp table rls_ids (order_id uuid) on commit drop;
insert into rls_ids select id from public.orders where member_id = '22222222-0000-4000-8000-000000000001' limit 1;
grant select on rls_ids to authenticated;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.orders where member_id = '22222222-0000-4000-8000-000000000001'
           and fulfillment = 'delivery'), 0, 'staff cannot read a delivery order of another member');
select is((select count(*)::int from public.members where id = '22222222-0000-4000-8000-000000000001'), 0,
          'staff cannot read another member''s phone');
select throws_ok(
  format('select public.cancel_order(%L)', (select order_id from rls_ids limit 1)),
  '42501', null, 'another member cannot cancel someone else''s order');

-- A member cannot raise their own points or role
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok($$ update public.members set points = 99999 $$, '42501', null, 'members cannot edit points');
select throws_ok(
  $$ select public._fulfill_paid_order('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'authenticated member cannot call internal _fulfill_paid_order');
select throws_ok(
  $$ select public._deduct_order_reservations('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'authenticated member cannot call internal _deduct_order_reservations');
select throws_ok(
  $$ select public.create_inventory_lot('11111111-0000-4000-8000-000000000001', 'wh-main', 'MEM-01', current_date + 30, 5) $$,
  '42501', null, 'authenticated non-admin cannot call create_inventory_lot');
select throws_ok(
  $$ select public.refund_order('00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'authenticated non-admin cannot call refund_order');
update public.inventory_lots set qty = 999;
reset role;
select is((select qty from public.inventory_lots where id = 'lot-1'), 10, 'members cannot edit stock');

select * from finish();
rollback;
