-- 32.1 (#19) 兌換券: tickets in the member's wallet that store staff scan and
-- redeem at the counter. Rules mirror lib/wallet/wallet.ts; change both together.
--   * Each ticket belongs to one member and has its own code RD + 6 digits,
--     shown as a QR in the wallet (the pickup code is 6 digits, so the store
--     scanner tells them apart).
--   * Usable from starts_at until ends_at; redeemed once, by store staff, in one
--     statement, so two scans cannot both succeed.
--   * Admins hand out a ticket to every customer or to one phone number.
--   * A ticket is a promise at the counter (a small dish, a gift); it does not
--     move stock. Staff hand the item over by hand.

create table public.redemption_tickets (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  code text not null unique check (code ~ '^RD[0-9]{6}$'),
  title text not null check (length(title) between 1 and 40),
  description text not null default '' check (length(description) <= 200),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'available' check (status in ('available', 'used')),
  used_at timestamptz,
  used_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  constraint ticket_period check (ends_at > starts_at),
  constraint ticket_use check ((status = 'used') = (used_at is not null))
);
create index redemption_tickets_member_idx on public.redemption_tickets (member_id);
alter table public.redemption_tickets enable row level security;
-- Reads only; every change goes through issue_ticket and redeem_ticket.
create policy redemption_tickets_own on public.redemption_tickets for select to authenticated
  using (member_id = auth.uid() or public.is_staff());

create or replace function public._new_ticket_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_code text;
begin
  loop
    v_code := 'RD' || lpad((floor(random() * 1000000))::integer::text, 6, '0');
    exit when not exists (select 1 from public.redemption_tickets where code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Admins: p = {title, description, ends_at, starts_at?}; p_phone null = every customer.
create or replace function public.issue_ticket(p jsonb, p_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_desc text := btrim(coalesce(p ->> 'description', ''));
  v_starts timestamptz := coalesce(nullif(p ->> 'starts_at', '')::timestamptz, now());
  v_ends timestamptz := nullif(p ->> 'ends_at', '')::timestamptz;
  v_count integer := 0;
  v_member record;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(v_title) not between 1 and 40 or length(v_desc) > 200 then
    return jsonb_build_object('ok', false, 'message', '名稱 1～40 字、說明最多 200 字');
  end if;
  if v_ends is null or v_ends <= v_starts or v_ends <= now() then
    return jsonb_build_object('ok', false, 'message', '到期時間要晚於現在與開始時間');
  end if;
  for v_member in
    select id from public.members where role = 'customer' and (nullif(btrim(coalesce(p_phone, '')), '') is null or phone = btrim(p_phone))
  loop
    insert into public.redemption_tickets (member_id, code, title, description, starts_at, ends_at)
      values (v_member.id, public._new_ticket_code(), v_title, v_desc, v_starts, v_ends);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'message', '找不到這個手機號碼的會員');
  end if;
  return jsonb_build_object('ok', true, 'issued', v_count);
end;
$$;

-- Store staff look a ticket up (p_commit false) or redeem it (p_commit true).
-- status: ok | already | not_started | expired | not_found.
create or replace function public.redeem_ticket(p_code text, p_commit boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.redemption_tickets%rowtype;
  v_status text;
  v_name text;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_t from public.redemption_tickets where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  v_status := case
    when v_t.status = 'used' then 'already'
    when now() < v_t.starts_at then 'not_started'
    when now() >= v_t.ends_at then 'expired'
    else 'ok' end;
  if v_status = 'ok' and p_commit then
    update public.redemption_tickets set status = 'used', used_at = now(), used_by = auth.uid()
      where id = v_t.id and status = 'available'
      returning * into v_t;
  end if;
  select display_name into v_name from public.members where id = v_t.member_id;
  return jsonb_build_object('status', v_status, 'ticket', to_jsonb(v_t) - 'used_by', 'member_name', coalesce(v_name, ''));
end;
$$;

revoke all on function public.issue_ticket(jsonb, text) from public, anon;
grant execute on function public.issue_ticket(jsonb, text) to authenticated;
revoke all on function public.redeem_ticket(text, boolean) from public, anon;
grant execute on function public.redeem_ticket(text, boolean) to authenticated;
revoke all on function public._new_ticket_code() from public, anon, authenticated;
