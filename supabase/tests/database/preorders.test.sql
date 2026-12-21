-- US-12.1: preorder campaigns with a period, early price, quota and pickup date.
begin;
select plan(18);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, anon;
create temp table d (k text primary key, v date) on commit drop;
grant all on d to authenticated;
insert into d select 'in', pickup_from + 1 from public.preorder_campaigns where id = '55555555-0000-4000-8000-000000000001';
insert into d select 'after', pickup_to + 1 from public.preorder_campaigns where id = '55555555-0000-4000-8000-000000000001';

-- Seed: 2027 春節年菜預購 is open with early prices; ec-bakery-002 has a quota of 2. The 中秋 campaign has closed.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('early', public.place_preorder('55555555-0000-4000-8000-000000000001',
  '[{"slug":"ec-hotpot-001","qty":2},{"slug":"ec-hotpot-002","qty":1}]', (select v from d where k = 'in')));
reset role;
create temp view o as select t.k, x.* from t join public.orders x on x.id = (t.v ->> 'order_id')::uuid;
grant select on o to authenticated;

select is((select v ->> 'ok' from t where k = 'early'), 'true', '[補充][US-12.1][AC-1] a member preorders while the campaign is open');
select is((select array[subtotal, total] from o where k = 'early'), array[2 * 1080 + 620, 2 * 1080 + 620],
  '[補充][US-12.1][AC-1] the early price applies during the early period');
select is((select array[preorder_campaign_id::text, preorder_pickup_on::text] from o where k = 'early'),
  array['55555555-0000-4000-8000-000000000001', (select v::text from d where k = 'in')], '[補充][US-12.1][AC-1] the order records the campaign and the pickup date');
select is((select sold from public.preorder_items where campaign_id = '55555555-0000-4000-8000-000000000001'
  and product_id = (select id from public.products where slug = 'ec-hotpot-001')), 2, '[補充][US-12.1][AC-1] the quota counts the preorder');
select is((select count(*)::int from public.stock_reservations r join o on o.id = r.order_id where o.k = 'early'), 0,
  '[補充][US-12.1][AC-1] a preorder does not hold stock on hand');

-- After the early period the normal price applies.
update public.preorder_campaigns set early_until = now() - interval '1 minute', opens_at = now() - interval '2 days'
  where id = '55555555-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('late', public.place_preorder('55555555-0000-4000-8000-000000000001', '[{"slug":"ec-hotpot-002","qty":1}]', (select v from d where k = 'in')));
-- AC-3: the last box goes once.
insert into t values ('last1', public.place_preorder('55555555-0000-4000-8000-000000000001', '[{"slug":"ec-bakery-002","qty":2}]', (select v from d where k = 'in')));
insert into t values ('last2', public.place_preorder('55555555-0000-4000-8000-000000000001', '[{"slug":"ec-bakery-002","qty":1}]', (select v from d where k = 'in')));
-- AC-3: a date outside the range, a product not in the campaign.
insert into t values ('date', public.place_preorder('55555555-0000-4000-8000-000000000001', '[{"slug":"ec-hotpot-002","qty":1}]', (select v from d where k = 'after')));
insert into t values ('today', public.place_preorder('55555555-0000-4000-8000-000000000001', '[{"slug":"ec-hotpot-002","qty":1}]', (now() at time zone 'Asia/Taipei')::date));
insert into t values ('other', public.place_preorder('55555555-0000-4000-8000-000000000001', '[{"slug":"ec-sp-001","qty":1}]', (select v from d where k = 'in')));
-- AC-2: a closed campaign.
insert into t values ('closed', public.place_preorder('55555555-0000-4000-8000-000000000002', '[{"slug":"ec-bakery-001","qty":1}]',
  (select pickup_from from public.preorder_campaigns where id = '55555555-0000-4000-8000-000000000002')));
reset role;

select is((select total from o where k = 'late'), 680, '[補充][US-12.1][AC-1] after the early period the normal price applies');
select is((select v ->> 'ok' from t where k = 'last1'), 'true', '[補充][US-12.1][AC-3] the last boxes can be preordered once');
select is((select array[v ->> 'code', v ->> 'remaining'] from t where k = 'last2'), array['PREORDER_FULL', '0'],
  '[補充][US-12.1][AC-2] a full item is refused in the same transaction, never oversold');
select is((select v ->> 'code' from t where k = 'date'), 'PICKUP_DATE_INVALID', '[補充][US-12.1][AC-3] a pickup date outside the campaign is refused');
select is((select v ->> 'code' from t where k = 'today'), 'PICKUP_DATE_INVALID', '[補充][US-12.1][AC-3] a pickup date of today is refused');
select is((select v ->> 'code' from t where k = 'other'), 'PRODUCT_UNAVAILABLE', '[補充][US-12.1][AC-3] a product outside the campaign is refused');
select is((select v ->> 'code' from t where k = 'closed'), 'PREORDER_CLOSED', '[補充][US-12.1][AC-2] a closed campaign takes no orders');

-- Paying starts the pickup window on the pickup date.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment((select id from o where k = 'late'), 680);
reset role;
select is((select pickup_due_at from public.orders where id = (select id from o where k = 'late')),
  public._pickup_due_from(((select v from d where k = 'in')::timestamp) at time zone 'Asia/Taipei'),
  '[補充][US-12.1][AC-1] the pickup deadline counts from the pickup date');

-- Cancelling gives the quota back.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select public.cancel_order((select id from o where k = 'last1'));
reset role;
select is((select sold from public.preorder_items where campaign_id = '55555555-0000-4000-8000-000000000001'
  and product_id = (select id from public.products where slug = 'ec-bakery-002')), 0, '[補充][US-12.1][AC-2] cancelling gives the quota back');

-- Admins create campaigns; the pickup range must come after the close.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.save_preorder_campaign(jsonb_build_object('title', '端午粽預購', 'opens_at', now(), 'closes_at', now() + interval '10 days',
  'pickup_from', ((now() at time zone 'Asia/Taipei')::date + 12)::text, 'pickup_to', ((now() at time zone 'Asia/Taipei')::date + 14)::text,
  'items', jsonb_build_array(jsonb_build_object('slug', 'ec-rc-001', 'early_price', '', 'quota', 100)))) ->> 'ok', 'true',
  '[補充][US-12.1][AC-1] an admin creates a campaign');
select is(public.save_preorder_campaign(jsonb_build_object('title', 'x', 'opens_at', now(), 'closes_at', now() + interval '10 days',
  'pickup_from', ((now() at time zone 'Asia/Taipei')::date + 2)::text, 'pickup_to', ((now() at time zone 'Asia/Taipei')::date + 3)::text,
  'items', jsonb_build_array(jsonb_build_object('slug', 'ec-rc-001', 'quota', 1)))) ->> 'ok', 'false',
  '[補充][US-12.1][AC-3] pickup dates before the close are refused');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.save_preorder_campaign('{"id":"55555555-0000-4000-8000-000000000001","is_active":false}') $$, '42501', null,
  '[補充][US-12.1][AC-1] store staff cannot change campaigns');
reset role;
set local request.jwt.claim.sub = '';
set local role anon;
select throws_ok($$ select public.place_preorder('55555555-0000-4000-8000-000000000001', '[]', current_date) $$, '42501', null,
  '[補充][US-12.1][AC-1] guests must sign in to preorder');
reset role;

select * from finish();
rollback;
