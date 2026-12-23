-- 補充 US-14.1 (#135): the database writes the audit log itself, never lets it change, and only admins read it.
-- 王姐 (…0002) is staff, 林經理 (…0003) is admin; 陳小美 (…0001) becomes a second admin for AC-5.
begin;
select plan(16);

insert into public.orders (id, number, member_id, status, payment_method, subtotal, total, pickup_location_id) values
  ('bbbbbbbb-0000-4000-8000-000000000031', 'T-AUD-1', '22222222-0000-4000-8000-000000000001', 'pending_payment', 'transfer', 2400, 2400, 'st-hall');

-- 王姐 confirms the transfer and hands the order over.
select set_config('request.jwt.claim.sub', '22222222-0000-4000-8000-000000000002', true);
insert into public.payments (reference_no, order_id, amount, confirmed_by) values
  ('AUD-REF-1', 'bbbbbbbb-0000-4000-8000-000000000031', 2400, '22222222-0000-4000-8000-000000000002');
update public.orders set status = 'picked_up', picked_up_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000031';
select is((select actor_id::text || ':' || target_label || ':' || amount from public.admin_audit_log where action = 'payment_confirmed'),
  '22222222-0000-4000-8000-000000000002:T-AUD-1:2400', '[US-14.1][AC-1] confirming a transfer logs the staff member, order and amount');
select is((select count(*)::int from public.admin_audit_log where action = 'pickup_redeemed' and target_label = 'T-AUD-1'), 1,
  '[US-14.1][AC-1] handing over an order is logged');

-- 林經理 pays a NT$2,400 refund, changes a price and a member's role.
select set_config('request.jwt.claim.sub', '22222222-0000-4000-8000-000000000003', true);
insert into public.order_refunds (id, order_id, source, amount, due_at) values
  ('dddddddd-0000-4000-8000-000000000031', 'bbbbbbbb-0000-4000-8000-000000000031', 'overdue', 2400, now() + interval '7 days');
update public.order_refunds set refunded_at = now(), refunded_by = '22222222-0000-4000-8000-000000000003' where id = 'dddddddd-0000-4000-8000-000000000031';
select is((select amount || ':' || needs_review from public.admin_audit_log where action = 'refund_paid'), '2400:true',
  '[US-14.1][AC-5] a refund over NT$2,000 is marked for a second review');
update public.products set price = price + 20 where id = '11111111-0000-4000-8000-000000000002';
select ok((select after_value::integer - before_value::integer = 20 from public.admin_audit_log where action = 'price_changed'),
  '[US-14.1][AC-1] a price change keeps the old and new price');
update public.members set role = 'admin' where id = '22222222-0000-4000-8000-000000000001';
select is((select before_value || '>' || after_value from public.admin_audit_log where action = 'role_changed'), 'customer>admin',
  '[US-14.1][AC-1] a role change keeps before and after');
select is((select count(*)::int from public.admin_audit_log where action = 'stock_adjusted'), 0, '[US-14.1][AC-1] nothing else was logged');
insert into public.stock_adjustments (lot_id, delta, reason, actor_id)
  select id, 1, '盤點多 1', '22222222-0000-4000-8000-000000000003' from public.inventory_lots order by id limit 1;
select is((select count(*)::int from public.admin_audit_log where action = 'stock_adjusted' and after_value like '%盤點多 1%'), 1,
  '[US-14.1][AC-1] a stock adjustment is logged with its reason');

-- Jobs with no signed-in user are not logged.
select set_config('request.jwt.claim.sub', '', true);
update public.products set price = price + 1 where id = '11111111-0000-4000-8000-000000000002';
select is((select count(*)::int from public.admin_audit_log where action = 'price_changed'), 1, '[US-14.1][AC-1] changes with no signed-in staff are not logged');

-- Nobody may change or delete an entry, not even the database owner.
select throws_ok($$ update public.admin_audit_log set amount = 1 $$, '42501', null, '[US-14.1][AC-2] the owner cannot edit an entry');
select throws_ok($$ delete from public.admin_audit_log $$, '42501', null, '[US-14.1][AC-2] the owner cannot delete an entry');

-- Staff and members see nothing.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.admin_audit_log), 0, '[US-14.1][AC-3] store staff read no entries');
select throws_ok($$ select public.review_audit_entry((select id from public.admin_audit_log limit 1)) $$, '42501', null,
  '[US-14.1][AC-3] store staff cannot sign off');
reset role;

-- The admin who paid the refund cannot sign it off; another admin can, once.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select ok((select count(*) > 0 from public.admin_audit_log), '[US-14.1][AC-1] admins read the log');
select is(public.review_audit_entry((select id from public.admin_audit_log where action = 'refund_paid')) ->> 'ok', 'false',
  '[US-14.1][AC-5] the admin who paid cannot sign off their own refund');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.review_audit_entry((select id from public.admin_audit_log where action = 'refund_paid')) ->> 'already', 'false',
  '[US-14.1][AC-5] a second admin signs it off');
select throws_ok($$ delete from public.admin_audit_reviews $$, '42501', null, '[US-14.1][AC-2] a sign-off cannot be removed');
reset role;

select * from finish();
rollback;
