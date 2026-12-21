-- 11.10 (#43): the e-invoice choice is checked by the database and stored with the order.
begin;
select plan(9);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('bad-tax', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false, '{"invoice":{"type":"company","value":"12345678"}}'));
insert into t values ('bad-mobile', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false, '{"invoice":{"type":"mobile","value":"ABC1234"}}'));
insert into t values ('mobile', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false, '{"invoice":{"type":"mobile","value":"/abc1234"}}'));
insert into t values ('company', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false, '{"invoice":{"type":"company","value":"04595257"}}'));
insert into t values ('donation', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false, '{"invoice":{"type":"donation","value":"25885"}}'));
insert into t values ('plain', public.place_order('[{"slug":"ec-sp-003","qty":1}]', false));
reset role;

select is((select v ->> 'code' from t where k = 'bad-tax'), 'INVALID_INVOICE', '[11.10][AC-2] a business ID that fails the checksum is refused');
select is((select v ->> 'code' from t where k = 'bad-mobile'), 'INVALID_INVOICE', '[11.10][AC-2] a mobile barcode without "/" is refused');
select is((select count(*)::int from public.orders where member_id = '22222222-0000-4000-8000-000000000001'), 4,
  '[11.10][AC-2] refused invoices create no order');
select is((select invoice_carrier from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'mobile')), '/ABC1234',
  '[11.10][AC-1] the mobile barcode is saved, upper-cased');
select is((select invoice_tax_id from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'company')), '04595257',
  '[11.10][AC-1] the business ID is saved');
select ok((select invoice_type = 'donation' and invoice_donation_code = '25885' and invoice_carrier is null and invoice_tax_id is null
  from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'donation')),
  '[11.10][AC-3] a donation keeps only the donation code');
select is((select invoice_type from public.orders where id = (select (v ->> 'order_id')::uuid from t where k = 'plain')), 'member',
  '[11.10][AC-1] without a choice the member carrier is used');
select throws_ok($$ update public.orders set invoice_type = 'donation', invoice_donation_code = '25885'
  where invoice_type = 'mobile' $$, '23514', null, '[11.10][AC-3] the database refuses a donation that still carries a mobile barcode');
set local role anon;
select throws_ok($$ select public.place_order('[{"slug":"ec-sp-003","qty":1}]', false, '{}') $$, '42501', null,
  '[11.10][AC-1] guests cannot call place_order');
reset role;

select * from finish();
rollback;
