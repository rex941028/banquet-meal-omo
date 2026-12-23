-- US-12.3 (#85): members ask to hear when a sold-out dish is back; each request is answered once.
begin;
select plan(11);

-- 東坡肉 sells out at the pickup store.
update public.inventory_lots set qty = 0 where id = 'lot-7';
update public.members set line_user_id = 'U-test-xiaomei' where id = '22222222-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into public.restock_requests (member_id, product_id) values ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000003');
select is((select count(*)::int from public.restock_requests), 1, '[US-12.3][AC-1] the member asks to hear when the dish is back');
select throws_ok($$ insert into public.restock_requests (member_id, product_id) values ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000003') $$,
  '23505', null, '[US-12.3][AC-2] asking twice keeps one request');
select throws_ok($$ insert into public.restock_requests (member_id, product_id) values ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000005') $$,
  '42501', null, '[US-12.3][AC-2] a dish that is not on sale cannot be requested');
select throws_ok($$ select public.notify_restocked() $$, '42501', null, '[US-12.3][AC-3] members cannot send the notices themselves');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.restock_requests), 0, '[US-12.3][AC-2] another member cannot read someone else''s requests');
reset role;

-- Stock at the warehouse only does not count; stock at the pickup store sends the notice.
update public.inventory_lots set qty = qty + 5 where id = 'lot-6';
select is((select count(*)::int from public.notifications where kind = 'back_in_stock'), 0, '[US-12.3][AC-3] warehouse stock alone sends nothing');
update public.inventory_lots set qty = 2 where id = 'lot-7';
select is((select product_id::text from public.notifications where kind = 'back_in_stock' and member_id = '22222222-0000-4000-8000-000000000001'),
  '11111111-0000-4000-8000-000000000003', '[US-12.3][AC-1] restocking the pickup store sends the member a notice about the dish');
select is((select count(*)::int from public.restock_requests), 0, '[US-12.3][AC-3] the request is cleared once it is answered');

-- Sell out and restock again, and re-run the job: still one notice.
update public.inventory_lots set qty = 0 where id = 'lot-7';
update public.inventory_lots set qty = 3 where id = 'lot-7';
set local role service_role;
select is(public.notify_restocked(), 0, '[US-12.3][AC-3] a re-run sends nothing more');
select is((select product_slug from public.claim_notification_deliveries(50, now()) where kind = 'back_in_stock'), 'dong-po-rou',
  '[US-12.3][AC-1] the LINE copy carries the dish link');
reset role;
select is((select count(*)::int from public.notifications where kind = 'back_in_stock'), 1, '[US-12.3][AC-3] each request is answered exactly once');

select * from finish();
rollback;
