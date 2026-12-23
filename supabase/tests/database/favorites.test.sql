-- 3.2 (#86): members save dishes to 我的收藏; each sees only their own list.
begin;
select plan(9);

-- 小美 saves 紅蟳米糕 and 東坡肉.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into public.favorites (member_id, product_id) values
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002'),
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000003');
select is((select count(*)::int from public.list_my_favorites()), 2, '[3.2][AC-1] the member sees the dishes she saved');
select is((select (product ->> 'price')::int from public.list_my_favorites() where product ->> 'slug' = 'hong-xun-mi-gao'), 880,
  '[3.2][AC-1] the list carries the current price');
select throws_ok($$ insert into public.favorites (member_id, product_id) values ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000005') $$,
  '42501', null, '[3.2][AC-3] a dish that is not on sale cannot be saved');
select throws_ok($$ insert into public.favorites (member_id, product_id) values ('22222222-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002') $$,
  '42501', null, '[3.2][AC-1] a member cannot save into someone else''s list');
reset role;

-- Another member sees nothing of hers and cannot delete it.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.favorites), 0, '[3.2][AC-1] another member cannot read someone else''s favorites');
delete from public.favorites where member_id = '22222222-0000-4000-8000-000000000001';
reset role;
select is((select count(*)::int from public.favorites where member_id = '22222222-0000-4000-8000-000000000001'), 2,
  '[3.2][AC-1] another member cannot delete someone else''s favorites');

-- 東坡肉 goes off sale: it stays in her list (shown 已下架) and she can remove it.
update public.products set is_active = false where id = '11111111-0000-4000-8000-000000000003';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select (product ->> 'is_active')::boolean from public.list_my_favorites() where product ->> 'slug' = 'dong-po-rou'), false,
  '[3.2][AC-3] a dish taken off sale stays listed and is marked inactive');
delete from public.favorites where product_id = '11111111-0000-4000-8000-000000000003';
select is((select count(*)::int from public.list_my_favorites()), 1, '[3.2][AC-3] the member removes a dish taken off sale');
reset role;

-- A guest cannot read the list.
set local role anon;
select throws_ok($$ select * from public.list_my_favorites() $$, '42501', null, '[3.2][AC-2] a guest has no favorites list');
reset role;

select * from finish();
rollback;
