-- 4.1 (#44): every notification is also sent by LINE when the member has linked
-- LINE, with the result kept and failed sends retried. Rules mirror
-- lib/notifications/delivery.ts; change both together.
--   * The notification itself stays the source of truth (once per event, by the
--     existing unique indexes); a delivery row is queued for it exactly once.
--   * No LINE linked: the delivery is skipped with the reason, the notification
--     and the wallet still have everything.
--   * A failed send is retried after 5, 30 and 120 minutes; after the 4th failed
--     attempt it stops and waits for staff to press 重試.
--   * The sender claims due rows with skip locked, so two cron runs never send
--     the same row twice at once.

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  channel text not null default 'line' check (channel in ('line')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  next_attempt_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (notification_id, channel)
);
create index notification_deliveries_due_idx on public.notification_deliveries (next_attempt_at) where status = 'pending';
alter table public.notification_deliveries enable row level security;
create policy notification_deliveries_staff_read on public.notification_deliveries for select using (public.is_staff());

create or replace function public._queue_notification_delivery()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notification_deliveries (notification_id, status, last_error, next_attempt_at)
    select new.id,
      case when m.line_user_id is null then 'skipped' else 'pending' end,
      case when m.line_user_id is null then '會員尚未連結 LINE' end,
      case when m.line_user_id is null then null else now() end
    from public.members m where m.id = new.member_id
  on conflict (notification_id, channel) do nothing;
  return new;
end;
$$;

create trigger notifications_queue_delivery
  after insert on public.notifications
  for each row execute function public._queue_notification_delivery();

-- The sender takes due rows; each claim counts as an attempt and leases the row
-- for 10 minutes in case the sender dies before reporting back.
create or replace function public.claim_notification_deliveries(p_limit integer default 50, p_now timestamptz default now())
returns table (id uuid, kind text, line_user_id text, order_id uuid, order_number text, attempts integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select d.id from public.notification_deliveries d
    where d.status = 'pending' and d.next_attempt_at <= p_now
    order by d.next_attempt_at
    limit greatest(p_limit, 0)
    for update skip locked
  )
  update public.notification_deliveries d
    set attempts = d.attempts + 1, next_attempt_at = p_now + interval '10 minutes'
  from due, public.notifications n
  join public.members m on m.id = n.member_id
  left join public.orders o on o.id = n.order_id
  where d.id = due.id and n.id = d.notification_id
  returning d.id, n.kind, m.line_user_id, n.order_id, o.number, d.attempts;
end;
$$;

-- The sender reports back. Only a row still pending changes, so a late or
-- repeated report does nothing.
create or replace function public.record_notification_delivery(p_id uuid, p_status text, p_error text default null, p_now timestamptz default now())
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.notification_deliveries%rowtype;
  v_delays integer[] := array[5, 30, 120];
begin
  if p_status not in ('sent', 'failed', 'skipped') then raise exception 'bad status %', p_status; end if;
  select * into v_row from public.notification_deliveries where id = p_id for update;
  if not found or v_row.status <> 'pending' then return coalesce(v_row.status, 'not_found'); end if;
  if p_status = 'sent' then
    update public.notification_deliveries set status = 'sent', sent_at = p_now, last_error = null, next_attempt_at = null where id = p_id;
    return 'sent';
  elsif p_status = 'skipped' then
    update public.notification_deliveries set status = 'skipped', last_error = p_error, next_attempt_at = null where id = p_id;
    return 'skipped';
  elsif v_row.attempts > array_length(v_delays, 1) then
    update public.notification_deliveries set status = 'failed', last_error = p_error, next_attempt_at = null where id = p_id;
    return 'failed';
  else
    update public.notification_deliveries
      set last_error = p_error, next_attempt_at = p_now + make_interval(mins => v_delays[greatest(v_row.attempts, 1)])
      where id = p_id;
    return 'pending';
  end if;
end;
$$;

-- Staff press 重試 on a failed or skipped delivery: it starts over with fresh attempts.
create or replace function public.retry_notification_delivery(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select status into v_status from public.notification_deliveries where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND'); end if;
  if v_status = 'pending' then return jsonb_build_object('ok', true, 'already', true); end if;
  if v_status = 'sent' then return jsonb_build_object('ok', false, 'reason', 'ALREADY_SENT'); end if;
  update public.notification_deliveries set status = 'pending', attempts = 0, next_attempt_at = now() where id = p_id;
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke execute on function public._queue_notification_delivery() from public, anon, authenticated;
revoke execute on function public.claim_notification_deliveries(integer, timestamptz) from public, anon, authenticated;
revoke execute on function public.record_notification_delivery(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_notification_deliveries(integer, timestamptz) to service_role;
grant execute on function public.record_notification_delivery(uuid, text, text, timestamptz) to service_role;
revoke execute on function public.retry_notification_delivery(uuid) from public, anon;
grant execute on function public.retry_notification_delivery(uuid) to authenticated;
