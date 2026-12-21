-- 31.4 (#36), 31.6 (#37), US-04.3 (#23): refunds due within 15 days and the points expiry reminder.
begin;
select plan(15);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

update public.products set storage_type = 'ambient' where slug = 'hong-xun-mi-gao';
update public.products set storage_type = 'goods' where slug = 'ec-sp-002';

-- 小美 buys 2 魚翅羹, 1 紅蟳米糕, 2 黑蒜雞湯 = 4,800, uses 120 points and pays 4,680; she picks it up.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o', public.place_order(
  '[{"slug":"ec-sp-003","qty":2},{"slug":"hong-xun-mi-gao","qty":1},{"slug":"ec-sp-002","qty":2}]', true));
reset role;
insert into t select 'oid', to_jsonb((v ->> 'order_id')::uuid) from t where k = 'o';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment((select (v #>> '{}')::uuid from t where k = 'oid'), 4680);
select public.redeem_pickup((select pickup_token from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), 'st-hall');
insert into t values ('r1', public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"quarantine"},
    {"slug":"hong-xun-mi-gao","qty":1,"condition":"unopened","disposition":"restock"},
    {"slug":"ec-sp-002","qty":1,"condition":"damaged","disposition":"quarantine"}]',
  '顧客反映口味不合', 'key-refund-0001'));
reset role;

-- Returned value 2,840 of 4,800: floor(4,680 × 2,840 / 4,800) = 2,769.
select is((select amount from public.order_refunds where return_id = (select (v ->> 'return_id')::uuid from t where k = 'r1')), 2769,
  '[31.4][AC-4] a return owes the paid share of its items');
select ok((select due_at = created_at + interval '15 days' from public.order_refunds
  where return_id = (select (v ->> 'return_id')::uuid from t where k = 'r1')),
  '[31.4][AC-4] the refund is due 15 days after the return is registered');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.register_return((select (v #>> '{}')::uuid from t where k = 'oid'),
  '[{"slug":"ec-sp-003","qty":1,"disposition":"quarantine"},{"slug":"ec-sp-002","qty":1,"condition":"intact","disposition":"restock"}]',
  '顧客全部退貨', 'key-refund-0002');
reset role;
select is((select sum(amount)::int from public.order_refunds where order_id = (select (v #>> '{}')::uuid from t where k = 'oid')), 4680,
  '[31.4][AC-4] refunds of a fully returned order add up to exactly what was paid');

-- Who can see and close a refund.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select count(*)::int from public.order_refunds), 2, '[31.4][AC-4] the customer sees the refunds of her own order');
select throws_ok(format($$ select public.mark_refund_paid(%L) $$,
  (select id from public.order_refunds where return_id = (select (v ->> 'return_id')::uuid from t where k = 'r1'))),
  '42501', null, '[31.4][AC-4] customers cannot mark a refund as paid');
update public.order_refunds set amount = 0;
reset role;
select is((select sum(amount)::int from public.order_refunds), 4680, '[31.4][AC-4] customers cannot change a refund');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000099';
select is((select count(*)::int from public.order_refunds), 0, '[31.4][AC-4] other signed-in users cannot see the refunds');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.mark_refund_paid((select id from public.order_refunds where return_id = (select (v ->> 'return_id')::uuid from t where k = 'r1'))) ->> 'already',
  'false', '[31.4][AC-4] staff mark the refund as paid');
select is(public.mark_refund_paid((select id from public.order_refunds where return_id = (select (v ->> 'return_id')::uuid from t where k = 'r1'))) ->> 'already',
  'true', '[31.4][AC-4] marking twice is reported, not repeated');
select is(public.mark_refund_paid(gen_random_uuid()) ->> 'reason', 'NOT_FOUND', '[31.4][AC-4] an unknown refund is reported');
reset role;
select is((select refunded_by::text from public.order_refunds where return_id = (select (v ->> 'return_id')::uuid from t where k = 'r1')),
  '22222222-0000-4000-8000-000000000002', '[31.4][AC-4] the refund records who paid it back');

-- Points expiry reminder: once per credit, only within 30 days and only with points left.
insert into public.point_ledger (member_id, delta, reason, kind, expires_at, remaining, created_at) values
  ('22222222-0000-4000-8000-000000000001', 30, 'test soon', 'earn', now() + interval '10 days', 30, now() - interval '355 days'),
  ('22222222-0000-4000-8000-000000000001', 20, 'test spent', 'earn', now() + interval '10 days', 0, now() - interval '355 days');
set local role service_role;
select is(public.remind_expiring_points(), 1, '[US-04.3][AC-4] a credit expiring within 30 days triggers one reminder');
select is(public.remind_expiring_points(), 0, '[US-04.3][AC-4] the reminder is not sent twice');
reset role;
select is((select count(*)::int from public.notifications n join public.point_ledger l on l.id = n.point_entry_id
  where n.kind = 'points_expiring' and l.reason = 'test soon'), 1, '[US-04.3][AC-4] the reminder points at the expiring credit');
set local role authenticated;
select throws_ok($$ select public.remind_expiring_points() $$, '42501', null, '[US-04.3][AC-4] only the scheduled job sends reminders');
reset role;

select * from finish();
rollback;
