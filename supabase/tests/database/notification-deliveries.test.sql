-- 4.1 (#44): the LINE copy of each notification is queued once, retried with backoff, and retried by staff.
begin;
select plan(19);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated, service_role;

update public.members set line_user_id = 'U-test-xiaomei' where id = '22222222-0000-4000-8000-000000000001';
insert into public.notifications (id, member_id, kind) values
  ('44444444-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'points_expiring'),
  ('44444444-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'points_expiring');
insert into t select 'd1', to_jsonb(id) from public.notification_deliveries where notification_id = '44444444-0000-4000-8000-000000000001';

select is((select count(*)::int from public.notification_deliveries where notification_id = '44444444-0000-4000-8000-000000000001'), 1,
  '[4.1][AC-1] each notification queues one LINE delivery');
select is((select status || ':' || last_error from public.notification_deliveries where notification_id = '44444444-0000-4000-8000-000000000002'),
  'skipped:會員尚未連結 LINE', '[4.1][AC-2] without LINE the delivery is skipped with the reason, and the notification stays');

set local role service_role;
insert into t select 'c1', to_jsonb(c) from public.claim_notification_deliveries(50, now()) c;
select is((select count(*)::int from public.claim_notification_deliveries(50, now())), 0, '[4.1][AC-2] a claimed delivery is not handed out twice');
reset role;
select is((select v ->> 'line_user_id' from t where k = 'c1'), 'U-test-xiaomei', '[4.1][AC-1] the sender gets the member''s LINE id');
select is((select (v ->> 'attempts')::int from t where k = 'c1'), 1, '[4.1][AC-2] the claim counts as the first attempt');

-- Failures back off 5, 30 and 120 minutes, then stop.
set local role service_role;
select is(public.record_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1'), 'failed', 'LINE 回應 500', now()), 'pending',
  '[4.1][AC-2] the first failure is retried');
reset role;
select is((select next_attempt_at from public.notification_deliveries where id = (select (v #>> '{}')::uuid from t where k = 'd1')),
  now() + interval '5 minutes', '[4.1][AC-2] the first retry is 5 minutes later');
set local role service_role;
select is((select count(*)::int from public.claim_notification_deliveries(50, now() + interval '4 minutes')), 0, '[4.1][AC-2] not before the retry time');
select is((select attempts from public.claim_notification_deliveries(50, now() + interval '6 minutes')), 2, '[4.1][AC-2] the retry is the second attempt');
select is(public.record_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1'), 'failed', 'LINE 回應 500', now() + interval '6 minutes'), 'pending',
  '[4.1][AC-2] the second failure is retried');
select is((select attempts from public.claim_notification_deliveries(50, now() + interval '40 minutes')), 3, '[4.1][AC-2] third attempt after 30 minutes');
select public.record_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1'), 'failed', 'LINE 回應 500', now() + interval '40 minutes');
select is((select attempts from public.claim_notification_deliveries(50, now() + interval '3 hours')), 4, '[4.1][AC-2] fourth attempt after 120 minutes');
select is(public.record_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1'), 'failed', 'LINE 回應 500', now() + interval '3 hours'), 'failed',
  '[4.1][AC-2] the fourth failure stops and keeps the reason');
select is(public.record_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1'), 'sent', null, now() + interval '3 hours'), 'failed',
  '[4.1][AC-2] a late report changes nothing');
reset role;

-- Staff retry; customers cannot.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok(format('select public.retry_notification_delivery(%L)', (select v #>> '{}' from t where k = 'd1')), '42501', null,
  '[4.1][AC-3] a customer cannot retry deliveries');
select is((select count(*)::int from public.notification_deliveries), 0, '[4.1][AC-3] a customer cannot read delivery records');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is(public.retry_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1')) ->> 'ok', 'true', '[4.1][AC-2] staff can retry a failed delivery');
select is((select count(*)::int from public.notifications where member_id = '22222222-0000-4000-8000-000000000001'), 0,
  '[4.1][AC-3] nobody else can read a member''s notifications');
reset role;
set local role service_role;
select public.claim_notification_deliveries(50, now());
select is(public.record_notification_delivery((select (v #>> '{}')::uuid from t where k = 'd1'), 'sent', null, now()), 'sent',
  '[4.1][AC-2] the retried delivery is sent once');
reset role;

select * from finish();
rollback;
