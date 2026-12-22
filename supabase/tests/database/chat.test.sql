-- 22.1 / 22.3 / 22.10: the chat log is written only by the server (service role) and read only by staff or its owner.
begin;
select plan(9);

-- The public anon key and signed-in members cannot write the log directly, so the app's rate limit cannot be bypassed.
set local role anon;
set local request.jwt.claim.sub = '';
select throws_ok(
  $$ select public.log_chat_turn('aaaaaaaa-0000-4000-8000-000000000001', null, '可以宅配嗎', '目前只提供門市自取', 'faq', 0, false, 12) $$,
  '42501', null, '[22.1][AC-3] anon cannot call log_chat_turn directly');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select throws_ok(
  $$ select public.log_chat_turn('aaaaaaaa-0000-4000-8000-000000000001', null, 'x', 'y', 'faq', 0, false, 1) $$,
  '42501', null, '[22.1][AC-3] a member cannot call log_chat_turn directly');

-- The server logs a guest turn and a member's handoff.
reset role;
set local role service_role;
select lives_ok(
  $$ select public.log_chat_turn('aaaaaaaa-0000-4000-8000-000000000001', null, '可以宅配嗎', '目前只提供門市自取', 'faq', 0, false, 12) $$,
  '[22.1][AC-1] the server logs a guest turn');
select lives_ok(
  $$ select public.log_chat_turn('aaaaaaaa-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', '東西壞掉了', '請加 LINE', 'handoff', 3, true, 8) $$,
  '[22.3][AC-3] the server logs a member''s handoff turn for follow-up');

reset role;
set local role anon;
set local request.jwt.claim.sub = '';
select is((select count(*)::int from public.chat_turns), 0, '[22.10][AC-2] anon cannot read the chat log');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
select is((select count(*)::int from public.chat_turns), 1, '[22.10][AC-2] a member reads only their own turns');
select throws_ok(
  $$ select public.mark_chat_followed_up((select id from public.chat_turns limit 1)) $$,
  '42501', null, '[22.3][AC-3] a customer cannot close a follow-up');

-- Staff see the whole log and close the follow-up once.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
select is((select count(*)::int from public.chat_turns where needs_followup and followed_up_at is null), 1,
          '[22.3][AC-3] staff see the open follow-up');
select is(
  (select public.mark_chat_followed_up(id) from public.chat_turns where needs_followup limit 1),
  true, '[22.3][AC-3] staff can mark it followed up');

select * from finish();
rollback;
