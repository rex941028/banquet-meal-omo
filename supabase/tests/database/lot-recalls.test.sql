-- US-13.2 (#96): admins recall a lot number once; members who picked it up hear about it once.
begin;
select plan(14);

-- 陳小美 picked up two orders of 紅蟳米糕 from lot HXM-S01, 王姐 one; a third order is paid but not picked up.
insert into public.orders (id, number, member_id, status, payment_method, subtotal, total, pickup_location_id, picked_up_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'T-RECALL-1', '22222222-0000-4000-8000-000000000001', 'picked_up', 'transfer', 100, 100, 'st-hall', now()),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'T-RECALL-2', '22222222-0000-4000-8000-000000000001', 'picked_up', 'transfer', 100, 100, 'st-hall', now()),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'T-RECALL-3', '22222222-0000-4000-8000-000000000002', 'returned', 'transfer', 100, 100, 'st-hall', now()),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'T-RECALL-4', '22222222-0000-4000-8000-000000000002', 'ready_for_pickup', 'transfer', 100, 100, 'st-hall', null);
insert into public.order_lot_allocations (order_id, product_id, lot_id, qty) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002', 'lot-5', 1),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', 'lot-5', 1),
  ('aaaaaaaa-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000002', 'lot-5', 2);
insert into public.stock_reservations (order_id, lot_id, qty) values ('aaaaaaaa-0000-4000-8000-000000000004', 'lot-5', 1);
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
  values ('lot-test-s02', '11111111-0000-4000-8000-000000000002', 'st-hall', 'HXM-S02', current_date + 90, 4);

-- Staff and customers cannot look up or recall.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.lot_recall_preview('HXM-S01') $$, '42501', null, '[US-13.2][AC-3] staff cannot look up a recall');
select throws_ok($$ select public.recall_lot('HXM-S01', '測試原因') $$, '42501', null, '[US-13.2][AC-3] staff cannot recall a lot');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(jsonb_array_length(public.lot_recall_preview(' hxm-s01 ') -> 'orders'), 3, '[US-13.2][AC-1] the lookup lists every picked-up or returned order of the lot');
select is((select o ->> 'masked_phone' from jsonb_array_elements(public.lot_recall_preview('HXM-S01') -> 'orders') o where o ->> 'order_number' = 'T-RECALL-3'),
  '0922-***-111', '[US-13.2][AC-1] phone numbers are masked');
select is(public.lot_recall_preview('NO-SUCH-LOT'), null, '[US-13.2][AC-2] an unknown lot finds nothing');
select is(public.recall_lot('NO-SUCH-LOT', '測試原因') ->> 'code', 'NOT_FOUND', '[US-13.2][AC-2] an unknown lot cannot be recalled');
select is(public.recall_lot('HXM-A01', '測試原因') ->> 'code', 'NO_ORDERS', '[US-13.2][AC-2] a lot nobody picked up is not recalled');
select is((select count(*)::int from public.lot_recalls), 0, '[US-13.2][AC-2] no recall record is created');

select is(public.recall_lot('HXM-S01', '供應商通知原料可能受污染') -> 'recall' ->> 'members_notified', '2', '[US-13.2][AC-1] the recall notifies each member once');
reset role;

select is((select count(*)::int from public.notifications where kind = 'lot_recall' and member_id = '22222222-0000-4000-8000-000000000001'), 1,
  '[US-13.2][AC-3] a member with two orders of the lot gets one notice');
select is((select lot_id from public.stock_reservations where order_id = 'aaaaaaaa-0000-4000-8000-000000000004'), 'lot-test-s02',
  '[US-13.2][AC-1] the open order now ships from another lot');
select is((select coalesce(sum(free), 0)::int from public._inventory_lot_availability('11111111-0000-4000-8000-000000000002', 'st-hall') where lot_id = 'lot-5'), 0,
  '[US-13.2][AC-1] the recalled lot is no longer sellable');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.recall_lot('hxm-s01', '再按一次') ->> 'already', 'true', '[US-13.2][AC-3] a second recall returns the first one');
reset role;
select is((select count(*)::int from public.notifications where kind = 'lot_recall'), 2, '[US-13.2][AC-3] no duplicate notices');

select * from finish();
rollback;
