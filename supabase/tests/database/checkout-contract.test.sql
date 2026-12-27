-- Keep the public checkout contract stable across helper extractions.
begin;
select plan(5);

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.place_order('[]', false, '{"slot_id":"bad"}'),
  '{"ok":false,"code":"EMPTY_CART","message":"購物車是空的"}'::jsonb,
  'empty cart takes precedence over options');
select is(public.place_order('[{"slug":"missing","qty":1}]', false, '{"slot_id":"bad","member_coupon_id":"bad"}'),
  '{"ok":false,"code":"SLOT_INVALID","message":"請重新選擇取貨時段"}'::jsonb,
  'slot takes precedence over coupon and stock');
select is(public.place_order('[{"slug":"missing","qty":1}]', false, '{"member_coupon_id":"bad"}'),
  '{"ok":false,"code":"COUPON_INVALID","message":"找不到這張優惠券"}'::jsonb,
  'coupon takes precedence over stock');
select is(public.place_order('[{"slug":"missing","qty":1}]', false, '{}'),
  '{"ok":false,"code":"PRODUCT_UNAVAILABLE","message":"有商品已下架，請回購物車確認","slug":"missing"}'::jsonb,
  'the rejected product slug is preserved');
reset role;

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'checkout_private' and (has_function_privilege('anon', p.oid, 'execute')
    or has_function_privilege('authenticated', p.oid, 'execute') or p.prosecdef)),
  0, 'checkout helpers have no client grants or definer privileges');

select * from finish();
rollback;
