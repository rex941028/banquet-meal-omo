-- US-07.1–07.3 (#31–#33): gift box requests checked by the database; no online payment.
begin;
select plan(13);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to anon, authenticated;

create temp table d on commit drop as select ((now() at time zone 'Asia/Taipei')::date + 10)::text as ok_day,
  ((now() at time zone 'Asia/Taipei')::date + 3)::text as soon, ((now() at time zone 'Asia/Taipei')::date + 200)::text as far;
grant all on d to anon, authenticated;

select is((select count(*)::int from public.gift_box_settings), 3, '[US-07.1][AC-1] the three gift boxes are offered in bulk');
-- One box loses its net weight (incomplete label).
update public.products set net_weight_g = null where slug = 'ec-bakery-003';

set local request.jwt.claim.sub = '';
set local role anon;
insert into t values ('ok', public.submit_gift_request(jsonb_build_object('request_key', 'key-ok-0001', 'product_slug', 'ec-bakery-001', 'qty', '30',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111', 'note', '附小卡')));
insert into t values ('again', public.submit_gift_request(jsonb_build_object('request_key', 'key-ok-0001', 'product_slug', 'ec-bakery-001', 'qty', '30',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('low', public.submit_gift_request(jsonb_build_object('request_key', 'key-low-0001', 'product_slug', 'ec-bakery-001', 'qty', '5',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('frac', public.submit_gift_request(jsonb_build_object('request_key', 'key-frac-001', 'product_slug', 'ec-bakery-001', 'qty', '25.5',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('high', public.submit_gift_request(jsonb_build_object('request_key', 'key-high-001', 'product_slug', 'ec-bakery-001', 'qty', '500',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('soon', public.submit_gift_request(jsonb_build_object('request_key', 'key-soon-001', 'product_slug', 'ec-bakery-001', 'qty', '30',
  'wanted_on', (select soon from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('far', public.submit_gift_request(jsonb_build_object('request_key', 'key-far-0001', 'product_slug', 'ec-bakery-001', 'qty', '30',
  'wanted_on', (select far from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('contact', public.submit_gift_request(jsonb_build_object('request_key', 'key-ct-00001', 'product_slug', 'ec-bakery-001', 'qty', '30',
  'wanted_on', (select ok_day from d), 'contact_name', '', 'contact_phone', '12345')));
insert into t values ('label', public.submit_gift_request(jsonb_build_object('request_key', 'key-lb-00001', 'product_slug', 'ec-bakery-003', 'qty', '30',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
insert into t values ('not-gift', public.submit_gift_request(jsonb_build_object('request_key', 'key-ng-00001', 'product_slug', 'dong-po-rou', 'qty', '30',
  'wanted_on', (select ok_day from d), 'contact_name', '林小姐', 'contact_phone', '0912000111')));
select is((select count(*)::int from public.gift_requests), 0, '[US-07.3][AC-1] guests cannot read requests');
reset role;

select ok((select v ->> 'ok' = 'true' and v ->> 'number' like 'GB%' and (v ->> 'subtotal')::int = 30 * 580 from t where k = 'ok'),
  '[US-07.3][AC-1] the request gets a number and an integer subtotal, without payment');
select is((select status from public.gift_requests where number = (select v ->> 'number' from t where k = 'ok')), 'pending',
  '[US-07.3][AC-1] the request waits for the venue to confirm');
select is((select array[v ->> 'already', v ->> 'number'] from t where k = 'again'), array['true', (select v ->> 'number' from t where k = 'ok')],
  '[US-07.3][AC-3] submitting the same form again returns the same request');
select is((select v ->> 'code' from t where k = 'low'), 'QTY_TOO_LOW', '[US-07.2][AC-2] fewer than the minimum is refused');
select is((select v ->> 'code' from t where k = 'frac'), 'QTY_TOO_LOW', '[US-07.2][AC-2] a quantity that is not a whole number is refused');
select is((select v ->> 'code' from t where k = 'high'), 'QTY_TOO_HIGH', '[US-07.2][AC-3] more than the venue can supply is refused with the limit');
select is(array[(select v ->> 'code' from t where k = 'soon'), (select v ->> 'code' from t where k = 'far')], array['DATE_INVALID', 'DATE_INVALID'],
  '[US-07.3][AC-2] a date inside the lead time or too far ahead is refused');
select is((select v ->> 'code' from t where k = 'contact'), 'CONTACT_REQUIRED', '[US-07.3][AC-3] missing contact details are refused');
select is((select v ->> 'code' from t where k = 'label'), 'LABEL_INCOMPLETE', '[US-07.1][AC-2] a box with an incomplete label cannot be ordered');
select is((select v ->> 'code' from t where k = 'not-gift'), 'NOT_AVAILABLE', '[US-07.1][AC-3] a product that is not a gift box cannot be ordered');
select is((select count(*)::int from public.gift_requests), 1, '[US-07.2][AC-2] refused requests create nothing');

select * from finish();
rollback;
