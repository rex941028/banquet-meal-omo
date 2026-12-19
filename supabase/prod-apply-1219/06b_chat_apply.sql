-- 正式套用：20261219070000_chat_turns（AI 客服聊天機器人第一版）。跟部署聊天機器人 PR 的網站版本排在同一段時間。
-- 只新增 chat_turns 表和兩個函式，不改既有資料。
begin;

-- 22.1/22.3/22.10/22.12: AI customer service ("小約") conversation log, version 1 (Tier 0, no model).
-- One row per question and answer. Text is masked for personal data before it is sent here
-- (lib/chat/security.ts maskPii). Rows are never updated except to mark a follow-up done.

create table public.chat_turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  member_id uuid references public.members (id) on delete set null,
  question text not null check (char_length(question) <= 2000),
  answer text not null check (char_length(answer) <= 4000),
  intent text not null,
  tier smallint not null check (tier between 0 and 3),
  needs_followup boolean not null default false,
  latency_ms integer check (latency_ms >= 0),
  followed_up_at timestamptz,
  followed_up_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);

create index chat_turns_created_idx on public.chat_turns (created_at desc);
create index chat_turns_followup_idx on public.chat_turns (created_at desc) where needs_followup and followed_up_at is null;
create index chat_turns_session_idx on public.chat_turns (session_id, created_at);

alter table public.chat_turns enable row level security;

-- Staff read every conversation; a member reads only their own. No insert/update policies:
-- writes go through the functions below.
create policy chat_turns_staff_read on public.chat_turns for select using (public.is_staff());
create policy chat_turns_own_read on public.chat_turns for select using (member_id = auth.uid());

-- Only the server writes the log: /api/chat rate-limits each visitor, resolves the signed-in
-- member from the session cookie and calls this with the service role. It is not granted to
-- anon or authenticated, so the public anon key cannot bypass the app's rate limit.
create or replace function public.log_chat_turn(
  p_session uuid,
  p_member uuid,
  p_question text,
  p_answer text,
  p_intent text,
  p_tier integer,
  p_needs_followup boolean,
  p_latency_ms integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.chat_turns (session_id, member_id, question, answer, intent, tier, needs_followup, latency_ms)
  values (
    p_session,
    p_member,
    left(coalesce(p_question, ''), 2000),
    left(coalesce(p_answer, ''), 4000),
    left(coalesce(p_intent, 'unknown'), 40),
    greatest(0, least(3, coalesce(p_tier, 0))),
    coalesce(p_needs_followup, false),
    greatest(0, coalesce(p_latency_ms, 0))
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.mark_chat_followed_up(p_turn uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  update public.chat_turns
     set followed_up_at = now(), followed_up_by = auth.uid()
   where id = p_turn and followed_up_at is null;
  return found;
end;
$$;

revoke execute on function public.log_chat_turn(uuid, uuid, text, text, text, integer, boolean, integer) from public, anon, authenticated;
revoke execute on function public.mark_chat_followed_up(uuid) from public, anon;
grant execute on function public.log_chat_turn(uuid, uuid, text, text, text, integer, boolean, integer) to service_role;
grant execute on function public.mark_chat_followed_up(uuid) to authenticated;

do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name)
    values ('20261219070000', 'chat_turns')
    on conflict (version) do nothing;
  end if;
end $$;

commit;
