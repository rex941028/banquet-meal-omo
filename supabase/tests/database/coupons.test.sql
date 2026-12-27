-- 21.2 / 21.15 (#41, #42): coupons in the member's wallet, checked and used by place_order.
begin;
select plan(26);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

-- 小美 (customer) holds WELCOME100 (NT$100 off from NT$1000), MAIN90 (主菜 10% off, at most NT$300)
-- and AUTUMN50 (expired) from the seed, plus one with a NT$5000 threshold.
insert into public.coupons (code, title, kind, value, min_subtotal, ends_at) values ('BIG5000', '滿五千折五百', 'amount', 500, 5000, now() + interval '30 days');
insert into public.member_coupons (member_id, coupon_id) select '22222222-0000-4000-8000-000000000001', id from public.coupons where code = 'BIG5000';
insert into t select lower(c.code), to_jsonb(mc.id) from public.member_coupons mc join public.coupons c on c.id = mc.coupon_id
  where mc.member_id = '22222222-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select count(*)::int from public.member_coupons), 4, '[21.2][AC-1] the member sees the coupons in their wallet');
insert into t values ('o1', public.place_order('[{"slug":"ec-sp-003","qty":1}]', true,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'welcome100'))));
insert into t values ('again', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'welcome100'))));
insert into t values ('no-main', public.place_order('[{"slug":"ec-sp-002","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'main90'))));
insert into t values ('expired', public.place_order('[{"slug":"ec-sp-002","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'autumn50'))));
insert into t values ('below', public.place_order('[{"slug":"ec-sp-002","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'big5000'))));
insert into t values ('o2', public.place_order('[{"slug":"ec-mt-003","qty":2},{"slug":"ec-sp-002","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'main90'))));
reset role;

-- Someone else trying 小美's coupon.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('stranger', public.place_order('[{"slug":"ec-sp-002","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'big5000'))));
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-0000000000ff';
select is((select count(*)::int from public.member_coupons), 0, '[21.2][AC-3] a member without coupons sees none, and nobody else''s');
reset role;

select is((select array[subtotal, discount, points_used, total] from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o1')),
  array[1280, 100, 120, 1060], '[21.15][AC-1] the coupon applies first, then points, recomputed by the server');
select is((select status || ':' || (order_id = (select (v ->> 'order_id')::uuid from t where k = 'o1'))::text from public.member_coupons
  where id = (select (v #>> '{}')::uuid from t where k = 'welcome100')), 'used:true', '[21.15][AC-1] the coupon is used in the same transaction as the order');
select is((select array[subtotal, discount, total] from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'o2')),
  array[2240, 156, 2084], '[21.15][AC-1] a category coupon only discounts the items in its category');
select is((select v ->> 'code' from t where k = 'again'), 'COUPON_INVALID', '[21.15][AC-3] a used coupon cannot be used on a second order');
select is((select v ->> 'code' from t where k = 'no-main'), 'COUPON_INVALID', '[21.15][AC-2] a coupon with no eligible items is refused');
select is((select v ->> 'code' from t where k = 'expired'), 'COUPON_INVALID', '[21.15][AC-2] an expired coupon is refused');
select is((select v ->> 'message' from t where k = 'below'), '這張優惠券要消費滿 NT$5000 才能使用', '[21.15][AC-2] the threshold is checked by the server');
select is((select v ->> 'code' from t where k = 'stranger'), 'COUPON_INVALID', '[21.15][AC-2] another member''s coupon is refused');
select is((select count(*)::int from public.orders where member_id = '22222222-0000-4000-8000-000000000001'), 2,
  '[21.15][AC-2] refused coupons create no order');
select throws_ok($$ update public.orders set discount = discount + 1 where discount > 0 $$, '23514', null,
  '[21.15][AC-1] the database refuses a total that does not match the discount');

-- Cancelling gives the coupon back once; the 24-hour job does the same.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'o1'));
select public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'o1'));
reset role;
select is((select status from public.member_coupons where id = (select (v #>> '{}')::uuid from t where k = 'welcome100')), 'available',
  '[21.15][AC-3] cancelling the order gives the coupon back');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o3', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false,
  jsonb_build_object('member_coupon_id', (select v #>> '{}' from t where k = 'welcome100'))));
reset role;
select is((select v ->> 'ok' from t where k = 'o3'), 'true', '[21.15][AC-3] a returned coupon can be used again, once');
update public.orders set expires_at = now() - interval '1 minute' where id = (select (v ->> 'order_id')::uuid from t where k = 'o2');
select is(public.release_expired(), 1, '[21.15][AC-3] the unpaid order is released');
select is(public.release_expired(), 0, '[21.15][AC-3] a rerun releases nothing more');
select is((select status from public.member_coupons where id = (select (v #>> '{}')::uuid from t where k = 'main90')), 'available',
  '[21.15][AC-3] the released order gives its coupon back');

-- Admins hand out coupons; each member gets one at most once.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.issue_coupon('{"code":"X1","title":"x","kind":"amount","value":10,"ends_at":"2099-01-01"}') $$, '42501', null,
  '[21.2][AC-3] store staff cannot hand out coupons');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.issue_coupon('{"code":"newyear200","title":"新春 NT$200","kind":"amount","value":200,"min_subtotal":"2000","ends_at":"2099-01-01"}') ->> 'issued',
  '1', '[21.2][AC-1] an admin hands a coupon to every customer');
select is(public.issue_coupon('{"code":"NEWYEAR200","title":"新春 NT$200","kind":"amount","value":200,"min_subtotal":"2000","ends_at":"2099-01-01"}') ->> 'issued',
  '0', '[21.2][AC-1] handing it out again gives nobody a second one');

-- A code names one coupon: other terms under the same code are refused, not dropped.
select is(public.issue_coupon('{"code":"newyear200","title":"新春 NT$200","kind":"amount","value":300,"min_subtotal":"2000","ends_at":"2099-01-01"}') ->> 'message',
  '代碼 NEWYEAR200 已經用在另一張券「新春 NT$200」，內容和這次填的不同。請換一個代碼；要補發原本的券，請填相同的內容。',
  '[21.2][AC-1] a used code with another discount is refused with the reason');
select is((select array_agg(public.issue_coupon('{"code":"NEWYEAR200","title":"新春 NT$200","kind":"amount","value":200,"min_subtotal":"2000","ends_at":"2099-01-01"}'::jsonb || x) ->> 'ok')
  from unnest(array['{"title":"x"}', '{"kind":"percent","value":10}', '{"max_discount":50}', '{"min_subtotal":""}', '{"category":"主菜"}', '{"ends_at":"2099-01-02"}']::jsonb[]) x),
  array_fill('false'::text, array[6]), '[21.2][AC-1] every other term counts: title, kind, cap, threshold, category and end date');
select is(public.issue_coupon('{"code":"AUTUMN50","title":"冬季回饋","kind":"amount","value":80,"ends_at":"2099-01-01"}') ->> 'ok',
  'false', '[21.2][AC-1] an expired coupon''s code cannot come back with new terms');
reset role;
select is((select array[value, min_subtotal] from public.coupons where code = 'NEWYEAR200'), array[200, 2000],
  '[21.2][AC-1] a refused issue leaves the coupon as it was');
select is((select count(*)::int from public.member_coupons mc join public.coupons c on c.id = mc.coupon_id where c.code = 'NEWYEAR200'), 1,
  '[21.2][AC-1] and hands nothing out');

-- The same terms still reach a member who joined later; the end date is a Taipei day, not a moment.
update public.members set role = 'customer' where id = '22222222-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
select is(public.issue_coupon('{"code":"NEWYEAR200","title":"新春 NT$200","kind":"amount","value":200,"min_subtotal":"2000","ends_at":"2099-01-01T23:59:59+08:00"}') ->> 'issued',
  '1', '[21.2][AC-1] the same terms hand the coupon to members who do not have it yet');
reset role;

select * from finish();
rollback;
