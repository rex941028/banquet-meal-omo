-- 31.7 (#18): pickup slots with a quota, booked with the order and moved or given back atomically.
begin;
select plan(20);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

-- Three slots at the venue store: the first, the second (only one place) and the last bookable one, up to 14 days ahead.
insert into t select 's1', to_jsonb(id) from public.pickup_slots where location_id = 'st-hall' order by starts_at limit 1;
insert into t select 's2', to_jsonb(id) from public.pickup_slots where location_id = 'st-hall' order by starts_at offset 1 limit 1;
insert into t select 's3', to_jsonb(id) from public.pickup_slots
  where location_id = 'st-hall' and starts_at <= now() + interval '14 days' order by starts_at desc limit 1;
update public.pickup_slots set capacity = 1 where id = (select (v #>> '{}')::uuid from t where k = 's2');
-- A slot that has already started.
insert into public.pickup_slots (location_id, starts_at, ends_at, capacity) values ('st-hall', now() - interval '1 hour', now() + interval '2 hours', 20);
insert into t select 'past', to_jsonb(id) from public.pickup_slots where location_id = 'st-hall' and starts_at < now();

select ok((select count(*) >= 42 from public.pickup_slots where location_id = 'st-hall' and starts_at > now()),
  '[31.7][AC-1] the store has three slots a day for the next 14 days');
set local role service_role;
select is(public.ensure_pickup_slots(), 0, '[31.7][AC-1] the daily job creates no duplicate slots');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('a', public.place_order('[{"slug":"ec-sp-004","qty":1}]', false,
  jsonb_build_object('slot_id', (select v #>> '{}' from t where k = 's1'))));
insert into t values ('b', public.place_order('[{"slug":"ec-sp-004","qty":1}]', false,
  jsonb_build_object('slot_id', (select v #>> '{}' from t where k = 's2'))));
insert into t values ('c', public.place_order('[{"slug":"ec-sp-004","qty":1}]', false,
  jsonb_build_object('slot_id', (select v #>> '{}' from t where k = 's2'))));
insert into t values ('bad', public.place_order('[{"slug":"ec-sp-004","qty":1}]', false, '{"slot_id":"not-a-uuid"}'));
insert into t values ('started', public.place_order('[{"slug":"ec-sp-004","qty":1}]', false,
  jsonb_build_object('slot_id', (select v #>> '{}' from t where k = 'past'))));
reset role;
insert into t select 'aid', v -> 'order_id' from t where k = 'a';

select is((select pickup_slot_id from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'aid')),
  (select (v #>> '{}')::uuid from t where k = 's1'), '[31.7][AC-1] the order keeps the chosen slot');
select is((select booked from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's1')), 1,
  '[31.7][AC-1] the slot booking goes up with the order');
select is((select v ->> 'code' from t where k = 'c'), 'SLOT_FULL', '[31.7][AC-2] a full slot is refused');
select is((select count(*)::int from public.orders where member_id = '22222222-0000-4000-8000-000000000001'), 2,
  '[31.7][AC-2] a refused slot creates no order and holds no stock');
select is((select booked from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's2')), 1,
  '[31.7][AC-2] the slot is never booked past its quota');
select is((select v ->> 'code' from t where k = 'bad'), 'SLOT_INVALID', '[31.7][AC-2] a malformed slot is refused');
select is((select v ->> 'code' from t where k = 'started'), 'SLOT_INVALID', '[31.7][AC-2] a slot that has started cannot be chosen');
select throws_ok($$ update public.pickup_slots set booked = capacity + 1 $$, '23514', null,
  '[31.7][AC-2] the database refuses bookings past the quota');

-- Moving the order.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('to-full', public.reschedule_pickup((select (v #>> '{}')::uuid from t where k = 'aid'), (select (v #>> '{}')::uuid from t where k = 's2')));
insert into t values ('to-last', public.reschedule_pickup((select (v #>> '{}')::uuid from t where k = 'aid'), (select (v #>> '{}')::uuid from t where k = 's3')));
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
insert into t values ('stranger', public.reschedule_pickup((select (v #>> '{}')::uuid from t where k = 'aid'), (select (v #>> '{}')::uuid from t where k = 's1')));
reset role;

select is((select v ->> 'reason' from t where k = 'to-full'), 'SLOT_FULL', '[31.7][AC-3] cannot move into a full slot');
select is((select v ->> 'ok' from t where k = 'to-last'), 'true', '[31.7][AC-3] can move into a slot with room');
select is((select array[(select booked from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's1')),
  (select booked from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's3'))]), array[0, 1],
  '[31.7][AC-3] the booking moves from the old slot to the new one');
select is((select v ->> 'reason' from t where k = 'stranger'), 'NOT_FOUND', '[31.7][AC-3] another member cannot move the order');

-- After payment the deadline covers the chosen day, and moving stops once it has passed.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select public.confirm_payment((select (v #>> '{}')::uuid from t where k = 'aid'), 2680);
reset role;
select is((select pickup_due_at from public.orders where id = (select (v #>> '{}')::uuid from t where k = 'aid')),
  ((((select ends_at from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's3')) - interval '1 second') at time zone 'Asia/Taipei')::date + 1)::timestamp at time zone 'Asia/Taipei',
  '[31.7][AC-1] a slot past the 5-day rule moves the pickup deadline to the end of that day');
update public.orders set pickup_due_at = now() - interval '1 minute' where id = (select (v #>> '{}')::uuid from t where k = 'aid');
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is(public.reschedule_pickup((select (v #>> '{}')::uuid from t where k = 'aid'), (select (v #>> '{}')::uuid from t where k = 's1')) ->> 'reason',
  'NOT_CHANGEABLE', '[31.7][AC-3] the slot cannot change after the pickup deadline');

-- Cancelling gives the place back exactly once.
select public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'b'));
select public.cancel_order((select (v ->> 'order_id')::uuid from t where k = 'b'));
reset role;
select is((select booked from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's2')), 0,
  '[31.7][AC-3] cancelling gives the place back once, even if repeated');

-- The 24-hour transfer job also gives the place back once.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('e', public.place_order('[{"slug":"ec-sp-004","qty":1}]', false,
  jsonb_build_object('slot_id', (select v #>> '{}' from t where k = 's1'))));
reset role;
update public.orders set expires_at = now() - interval '1 minute' where id = (select (v ->> 'order_id')::uuid from t where k = 'e');
select is(public.release_expired(), 1, '[31.7][AC-3] the unpaid order is released');
select is(public.release_expired(), 0, '[31.7][AC-3] a rerun releases nothing more');
select is((select booked from public.pickup_slots where id = (select (v #>> '{}')::uuid from t where k = 's1')), 0,
  '[31.7][AC-3] the released order gives its place back once');

select * from finish();
rollback;
