-- 12.19: legal food information columns and the on-sale check.
begin;
select plan(6);

select has_column('public', 'products', 'food_business_reg_no', '[12.19][AC-1] products carry the food business registration number');
select is(
  (select count(*)::int from public.products p where p.is_active and cardinality(public.product_label_missing(p)) > 0),
  0, '[12.19][AC-1] every product on sale has all legal fields filled');
select is(
  (select public.product_label_missing(p) from public.products p where slug = 'wu-liu-ju'),
  array['淨重', '保存方式', '有效期限'], '[12.19][AC-2] the draft demo dish lists exactly the fields it is missing');

update public.products set diet_type = '', food_business_reg_no = '  ' where slug = 'ec-sp-001';
select is(
  (select public.product_label_missing(p) from public.products p where slug = 'ec-sp-001'),
  array['葷素', '食品業者登錄字號'], '[12.19][AC-2] empty or blank legal fields are reported in label order');
select throws_ok(
  $$ update public.products set diet_type = '素' where slug = 'ec-sp-001' $$,
  '23514', null, '[12.19][AC-1] diet type only accepts the four labelled values');

select is(
  (select additives from public.products where slug = 'ec-sp-002'),
  array['無'], '[12.19][AC-3] a product without additives stores 「無」');

select * from finish();
rollback;
