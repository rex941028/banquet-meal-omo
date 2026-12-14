-- US-4.1, US-3.5, US-3.6, US-5.2, US-6.2, US-6.3, US-7.1, US-7.2: stock, payments and points.
begin;
select plan(86);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';

-- 東坡肉 has 1 portion in the warehouse. The first order reserves it; the second is refused.
insert into t values ('o1', public.place_order('[{"slug":"dong-po-rou","qty":1}]', 'delivery', 'ajie-xiaowen', false, 'card',
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'));
select is((select v ->> 'ok' from t where k = 'o1'), 'true', 'first order for the last portion succeeds');
select ok(
  (select right(number, 4)::int > 10 from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')),
  'new order number sequence starts past seeded historical orders');
insert into t values ('o2', public.place_order('[{"slug":"dong-po-rou","qty":1}]', 'delivery', null, false, 'card',
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'));
select is((select v ->> 'code' from t where k = 'o2'), 'OUT_OF_STOCK', 'second order is refused: no overselling');
select is((select (v ->> 'remaining')::int from t where k = 'o2'), 0, 'refusal reports the remaining quantity');

-- QR order: event discount applied, channel recorded, server-computed total.
select is((select channel from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')), 'qr',
  'order from the banquet QR records channel qr');
select is((select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')),
  520 + 180 - 100, 'total = subtotal + delivery fee - event discount');

-- Points: 120 points, cap 20% of 1280 - 100 = 236 -> 47 points used (integer floor).
insert into t values ('o3', public.place_order('[{"slug":"fo-tiao-qiang","qty":2}]', 'pickup', 'ajie-xiaowen', true, 'card', null));
-- Cap is 20% of 2,560 - 100 = 492, but 小美 only has 120 points, so 120 are used.
select is((select points_used from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')),
  120, 'points used never exceed the balance or the 20% cap');

-- Payment notification (service role)
reset role;
set local role service_role;
insert into t values ('n3', public.commit_payment((select number from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')),
  (select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), '{"RtnCode":"1"}'));
select is((select v ->> 'already' from t where k = 'n3'), 'false', 'first notification commits the payment');
select is((select status from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), 'ready_for_pickup',
  'paid pickup order is ready for pickup with a token');
insert into t values ('n3b', public.commit_payment((select number from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')),
  (select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o3')), '{"RtnCode":"1"}'));
select is((select v ->> 'already' from t where k = 'n3b'), 'true', 'a repeated notification is processed only once');
select is((select qty from public.inventory_lots where id = 'lot-3'), 2, 'store stock deducted exactly once');
insert into t values ('bad', public.commit_payment((select number from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')), 1, '{}'));
select is((select v ->> 'reason' from t where k = 'bad'), 'AMOUNT_MISMATCH', 'a notification with the wrong amount is rejected');

-- Expired hold is released and stock returns.
update public.orders set expires_at = now() - interval '1 minute' where id = (select (v ->> 'order_id')::uuid from t where k = 'o1');
select is(public.release_expired(), 1, 'cron releases the expired order');
select is((select count(*)::int from public.stock_reservations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'o1')), 0,
  'its reservation is gone');

-- Store redemption
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok(format($$ select public.redeem_pickup(%L, 'st-hall') $$,
  (select pickup_token from public.orders where status = 'ready_for_pickup' limit 1)), '42501', null, 'customers cannot redeem');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('tok', to_jsonb((select pickup_token from public.orders where status = 'ready_for_pickup' limit 1)));
select is(public.redeem_pickup((select v #>> '{}' from t where k = 'tok'), 'st-hall') ->> 'status', 'ok', 'staff redeems the pickup');
select is(public.redeem_pickup((select v #>> '{}' from t where k = 'tok'), 'st-hall') ->> 'status', 'already',
  'scanning the same code again is reported, not redeemed twice');
select is((select qty from public.inventory_lots where id = 'lot-3'), 2, 'redeeming does not deduct stock again');

-- Expired lots are excluded from sellable availability, and duplicate lines merge.
reset role;
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
values ('lot-expired', '11111111-0000-4000-8000-000000000003', 'wh-main', 'DPR-EXP', (now() at time zone 'Asia/Taipei')::date - 1, 5);
select is(
  (select available from public.product_availability()
   where product_id = '11111111-0000-4000-8000-000000000003' and location_id = 'wh-main'),
  1, 'expired lots are excluded from product_availability');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('dup_over', public.place_order(
  '[{"slug":"dong-po-rou","qty":1},{"slug":"dong-po-rou","qty":1}]', 'delivery', null, false, 'card',
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'));
select is((select v ->> 'code' from t where k = 'dup_over'), 'OUT_OF_STOCK',
  'duplicate slugs are merged before stock checks to prevent overselling');
insert into t values ('dup_ok', public.place_order(
  '[{"slug":"yu-chi-geng","qty":1},{"slug":"yu-chi-geng","qty":2}]', 'delivery', null, false, 'card',
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'));
select is(
  (select qty from public.order_items where order_id = (select (v ->> 'order_id')::uuid from t where k = 'dup_ok')),
  3, 'duplicate slugs are merged into one order item');

-- Admin create_inventory_lot: adds sellable lot + audit row, rejects duplicates (trimmed),
-- and records expired lot without adding sellable availability.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into t values ('new_lot', public.create_inventory_lot(
  '11111111-0000-4000-8000-000000000003', 'wh-main', ' DPR-NEW01 ', (now() at time zone 'Asia/Taipei')::date + 90, 4));
select is((select v ->> 'ok' from t where k = 'new_lot'), 'true', 'admin can create a new inventory lot');
select is(
  (select available from public.product_availability()
   where product_id = '11111111-0000-4000-8000-000000000003' and location_id = 'wh-main'),
  5, 'new non-expired lot increases product_availability');
select is(
  (select count(*)::int from public.stock_adjustments
   where lot_id = (select v ->> 'lot_id' from t where k = 'new_lot') and delta = 4 and reason = '新批次入庫'),
  1, 'create_inventory_lot records an initial stock_adjustments entry');
insert into t values ('dup_lot', public.create_inventory_lot(
  '11111111-0000-4000-8000-000000000003', 'wh-main', 'DPR-NEW01', (now() at time zone 'Asia/Taipei')::date + 90, 2));
select is((select v ->> 'ok' from t where k = 'dup_lot'), 'false', 'duplicate trimmed lot_no at same location is rejected');
insert into t values ('exp_lot', public.create_inventory_lot(
  '11111111-0000-4000-8000-000000000003', 'wh-main', 'DPR-NEWEXP', (now() at time zone 'Asia/Taipei')::date - 2, 7));
select is(
  (select available from public.product_availability()
   where product_id = '11111111-0000-4000-8000-000000000003' and location_id = 'wh-main'),
  5, 'newly added expired lot does not increase product_availability');

-- Member manual cancel_order releases hold and refunds points_used.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('cancel_ord', public.place_order(
  '[{"slug":"yu-chi-geng","qty":1}]', 'delivery', null, true, 'card',
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'));
insert into t values ('cancel_res', public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'cancel_ord')));
select is((select v ->> 'ok' from t where k = 'cancel_res'), 'true', 'member can cancel own pending order');
select is(
  (select count(*)::int from public.stock_reservations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'cancel_ord')),
  0, 'cancel_order releases stock reservations');
select is(
  (select points from public.members where id = '22222222-0000-4000-8000-000000000001'),
  23, 'cancel_order restores points_used back to member balance');
select is(
  public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'cancel_ord')) ->> 'ok',
  'false', 'cannot cancel an already cancelled order');

-- Admin refund_order on pre-handoff pickup order restocks freezer, claws back earned points, and blocks redemption.
insert into t values ('ref_pre', public.place_order('[{"slug":"fo-tiao-qiang","qty":1}]', 'pickup', null, false, 'card', null));
reset role;
set local role service_role;
insert into t values ('ref_pre_pay', public.commit_payment(
  (select number from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'ref_pre')),
  (select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'ref_pre')),
  '{"RtnCode":"1"}'
));
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into t values ('ref_pre_res', public.refund_order((select (v ->> 'order_id')::uuid from t where k = 'ref_pre')));
select is((select v ->> 'ok' from t where k = 'ref_pre_res'), 'true', 'admin can refund ready_for_pickup order');
select is((select v ->> 'restocked' from t where k = 'ref_pre_res'), 'true', 'pre-handoff refund restocks inventory');
select is((select qty from public.inventory_lots where id = 'lot-3'), 2, 'store freezer lot qty is restored after pre-handoff refund');
select is(
  public.redeem_pickup((select pickup_token from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'ref_pre')), 'st-hall', true) ->> 'status',
  'not_ready', 'refunded pickup token is rejected at store redemption');
select is(
  public.refund_order((select (v ->> 'order_id')::uuid from t where k = 'ref_pre')) ->> 'ok',
  'false', 'cannot refund an already refunded order');

-- Admin refund_order on handed-off POS order does NOT restock, and clamps points clawback at 0.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('pos_ref', public.pos_sale('[{"slug":"hong-xun-mi-gao","qty":1}]', 'st-hall', '0912345678'));
reset role;
update public.members set points = 3 where id = '22222222-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into t values ('pos_ref_res', public.refund_order((select (v ->> 'order_id')::uuid from t where k = 'pos_ref')));
select is((select v ->> 'restocked' from t where k = 'pos_ref_res'), 'false', 'handed-off refund does not restock frozen goods');
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 0,
  'points clawback clamps cleanly at 0 when member balance is lower than earned points');

-- POS sale with point redemption (4th arg) uses shared 20% cap and earns points on payable total.
reset role;
update public.members set points = 120 where id = '22222222-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('pos_pts', public.pos_sale('[{"slug":"hong-xun-mi-gao","qty":1}]', 'st-hall', '0912345678', true));
select is((select v ->> 'ok' from t where k = 'pos_pts'), 'true', 'POS sale with point redemption succeeds');
select is(
  (select points_used from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'pos_pts')),
  120, 'POS sale redeems available points up to 20% cap');
select is(
  (select total from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'pos_pts')),
  760, 'POS sale total subtracts redeemed points');
reset role;
select is((select points from public.members where id = '22222222-0000-4000-8000-000000000001'), 7,
  'POS sale deducts redeemed points and earns points based on payable total');

-- POS sale with use_points=true and null phone safely ignores points.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('pos_guest_pts', public.pos_sale('[{"slug":"hong-xun-mi-gao","qty":1}]', 'st-hall', null, true));
select is((select v ->> 'ok' from t where k = 'pos_guest_pts'), 'true', 'guest POS sale ignores use_points=true');
select is(
  (select points_used from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'pos_guest_pts')),
  0, 'guest POS sale records 0 points_used');

-- Verified guest reviews via submit_product_review RPC.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';

-- Cancelled order cannot be reviewed.
select is(
  public.submit_product_review((select (v ->> 'order_id')::uuid from t where k = 'o1'), '11111111-0000-4000-8000-000000000003', 5, '取消訂單不能評') ->> 'ok',
  'false', 'cancelled order cannot submit product review');

-- Dish not in order_items cannot be reviewed.
select is(
  public.submit_product_review('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000003', 5, '沒買這道菜') ->> 'ok',
  'false', 'unpurchased dish in order cannot be reviewed');

-- Valid paid/picked_up order inserts masked author and banquet event attribution.
insert into t values ('rev1', public.submit_product_review('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000002', 4, '紅蟳米糕超香！'));
select is((select v ->> 'ok' from t where k = 'rev1'), 'true', 'owner can review a purchased dish on a settled order');
select is(
  (select author_name || '|' || coalesce(event_id, '') from public.product_reviews where id = (select (v ->> 'review_id')::uuid from t where k = 'rev1')),
  '陳○美|ajie-xiaowen', 'review masks author name and carries order event_id');

-- Re-submitting updates existing review without duplicating.
insert into t values ('rev2', public.submit_product_review('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000002', 5, '再吃一次決定給滿分五顆星！'));
select is((select v ->> 'review_id' from t where k = 'rev2'), (select v ->> 'review_id' from t where k = 'rev1'),
  'resubmitting review updates existing row in place');
select is(
  (select rating from public.product_reviews where id = (select (v ->> 'review_id')::uuid from t where k = 'rev2')),
  5, 'resubmitted review persists updated rating');

-- Phase 2A §2 cross-module bank transfer + voucher + pickup physical stock deduction.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';

-- Path A: bank_transfer order is NOT auto-cancelled by release_expired, and staff cancel releases hold once.
insert into t values ('bt_a', public.place_order('[{"slug":"yu-chi-geng","qty":2}]', 'pickup', null, false, 'bank_transfer', null));
select is((select v ->> 'ok' from t where k = 'bt_a'), 'true', 'bank transfer Path A order created');
reset role;
update public.orders set expires_at = now() - interval '1 hour' where id = (select (v ->> 'order_id')::uuid from t where k = 'bt_a');
set local role service_role;
select is(public.release_expired(), 0, 'release_expired never auto-cancels bank_transfer orders');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
-- Overdue order cannot be directly confirmed (unsettled policy #17).
select is(
  public.confirm_bank_transfer((select (v ->> 'order_id')::uuid from t where k = 'bt_a')) ->> 'reason',
  'OVERDUE', 'overdue transfer order cannot be auto-confirmed');
select is(
  public.staff_cancel_transfer_order((select (v ->> 'order_id')::uuid from t where k = 'bt_a'), '逾期取消') ->> 'ok',
  'true', 'staff cancels overdue transfer order');
select is(
  public.staff_cancel_transfer_order((select (v ->> 'order_id')::uuid from t where k = 'bt_a')) ->> 'already',
  'true', 're-cancelling transfer order is idempotent');
select is(
  public.confirm_bank_transfer((select (v ->> 'order_id')::uuid from t where k = 'bt_a')) ->> 'ok',
  'false', 'cancelled transfer order cannot be confirmed');

-- Path B: confirm transfer keeps physical qty unchanged & issues voucher; pickup deducts physical qty.
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('bt_b', public.place_order('[{"slug":"yu-chi-geng","qty":2}]', 'pickup', null, false, 'bank_transfer', null));

set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('bt_confirm', public.confirm_bank_transfer((select (v ->> 'order_id')::uuid from t where k = 'bt_b'), '已確認'));
select is((select v ->> 'ok' from t where k = 'bt_confirm'), 'true', 'staff confirms bank transfer');
select is((select qty from public.inventory_lots where id = 'lot-9'), 3,
  'confirming pickup transfer does NOT deduct physical lot qty yet');
select is((select count(*)::int from public.vouchers where order_id = (select (v ->> 'order_id')::uuid from t where k = 'bt_b') and status = 'active'),
  1, 'confirming transfer issues one active pickup voucher');

-- Missing temperature check or invalid lot fails without deducting stock.
select is(
  public.redeem_pickup((select v ->> 'voucher_code' from t where k = 'bt_confirm'), 'st-hall', true, 'YCG-S01', false) ->> 'status',
  'invalid_temp', 'pickup refuses missing temperature check');
select is(
  public.redeem_pickup((select v ->> 'voucher_code' from t where k = 'bt_confirm'), 'st-hall', true, 'BAD-LOT', true) ->> 'status',
  'invalid_lot', 'pickup refuses invalid lot');

-- Valid temp + valid lot atomically deducts physical qty and marks voucher used.
select is(
  public.redeem_pickup((select v ->> 'voucher_code' from t where k = 'bt_confirm'), 'st-hall', true, 'YCG-S01', true) ->> 'status',
  'ok', 'valid temp and lot redeems pickup voucher');
select is((select qty from public.inventory_lots where id = 'lot-9'), 1,
  'pickup atomically deducts physical store lot qty');

-- Fix pass regression tests:
-- 1) RD-xxxxxx must NOT fall back to PK-xxxxxx order.
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('bt_rd', public.place_order('[{"slug":"yu-chi-geng","qty":1}]', 'pickup', null, false, 'bank_transfer', null));
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('bt_rd_conf', public.confirm_bank_transfer((select (v ->> 'order_id')::uuid from t where k = 'bt_rd')));
select is(
  public.redeem_pickup('RD-' || regexp_replace((select v ->> 'voucher_code' from t where k = 'bt_rd_conf'), '^PK-', ''), 'st-hall') ->> 'status',
  'not_found', 'RD- prefix never falls back to PK- pickup token');

-- 2) refund_order on ready_for_pickup bank_transfer order clears reservations without inflating lot-9 and voids voucher.
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(
  public.refund_order((select (v ->> 'order_id')::uuid from t where k = 'bt_rd')) ->> 'ok',
  'true', 'admin can refund confirmed ready_for_pickup bank_transfer order');
select is((select qty from public.inventory_lots where id = 'lot-9'), 1,
  'refunding unpicked bank_transfer order does NOT inflate physical lot qty');
select is((select count(*)::int from public.stock_reservations where order_id = (select (v ->> 'order_id')::uuid from t where k = 'bt_rd')), 0,
  'refunding unpicked bank_transfer order clears stock_reservations');
select is((select status from public.vouchers where order_id = (select (v ->> 'order_id')::uuid from t where k = 'bt_rd') limit 1), 'void',
  'refunding confirmed bank_transfer order voids its pickup voucher');

-- 3) confirm_bank_transfer refuses non-bank_transfer orders.
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('card_ord', public.place_order('[{"slug":"yu-chi-geng","qty":1}]', 'delivery', null, false, 'card',
  '{"recipient":"陳小美","city":"新北市","district":"新莊區","line":"中正路 1 號"}'));
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(
  public.confirm_bank_transfer((select (v ->> 'order_id')::uuid from t where k = 'card_ord')) ->> 'ok',
  'false', 'confirm_bank_transfer rejects non-bank_transfer orders');

-- Phase 2B: pickup_slots quota control (31.7 #18 / 31.5 #26)
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(
  public.place_order('[{"slug":"yu-chi-geng","qty":1}]', 'pickup', null, false, 'bank_transfer', null, 'online', 'slot-today-eve') ->> 'code',
  'SLOT_FULL', 'place_order rejects already-full pickup slot');

insert into t values ('slot_ok', public.place_order(
  '[{"slug":"yu-chi-geng","qty":1}]', 'pickup', null, false, 'bank_transfer', null, 'online', 'slot-tomorrow-eve'));
select is((select v ->> 'ok' from t where k = 'slot_ok'), 'true', 'place_order reserves last remaining slot quota');
select is((select reserved from public.pickup_slots where id = 'slot-tomorrow-eve'), 6, 'pickup_slots.reserved incremented to capacity');
select is(
  public.place_order('[{"slug":"yu-chi-geng","qty":1}]', 'pickup', null, false, 'bank_transfer', null, 'online', 'slot-tomorrow-eve') ->> 'code',
  'SLOT_FULL', 'second pickup order to same full slot is rejected');

select is(public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'slot_ok')) ->> 'ok', 'true', 'cancelling slot order succeeds');
select is((select reserved from public.pickup_slots where id = 'slot-tomorrow-eve'), 5, 'cancelling order releases slot quota');
select is(public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'slot_ok')) ->> 'ok', 'false', 're-cancelling cannot double-release slot quota');

-- Staff cancel transfer also releases slot quota idempotently.
insert into t values ('slot_staff', public.place_order(
  '[{"slug":"yu-chi-geng","qty":1}]', 'pickup', null, false, 'bank_transfer', null, 'online', 'slot-tomorrow-eve'));
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.staff_cancel_transfer_order((select (v ->> 'order_id')::uuid from t where k = 'slot_staff'), '取消釋放') ->> 'ok', 'true', 'staff cancel transfer succeeds');
select is((select reserved from public.pickup_slots where id = 'slot-tomorrow-eve'), 5, 'staff_cancel_transfer_order releases slot quota');
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';

-- Confirm & pre-handoff refund also releases slot quota.
insert into t values ('slot_ref', public.place_order(
  '[{"slug":"yu-chi-geng","qty":1}]', 'pickup', null, false, 'bank_transfer', null, 'online', 'slot-tomorrow-eve'));
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.confirm_bank_transfer((select (v ->> 'order_id')::uuid from t where k = 'slot_ref')) ->> 'ok', 'true', 'confirm slot transfer order');
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.refund_order((select (v ->> 'order_id')::uuid from t where k = 'slot_ref')) ->> 'ok', 'true', 'refund pre-handoff slot order');
select is((select reserved from public.pickup_slots where id = 'slot-tomorrow-eve'), 5, 'refunding pre-handoff pickup order releases slot quota');

-- Phase 2B: strict publish gate trigger (31.8 #38)
reset role;
select throws_ok(
  $$ update public.products set net_weight_g = 900, storage = '冷凍 −18°C 以下保存', shelf_life_days = 180, status = 'ready', is_active = true where slug = 'wu-liu-ju' $$,
  'P0001', 'PRODUCT_NO_STOCK', 'cannot publish product with zero stock');
select throws_ok(
  $$ update public.products set price = 0, is_active = true where slug = 'fo-tiao-qiang' $$,
  'P0001', 'PRODUCT_PRICE_INVALID', 'cannot keep product active with price <= 0');

-- Expired lot alone does not satisfy publish stock gate; non-expired lot does.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(
  public.create_inventory_lot('11111111-0000-4000-8000-000000000005', 'st-hall', 'WLJ-EXP', (now() at time zone 'Asia/Taipei')::date - 1, 5, '台灣嘉義', '良心水產') ->> 'ok',
  'true', 'admin can add expired lot');
reset role;
select throws_ok(
  $$ update public.products set net_weight_g = 900, storage = '冷凍 −18°C 以下保存', shelf_life_days = 180, status = 'ready', is_active = true where slug = 'wu-liu-ju' $$,
  'P0001', 'PRODUCT_NO_STOCK', 'expired lot alone still blocks publishing');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(
  public.create_inventory_lot('11111111-0000-4000-8000-000000000005', 'st-hall', 'WLJ-OK1', (now() at time zone 'Asia/Taipei')::date + 90, 5, '台灣嘉義', '良心水產') ->> 'ok',
  'true', 'admin adds non-expired lot with provenance');
reset role;
select lives_ok(
  $$ update public.products set net_weight_g = 900, storage = '冷凍 −18°C 以下保存', shelf_life_days = 180, status = 'ready', is_active = true where slug = 'wu-liu-ju' $$,
  'product with complete labels, positive price, and non-expired stock can be published');

select * from finish();
rollback;
