-- US-04.5 (#91): birthday gifts. Rules mirror lib/members/birthday.ts and memory.ts; change them together.
--   * Members enter month and day once and may change them once more; after that changes are refused.
--   * In the birthday month (Taipei calendar) the member gets 100 points once per year, with a
--     notification. The daily job hands them out (on the 1st for most members); a member who
--     enters a birthday during its month gets the gift right away. Re-runs give nothing more.
--   * Changing the birthday after this year's gift never gives a second gift that year.
--   * Rows are written only through these functions; members read their own.

alter table public.point_ledger drop constraint point_ledger_kind_check;
alter table public.point_ledger add constraint point_ledger_kind_check
  check (kind in ('earn', 'redeem', 'refund', 'expire', 'clawback', 'adjust', 'birthday'));

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'ready_for_pickup', 'pickup_reminder', 'pickup_overdue', 'points_expiring', 'back_in_stock', 'lot_recall', 'birthday_gift')) not valid;

create table public.member_birthdays (
  member_id uuid primary key references public.members (id) on delete cascade,
  birth_month smallint not null check (birth_month between 1 and 12),
  birth_day smallint not null check (birth_day between 1 and 31),
  changes_used smallint not null default 0 check (changes_used between 0 and 1),
  updated_at timestamptz not null default now(),
  constraint member_birthdays_real_date check (birth_day <= extract(day from (make_date(2000, birth_month, 1) + interval '1 month - 1 day')))
);
alter table public.member_birthdays enable row level security;
create policy member_birthdays_read on public.member_birthdays for select using (member_id = auth.uid() or public.is_admin());

create table public.birthday_gifts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  gift_year integer not null,
  points integer not null check (points > 0),
  created_at timestamptz not null default now(),
  unique (member_id, gift_year)
);
alter table public.birthday_gifts enable row level security;
create policy birthday_gifts_read on public.birthday_gifts for select using (member_id = auth.uid() or public.is_admin());

create or replace function public._grant_birthday_gift(p_member uuid, p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Taipei';
  v_year integer := extract(year from v_local)::integer;
begin
  if not exists (select 1 from public.member_birthdays where member_id = p_member and birth_month = extract(month from v_local)) then
    return false;
  end if;
  insert into public.birthday_gifts (member_id, gift_year, points, created_at)
    values (p_member, v_year, 100, p_now)
    on conflict (member_id, gift_year) do nothing;
  if not found then return false; end if;
  perform public._add_points(p_member, 100, v_year || ' 年生日禮', null, 'birthday');
  insert into public.notifications (member_id, kind) values (p_member, 'birthday_gift');
  return true;
end;
$$;

create or replace function public.set_my_birthday(p_month integer, p_day integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.member_birthdays%rowtype;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_month is null or p_day is null or p_month not between 1 and 12 or p_day < 1
     or p_day > extract(day from (make_date(2000, p_month, 1) + interval '1 month - 1 day')) then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '請選擇正確的月份與日期');
  end if;
  select * into v_row from public.member_birthdays where member_id = v_uid for update;
  if found then
    if v_row.birth_month = p_month and v_row.birth_day = p_day then
      return jsonb_build_object('ok', true, 'gifted', false);
    end if;
    if v_row.changes_used >= 1 then
      return jsonb_build_object('ok', false, 'code', 'LOCKED', 'message', '生日只能修改一次，已無法再修改');
    end if;
    update public.member_birthdays set birth_month = p_month, birth_day = p_day, changes_used = changes_used + 1, updated_at = now()
      where member_id = v_uid;
  else
    insert into public.member_birthdays (member_id, birth_month, birth_day) values (v_uid, p_month, p_day);
  end if;
  return jsonb_build_object('ok', true, 'gifted', public._grant_birthday_gift(v_uid, now()));
end;
$$;

-- Daily job (09:00 Taipei): this month's birthdays, once per year each.
create or replace function public.grant_birthday_gifts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
  v_given integer := 0;
begin
  for v_member in
    select member_id from public.member_birthdays
    where birth_month = extract(month from p_now at time zone 'Asia/Taipei')
    order by member_id
  loop
    if public._grant_birthday_gift(v_member, p_now) then v_given := v_given + 1; end if;
  end loop;
  return v_given;
end;
$$;

revoke execute on function public._grant_birthday_gift(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.set_my_birthday(integer, integer) from public, anon;
grant execute on function public.set_my_birthday(integer, integer) to authenticated;
revoke execute on function public.grant_birthday_gifts(timestamptz) from public, anon, authenticated;
grant execute on function public.grant_birthday_gifts(timestamptz) to service_role;
