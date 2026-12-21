-- US-11.1: the terms version each order agreed to at checkout.
begin;
select plan(6);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

-- 小美 places an order, then records the version she ticked at checkout.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('o', public.place_order('[{"slug":"ec-sp-002","qty":1}]', false));
reset role;
insert into t select 'oid', to_jsonb((v ->> 'order_id')::uuid) from t where k = 'o';

-- Someone else cannot record or rewrite her consent.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.record_terms_consent((select (v #>> '{}')::uuid from t where k = 'oid'), '2026-12-19'), false,
  '[US-11.1][AC-3] another member cannot record consent on the order');
reset role;
set local role anon;
set local request.jwt.claim.sub = '';
select throws_ok(
  $$ select public.record_terms_consent('00000000-0000-4000-8000-000000000000', '2026-12-19') $$,
  '42501', null, '[US-11.1][AC-3] anon cannot call record_terms_consent');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.record_terms_consent((select (v #>> '{}')::uuid from t where k = 'oid'), '2026-12-19'), true,
  '[US-11.1][AC-3] the order''s member records the version agreed to');
select is(public.record_terms_consent((select (v #>> '{}')::uuid from t where k = 'oid'), '2027-01-01'), false,
  '[US-11.1][AC-3] a later version cannot overwrite the one agreed to');
reset role;
select is((select terms_version from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), '2026-12-19',
  '[US-11.1][AC-3] the order keeps the original version');
select isnt((select terms_accepted_at from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'oid')), null,
  '[US-11.1][AC-3] the time of agreement is recorded');

select * from finish();
rollback;
