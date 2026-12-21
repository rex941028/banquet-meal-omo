-- 12.10 (#45): traceability records per product lot, saved by admins and read by anyone only once published.
begin;
select plan(16);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, anon;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000003';
insert into t values ('ok', public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"hxm-s01","origin":"屏東東港","supplier":"東港海產行",
  "received_on":"2026-12-01","allergens":["甲殼類"," 大豆 ",""],"published":true,
  "document_path":"p/HXM-S01/a.pdf","document_name":"檢驗報告.pdf","document_type":"application/pdf"}'));
insert into t values ('draft', public.save_trace_record('{"product_slug":"ec-sp-003","lot_no":"EC-SP-003-S01","origin":"雲林","supplier":"雲林雞場",
  "received_on":"2026-12-02","published":false,"document_path":"p/EC/b.png","document_name":"b.png","document_type":"image/png"}'));
insert into t values ('no-lot', public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"NOPE-1","origin":"x","supplier":"y",
  "received_on":"2026-12-01","document_path":"p/x.pdf","document_name":"x.pdf","document_type":"application/pdf"}'));
insert into t values ('other-lot', public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"EC-SP-003-S01","origin":"x","supplier":"y",
  "received_on":"2026-12-01","document_path":"p/x.pdf","document_name":"x.pdf","document_type":"application/pdf"}'));
insert into t values ('no-product', public.save_trace_record('{"product_slug":"nope","lot_no":"HXM-S01","origin":"x","supplier":"y","received_on":"2026-12-01"}'));
insert into t values ('no-doc', public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"HXM-A01","origin":"x","supplier":"y","received_on":"2026-12-01"}'));
insert into t values ('future', public.save_trace_record(jsonb_build_object('product_slug', 'hong-xun-mi-gao', 'lot_no', 'HXM-A01', 'origin', 'x',
  'supplier', 'y', 'received_on', ((now() at time zone 'Asia/Taipei')::date + 2)::text, 'document_path', 'p/x.pdf', 'document_name', 'x.pdf', 'document_type', 'application/pdf')));
-- Updating without a new file keeps the certificate; a new file reports the old one for removal.
insert into t values ('update', public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"HXM-S01","origin":"屏東東港","supplier":"東港海產行",
  "received_on":"2026-12-01","allergens":["甲殼類","大豆"],"published":true}'));
insert into t values ('replace', public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"HXM-S01","origin":"屏東東港","supplier":"東港海產行",
  "received_on":"2026-12-01","allergens":["甲殼類","大豆"],"published":true,"document_path":"p/HXM-S01/c.pdf","document_name":"新報告.pdf","document_type":"application/pdf"}'));
reset role;

select is((select v ->> 'ok' from t where k = 'ok'), 'true', '[12.10][AC-1] an admin saves a record for a product lot');
select is((select array[lot_no, origin, supplier, received_on::text, array_to_string(allergens, ',')] from public.trace_records
  where id = (select (v ->> 'id')::uuid from t where k = 'ok')), array['HXM-S01', '屏東東港', '東港海產行', '2026-12-01', '甲殼類,大豆'],
  '[12.10][AC-1] origin, supplier, receiving date and allergens are kept with the lot');
select is((select v ->> 'code' from t where k = 'no-lot'), 'LOT_NOT_FOUND', '[12.10][AC-2] a lot that does not exist is refused');
select is((select v ->> 'code' from t where k = 'other-lot'), 'LOT_NOT_FOUND', '[12.10][AC-2] a lot of another product is refused');
select is((select v ->> 'code' from t where k = 'no-product'), 'PRODUCT_NOT_FOUND', '[12.10][AC-2] an unknown product is refused');
select is((select v ->> 'code' from t where k = 'no-doc'), 'DOCUMENT_REQUIRED', '[12.10][AC-2] a new record needs its certificate');
select is((select v ->> 'code' from t where k = 'future'), 'INVALID', '[12.10][AC-2] a receiving date in the future is refused');
select is((select count(*)::int from public.trace_records), 2, '[12.10][AC-2] refused records leave nothing behind');
select is((select v ->> 'replaced_path' from t where k = 'update'), null, '[12.10][AC-1] updating without a new file keeps the certificate');
select is((select v ->> 'replaced_path' from t where k = 'replace'), 'p/HXM-S01/a.pdf', '[12.10][AC-2] a new file reports the old one for removal');
select is((select document_name from public.trace_records where lot_no = 'HXM-S01'), '新報告.pdf', '[12.10][AC-1] the new certificate is linked');

-- Customers (and guests) see only published records.
set local request.jwt.claim.sub = '';
set local role anon;
select is((select count(*)::int from public.trace_records), 1, '[12.10][AC-3] guests see published records only');
select is((select lot_no from public.trace_records), 'HXM-S01', '[12.10][AC-3] the published record is the exact lot');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select throws_ok($$ select public.save_trace_record('{"product_slug":"hong-xun-mi-gao","lot_no":"HXM-S01"}') $$, '42501', null,
  '[12.10][AC-3] store staff cannot change traceability records');
reset role;
set local request.jwt.claim.sub = '';
set local role anon;
update public.trace_records set origin = 'x';
reset role;
select is((select count(*)::int from public.trace_records where origin = 'x'), 0, '[12.10][AC-3] guests cannot edit records');
select ok((select not public from storage.buckets where id = 'trace-docs'), '[12.10][AC-3] certificates live in a private bucket');

select * from finish();
rollback;
