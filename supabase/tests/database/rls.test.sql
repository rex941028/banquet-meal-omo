-- US-8.1 / US-8.2 / domain rule 8: who can read and write what.
begin;
select plan(39);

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
select is((select count(*)::int from public.products), 9, 'anon sees only the 9 active products');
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
select throws_ok(
  $$ select public.lookup_member_for_pos('0912345678') $$,
  '42501', null, 'anon cannot call lookup_member_for_pos');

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
select is(public.lookup_member_for_pos('0912345678') ->> 'found', 'true',
  'staff can look up minimal member info for POS');
select is((public.lookup_member_for_pos('0912345678') ->> 'points')::int, 120,
  'staff sees member points via lookup_member_for_pos');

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
select throws_ok(
  $$ select public.lookup_member_for_pos('0912345678') $$,
  '42501', null, 'customer cannot call lookup_member_for_pos');
update public.inventory_lots set qty = 999;
reset role;
select is((select qty from public.inventory_lots where id = 'lot-1'), 10, 'members cannot edit stock');

-- Member self-profile display_name update and notification read_at RLS
insert into public.notifications (id, member_id, kind)
values ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'order_paid');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
update public.members set display_name = '陳小美（更新）' where id = '22222222-0000-4000-8000-000000000001';
select is((select display_name from public.members where id = '22222222-0000-4000-8000-000000000001'),
  '陳小美（更新）', 'member can update own display_name');

-- Another member cannot mark 小美's notification as read
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
update public.notifications set read_at = now() where id = '33333333-0000-4000-8000-000000000001';
reset role;
select is((select read_at is null from public.notifications where id = '33333333-0000-4000-8000-000000000001'),
  true, 'another member cannot mark someone else''s notification as read');

-- Owner can mark own notification as read
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
update public.notifications set read_at = now() where id = '33333333-0000-4000-8000-000000000001';
select is((select read_at is not null from public.notifications where id = '33333333-0000-4000-8000-000000000001'),
  true, 'member can mark own notification as read');

-- Guest reviews RLS: public read, direct write blocked, RPC requires owner.
reset role;
set local role anon;
select ok((select count(*)::int >= 8 from public.product_reviews), 'anon can read public guest reviews');
select throws_ok(
  $$ insert into public.product_reviews (product_id, order_id, member_id, author_name, rating, comment)
     values ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000007',
             '22222222-0000-4000-8000-000000000001', '匿名', 5, '偷寫') $$,
  '42501', null, 'anon cannot insert directly into product_reviews');
select throws_ok(
  $$ select public.submit_product_review('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000002', 5, '測試評論') $$,
  '42501', null, 'anon cannot call submit_product_review');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok(
  $$ select public.submit_product_review('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000002', 5, '冒充評價') $$,
  '42501', null, 'another member cannot review someone else''s order');

-- Vouchers RLS & transfer confirmation permissions: customer cannot confirm transfer or read others' vouchers.
reset role;
set local role anon;
select is((select count(*)::int from public.vouchers), 0, 'anon cannot read vouchers');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok(
  $$ select public.confirm_bank_transfer('33333333-0000-4000-8000-000000000007', '自已確認') $$,
  '42501', null, 'customer cannot call confirm_bank_transfer');
select throws_ok(
  $$ select public.staff_cancel_transfer_order('33333333-0000-4000-8000-000000000007', '自己取消') $$,
  '42501', null, 'customer cannot call staff_cancel_transfer_order');
select throws_ok(
  $$ select public.list_pending_transfers() $$,
  '42501', null, 'customer cannot call list_pending_transfers');

-- Staff can read pending delivery & pickup bank_transfer orders + customer_name via list_pending_transfers().
reset role;
insert into public.orders (id, number, member_id, channel, fulfillment, status, payment_method, subtotal, shipping_fee, discount, points_used, total, shipping_address, expires_at)
values (
  '33333333-0000-4000-8000-000000000099',
  'BM-TEST-TR-01',
  '22222222-0000-4000-8000-000000000001',
  'online',
  'delivery',
  'pending_payment',
  'bank_transfer',
  520, 180, 0, 0, 700,
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'::jsonb,
  now() + interval '24 hours'
);

set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(
  (select elem ->> 'customer_name'
   from jsonb_array_elements(public.list_pending_transfers()) as elem
   where (elem -> 'order' ->> 'id') = '33333333-0000-4000-8000-000000000099'),
  '陳小美（更新）',
  'staff sees delivery bank_transfer order and customer_name via list_pending_transfers'
);

-- Phase 2B: public packaging QR trace (get_lot_trace) & pickup_slots RLS.
reset role;
set local role anon;
select is(
  public.get_lot_trace('FTQ-A01') -> 'product' ->> 'slug',
  'fo-tiao-qiang',
  'anon can look up packaging provenance via get_lot_trace'
);
select is(
  (public.get_lot_trace('FTQ-A01') ? 'qty'),
  false,
  'get_lot_trace never exposes internal lot qty'
);
update public.pickup_slots set reserved = 0 where id = 'slot-today-eve';
reset role;
select is(
  (select reserved from public.pickup_slots where id = 'slot-today-eve'),
  4,
  'anon cannot mutate pickup_slots reserved count'
);

select * from finish();
rollback;
